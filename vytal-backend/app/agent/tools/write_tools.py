from datetime import date as date_type
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.core.code_generator import generate_unique_plan_code
from app.core.domain_validation import normalize_muscle_groups, validate_goal_payload
from app.core.rate_limit import enforce_rate_limit_safe
from app.models.assessment import Assessment
from app.models.exercise import Exercise
from app.models.goal import Goal
from app.models.nutrition import MealLog
from app.models.workout import WorkoutPlan, WorkoutPlanDay, WorkoutRoutine, WorkoutRoutineExercise
from app.schemas.assessment import AssessmentCreate, Equipment, FitnessLevel, WorkoutStyle
from app.schemas.exercise import ExerciseType
from app.schemas.goal import GoalStatus, GoalType
from app.schemas.nutrition import MealType


ALLOWED_EXERCISE_TYPES = {e.value for e in ExerciseType}
ALLOWED_MEAL_TYPES = {e.value for e in MealType}
ALLOWED_GOAL_TYPES = {e.value for e in GoalType}
ALLOWED_GOAL_STATUSES = {e.value for e in GoalStatus}
ALLOWED_EQUIPMENT = {e.value for e in Equipment}


def _validate_exercise_targets(exercise_type: str, target_reps, target_duration_seconds):
    if exercise_type == "reps":
        if target_reps is None:
            return "Invalid arguments: target_reps is required for reps exercises"
        if target_duration_seconds is not None:
            return "Invalid arguments: target_duration_seconds must be null for reps exercises"
    elif exercise_type == "timed":
        if target_duration_seconds is None:
            return "Invalid arguments: target_duration_seconds is required for timed exercises"
        if target_reps is not None:
            return "Invalid arguments: target_reps must be null for timed exercises"
    elif exercise_type in ("rep_failure", "timed_failure"):
        if target_reps is not None or target_duration_seconds is not None:
            return "Invalid arguments: targets must be null for failure exercises"
    else:
        return f"Invalid arguments: unsupported exercise_type '{exercise_type}'"
    return None


async def _get_plan_owned(db: AsyncSession, code: str, user_id):
    q = select(WorkoutPlan).where(WorkoutPlan.code == code, WorkoutPlan.user_id == user_id).options(
        selectinload(WorkoutPlan.days).selectinload(WorkoutPlanDay.routine).selectinload(WorkoutRoutine.exercises).selectinload(WorkoutRoutineExercise.exercise)
    )
    return (await db.execute(q)).scalar_one_or_none()


async def _get_routine_owned(db: AsyncSession, routine_id, user_id):
    r = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == routine_id))).scalar_one_or_none()
    if not r or r.user_id != user_id:
        return None
    return r


async def _routine_in_non_draft_plan(db: AsyncSession, routine_id) -> bool:
    q = (
        select(WorkoutPlan.id)
        .join(WorkoutPlanDay, WorkoutPlanDay.plan_id == WorkoutPlan.id)
        .where(WorkoutPlanDay.routine_id == routine_id, WorkoutPlan.status != "draft")
        .limit(1)
    )
    return (await db.execute(q)).scalar_one_or_none() is not None


async def create_workout_plan_draft(db: AsyncSession, user_id, name: str, description: str | None = None):
    latest_assessment = (await db.execute(
        select(Assessment)
        .where(Assessment.user_id == user_id)
        .order_by(Assessment.created_at.desc(), Assessment.id.desc())
        .limit(1)
    )).scalar_one_or_none()
    if not latest_assessment:
        return {
            "error": "Assessment required before creating a workout plan draft. Complete the assessment (including safety acknowledgement) first."
        }
    if not bool(getattr(latest_assessment, "safety_acknowledged", False)):
        return {
            "error": "Assessment safety acknowledgement is required before creating a workout plan draft. Please complete/reassess your assessment with safety acknowledgement."
        }
    code = await generate_unique_plan_code(db, user_id)
    plan = WorkoutPlan(user_id=user_id, name=name, description=description, code=code, status="draft")
    db.add(plan)
    await db.commit()
    return {"code": code}


async def clone_workout_plan(db: AsyncSession, user_id, source_code: str):
    source = await _get_plan_owned(db, source_code, user_id)
    if not source:
        return {"error": "Resource not found or access denied"}
    new_code = await generate_unique_plan_code(db, user_id)
    new_plan = WorkoutPlan(
        user_id=user_id,
        name=f"{source.name} (Copy)" if source.name else "Plan Copy",
        description=source.description,
        code=new_code,
        status="draft",
    )
    db.add(new_plan)
    await db.flush()
    routine_map = {}
    for day in sorted(source.days, key=lambda d: d.day_number):
        old_r = day.routine
        if old_r.id not in routine_map:
            new_r = WorkoutRoutine(user_id=user_id, name=old_r.name)
            db.add(new_r)
            await db.flush()
            routine_map[old_r.id] = new_r
            for re in sorted(old_r.exercises, key=lambda x: x.order):
                db.add(WorkoutRoutineExercise(
                    routine_id=new_r.id,
                    exercise_id=re.exercise_id,
                    order=re.order,
                    sets=re.sets,
                    target_reps=re.target_reps,
                    target_duration_seconds=re.target_duration_seconds,
                    rest_time_seconds=re.rest_time_seconds,
                ))
        db.add(WorkoutPlanDay(plan_id=new_plan.id, day_number=day.day_number, label=day.label, routine_id=routine_map[day.routine_id].id))
    await db.commit()
    return {"new_code": new_code}


async def create_routine(db: AsyncSession, user_id, name: str):
    r = WorkoutRoutine(user_id=user_id, name=name)
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return {"routine_id": str(r.id)}


async def add_exercise_to_routine(db: AsyncSession, user_id, routine_id, exercise_id, sets, target_reps=None, target_duration_seconds=None, rest_time_seconds=60, order=None):
    try:
        rid = UUID(str(routine_id)); eid = UUID(str(exercise_id))
    except Exception:
        return {"error": "Invalid arguments: bad id"}
    r = await _get_routine_owned(db, rid, user_id)
    if not r:
        return {"error": "Resource not found or access denied"}
    if await _routine_in_non_draft_plan(db, rid):
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    ex = (
        await db.execute(
            select(Exercise).where(
                Exercise.id == eid,
                or_(Exercise.user_id.is_(None), Exercise.user_id == user_id),
            )
        )
    ).scalar_one_or_none()
    if not ex:
        return {"error": "Resource not found or access denied"}
    target_err = _validate_exercise_targets(ex.exercise_type, target_reps, target_duration_seconds)
    if target_err:
        return {"error": target_err}
    existing = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == rid))).scalars().all()
    if order is None:
        order = (max([e.order for e in existing]) + 1) if existing else 0
    re = WorkoutRoutineExercise(routine_id=rid, exercise_id=eid, sets=int(sets), target_reps=target_reps, target_duration_seconds=target_duration_seconds, rest_time_seconds=int(rest_time_seconds), order=int(order))
    db.add(re)
    await db.commit()
    return {"ok": True}


async def update_exercise_in_routine(db: AsyncSession, user_id, routine_id, exercise_id, sets=None, target_reps=None, target_duration_seconds=None, rest_time_seconds=None):
    try:
        rid = UUID(str(routine_id)); eid = UUID(str(exercise_id))
    except Exception:
        return {"error": "Invalid arguments: bad id"}
    r = await _get_routine_owned(db, rid, user_id)
    if not r:
        return {"error": "Resource not found or access denied"}
    if await _routine_in_non_draft_plan(db, rid):
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    re = (
        await db.execute(
            select(WorkoutRoutineExercise)
            .where(WorkoutRoutineExercise.routine_id == rid, WorkoutRoutineExercise.exercise_id == eid)
            .options(selectinload(WorkoutRoutineExercise.exercise))
        )
    ).scalar_one_or_none()
    if not re:
        return {"error": "Resource not found or access denied"}
    final_target_reps = re.target_reps if target_reps is None else target_reps
    final_target_duration = re.target_duration_seconds if target_duration_seconds is None else target_duration_seconds
    ex_type = re.exercise.exercise_type if re.exercise else None
    if not ex_type:
        ex = (await db.execute(select(Exercise).where(Exercise.id == eid))).scalar_one_or_none()
        ex_type = ex.exercise_type if ex else None
    if ex_type:
        target_err = _validate_exercise_targets(ex_type, final_target_reps, final_target_duration)
        if target_err:
            return {"error": target_err}
    if sets is not None: re.sets = int(sets)
    if target_reps is not None: re.target_reps = target_reps
    if target_duration_seconds is not None: re.target_duration_seconds = target_duration_seconds
    if rest_time_seconds is not None: re.rest_time_seconds = int(rest_time_seconds)
    await db.commit()
    return {"ok": True}


async def remove_exercise_from_routine(db: AsyncSession, user_id, routine_id, exercise_id):
    try:
        rid = UUID(str(routine_id)); eid = UUID(str(exercise_id))
    except Exception:
        return {"error": "Invalid arguments: bad id"}
    r = await _get_routine_owned(db, rid, user_id)
    if not r:
        return {"error": "Resource not found or access denied"}
    if await _routine_in_non_draft_plan(db, rid):
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    re = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == rid, WorkoutRoutineExercise.exercise_id == eid))).scalar_one_or_none()
    if not re:
        return {"error": "Resource not found or access denied"}
    await db.delete(re)
    await db.commit()
    return {"ok": True}


async def reorder_exercises_in_routine(db: AsyncSession, user_id, routine_id, ordered_exercise_ids):
    try:
        rid = UUID(str(routine_id))
        ids = [UUID(str(x)) for x in ordered_exercise_ids]
    except Exception:
        return {"error": "Invalid arguments: bad id"}
    r = await _get_routine_owned(db, rid, user_id)
    if not r:
        return {"error": "Resource not found or access denied"}
    if await _routine_in_non_draft_plan(db, rid):
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    items = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == rid))).scalars().all()
    by = {i.exercise_id: i for i in items}
    for idx, eid in enumerate(ids):
        if eid in by:
            by[eid].order = idx
    await db.commit()
    return {"ok": True}


async def assign_routine_to_plan_day(db: AsyncSession, user_id, plan_code, day_number, label, routine_id):
    plan = await _get_plan_owned(db, plan_code, user_id)
    if not plan:
        return {"error": "Resource not found or access denied"}
    if plan.status != "draft":
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    try:
        rid = UUID(str(routine_id))
    except Exception:
        return {"error": "Invalid arguments: bad id"}
    r = await _get_routine_owned(db, rid, user_id)
    if not r:
        return {"error": "Resource not found or access denied"}
    existing = next((d for d in plan.days if d.day_number == int(day_number)), None)
    if existing:
        existing.label = label
        existing.routine_id = rid
    else:
        db.add(WorkoutPlanDay(plan_id=plan.id, day_number=int(day_number), label=label, routine_id=rid))
    await db.commit()
    return {"ok": True}


async def remove_plan_day(db: AsyncSession, user_id, plan_code, day_number):
    plan = await _get_plan_owned(db, plan_code, user_id)
    if not plan:
        return {"error": "Resource not found or access denied"}
    if plan.status != "draft":
        return {"error": "Cannot modify an active plan directly. Clone it first."}
    day = next((d for d in plan.days if d.day_number == int(day_number)), None)
    if not day:
        return {"error": "Resource not found or access denied"}
    await db.delete(day)
    await db.commit()
    return {"ok": True}


async def log_meal(db: AsyncSession, user_id, meal_name, meal_type, calories, protein_g, carbs_g, fats_g, is_estimated, notes=None):
    if meal_type not in ALLOWED_MEAL_TYPES:
        return {"error": "Invalid arguments: meal_type must be one of breakfast, lunch, dinner, snack"}
    meal = MealLog(
        user_id=user_id,
        meal_name=meal_name,
        meal_type=meal_type,
        calories=float(calories),
        protein_g=float(protein_g),
        carbs_g=float(carbs_g),
        fats_g=float(fats_g),
        is_estimated=bool(is_estimated),
        notes=notes,
    )
    db.add(meal)
    await db.commit()
    await db.refresh(meal)
    return {"id": str(meal.id)}


async def create_goal(db: AsyncSession, user_id, goal_type, target_value, deadline=None, exercise_name=None, target_reps=None, body_part=None, target_workouts_per_week=None, protein_target_g=None, notes=None):
    if goal_type not in ALLOWED_GOAL_TYPES:
        return {"error": "Invalid arguments: goal_type must be one of weight, strength, consistency, body_measure, nutrition"}
    dl = date_type.fromisoformat(deadline) if isinstance(deadline, str) and deadline else deadline
    data = {
        "goal_type": goal_type,
        "target_value": float(target_value),
        "deadline": dl,
        "exercise_name": exercise_name,
        "target_reps": target_reps,
        "body_part": body_part,
        "target_workouts_per_week": target_workouts_per_week,
        "protein_target_g": protein_target_g,
        "notes": notes,
    }
    try:
        validate_goal_payload(data, partial=False)
    except Exception as e:
        return {"error": f"Invalid arguments: {e}"}
    goal = Goal(
        user_id=user_id,
        goal_type=data["goal_type"],
        status="active",
        target_value=float(data["target_value"]),
        deadline=data.get("deadline"),
        exercise_name=data.get("exercise_name"),
        target_reps=data.get("target_reps"),
        body_part=data.get("body_part"),
        target_workouts_per_week=data.get("target_workouts_per_week"),
        protein_target_g=data.get("protein_target_g"),
        notes=data.get("notes"),
    )
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    return {"id": str(goal.id)}


async def update_goal(db: AsyncSession, user_id, goal_id, status=None, target_value=None, deadline=None, notes=None):
    try:
        gid = UUID(str(goal_id))
    except Exception:
        return {"error": "Resource not found or access denied"}
    g = (await db.execute(select(Goal).where(Goal.id == gid, Goal.user_id == user_id))).scalar_one_or_none()
    if not g:
        return {"error": "Resource not found or access denied"}
    patch = {}
    if status is not None:
        if status not in ALLOWED_GOAL_STATUSES:
            return {"error": "Invalid arguments: status must be one of active, achieved, abandoned"}
        patch["status"] = status
    if target_value is not None:
        patch["target_value"] = float(target_value)
    if deadline is not None:
        if isinstance(deadline, str):
            try:
                patch["deadline"] = date_type.fromisoformat(deadline)
            except Exception:
                return {"error": "Invalid arguments: deadline must be an ISO date string (YYYY-MM-DD)"}
        else:
            patch["deadline"] = deadline
    if notes is not None:
        patch["notes"] = notes
    try:
        validate_goal_payload(patch.copy(), partial=True)
    except Exception as e:
        return {"error": f"Invalid arguments: {e}"}
    for k, v in patch.items():
        setattr(g, k, v)
    await db.commit()
    return {"ok": True}


async def create_exercise(db: AsyncSession, user_id, name, muscle_groups, equipment_required, exercise_type, notes=None):
    if exercise_type not in ALLOWED_EXERCISE_TYPES:
        return {"error": "Invalid arguments: exercise_type must be one of reps, timed, rep_failure, timed_failure"}
    equipment_required = equipment_required or []
    if not isinstance(equipment_required, list) or any(eq not in ALLOWED_EQUIPMENT for eq in equipment_required):
        return {"error": "Invalid arguments: equipment_required must contain only supported equipment values"}
    try:
        muscle_groups = normalize_muscle_groups(muscle_groups or [])
    except Exception as e:
        return {"error": f"Invalid arguments: {e}"}
    try:
        await enforce_rate_limit_safe(
            db,
            f"exercise_create:user:{user_id}",
            settings.rate_limit_exercise_create_user,
            detail="Personal exercise creation rate limit exceeded",
        )
    except Exception as e:
        # RateLimited or other limiter errors -> structured tool error (no uncaught exception leak)
        msg = getattr(e, "message", None) or str(e)
        return {"error": msg}
    quota = getattr(settings, "personal_exercise_quota_per_user", 200)
    if quota and quota > 0:
        count_q = select(func.count()).select_from(Exercise).where(Exercise.user_id == user_id, Exercise.is_verified == False)  # noqa: E712
        existing_count = (await db.execute(count_q)).scalar_one() or 0
        if existing_count >= quota:
            return {"error": "Personal exercise quota exceeded"}
    ex = Exercise(
        user_id=user_id,
        name=name,
        is_verified=False,
        muscle_groups=muscle_groups,
        equipment_required=equipment_required,
        exercise_type=exercise_type,
        notes=notes,
    )
    db.add(ex)
    await db.commit()
    await db.refresh(ex)
    return {"id": str(ex.id)}


async def create_assessment(db: AsyncSession, user_id, age, weight_kg, height_cm, fitness_level, equipment=None, workout_style=None, injuries=None, days_per_week=None, safety_has_red_flags=None, safety_acknowledged=None, safety_notes=None):
    try:
        payload = AssessmentCreate(
            age=int(age),
            weight_kg=float(weight_kg),
            height_cm=float(height_cm),
            fitness_level=FitnessLevel(fitness_level),
            equipment=[Equipment(e) for e in (equipment or [])],
            workout_style=[WorkoutStyle(s) for s in (workout_style or [])],
            injuries=injuries,
            days_per_week=int(days_per_week),
            safety_has_red_flags=safety_has_red_flags,
            safety_acknowledged=safety_acknowledged,
            safety_notes=safety_notes,
        )
    except Exception as e:
        return {"error": f"Invalid arguments: {e}"}

    assessment = Assessment(
        user_id=user_id,
        age=payload.age,
        weight_kg=payload.weight_kg,
        height_cm=payload.height_cm,
        fitness_level=payload.fitness_level.value,
        equipment=[e.value for e in payload.equipment],
        workout_style=[s.value for s in payload.workout_style],
        injuries=payload.injuries,
        days_per_week=payload.days_per_week,
        safety_has_red_flags=payload.safety_has_red_flags,
        safety_acknowledged=payload.safety_acknowledged,
        safety_notes=payload.safety_notes,
    )
    db.add(assessment)
    await db.commit()
    await db.refresh(assessment)
    return {
        "id": str(assessment.id),
        "created_at": assessment.created_at.isoformat() if assessment.created_at else None,
        "age": assessment.age,
        "weight_kg": assessment.weight_kg,
        "height_cm": assessment.height_cm,
        "fitness_level": assessment.fitness_level,
        "equipment": assessment.equipment,
        "workout_style": assessment.workout_style,
        "injuries": assessment.injuries,
        "days_per_week": assessment.days_per_week,
        "safety_has_red_flags": assessment.safety_has_red_flags,
        "safety_acknowledged": assessment.safety_acknowledged,
        "safety_notes": assessment.safety_notes,
    }


async def present_questionnaire_form(template=None, context=None, title=None, description=None, prefill=None, fields=None, submit_label=None):
    try:
        from app.agent.questionnaire_templates import build_form_payload

        form = build_form_payload(
            template=template,
            context=context,
            title=title,
            description=description,
            prefill=prefill if isinstance(prefill, dict) else None,
            fields=fields if isinstance(fields, list) else None,
            submit_label=submit_label,
        )
        return {"ok": True, "form": form}
    except Exception as e:
        return {"error": f"Invalid arguments: {e}"}
