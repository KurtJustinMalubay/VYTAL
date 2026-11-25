from datetime import date
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.domain_validation import MEASUREMENT_METRICS_V3, normalize_measurement_metric, normalize_muscle_group
from app.models.assessment import Assessment
from app.models.chat import ChatMessage
from app.models.exercise import Exercise
from app.models.goal import Goal
from app.models.measurement import BodyMeasurementLog
from app.models.nutrition import MealLog
from app.models.workout import WorkoutPlan, WorkoutPlanDay, WorkoutRoutine, WorkoutRoutineExercise, WorkoutSession, WorkoutSetLog
from app.services.goal_service import _compute_current_value as _compute_goal_current_value


def _serialize_plan(plan: WorkoutPlan):
    days = []
    for d in sorted(plan.days, key=lambda x: x.day_number):
        exercises = []
        if d.routine and d.routine.exercises:
            for re in sorted(d.routine.exercises, key=lambda x: x.order):
                exercises.append({
                    "exercise_id": str(re.exercise_id),
                    "name": re.exercise.name if re.exercise else None,
                    "sets": re.sets,
                    "target_reps": re.target_reps,
                    "target_duration_seconds": re.target_duration_seconds,
                    "rest_time_seconds": re.rest_time_seconds,
                    "order": re.order,
                })
        days.append({
            "day_number": d.day_number,
            "label": d.label,
            "routine_id": str(d.routine_id),
            "routine_name": d.routine.name if d.routine else None,
            "exercises": exercises,
        })
    return {
        "code": plan.code,
        "name": plan.name,
        "description": plan.description,
        "status": plan.status,
        "days": days,
    }


async def search_exercises(db: AsyncSession, user_id, query=None, muscle_group=None, equipment=None, exercise_type=None):
    stmt = select(Exercise)
    if user_id is not None:
        stmt = stmt.where(or_(Exercise.user_id.is_(None), Exercise.user_id == user_id))
    if exercise_type:
        stmt = stmt.where(Exercise.exercise_type == exercise_type)
    items = (await db.execute(stmt.limit(300))).scalars().all()
    if query:
        ql = query.lower()
        items = [e for e in items if ql in (e.name or "").lower()]
    mg_filter = None
    if muscle_group:
        try:
            mg_filter = normalize_muscle_group(muscle_group)
        except Exception:
            return {"error": "Invalid arguments: invalid muscle_group"}
    if mg_filter:
        items = [e for e in items if mg_filter in (e.muscle_groups or [])]
    if equipment:
        items = [e for e in items if equipment in (e.equipment_required or [])]
    items.sort(key=lambda e: (0 if e.is_verified else 1, (e.name or "").lower(), str(e.id)))
    return [
        {
            "id": str(e.id), "name": e.name, "is_verified": e.is_verified,
            "is_official": bool(e.is_verified),
            "library_scope": "official" if e.is_verified else "personal",
            "muscle_groups": e.muscle_groups, "equipment_required": e.equipment_required,
            "exercise_type": e.exercise_type, "notes": e.notes,
        }
        for e in items[:20]
    ]


async def get_workout_plan(db: AsyncSession, user_id, code: str):
    q = select(WorkoutPlan).where(WorkoutPlan.code == code, WorkoutPlan.user_id == user_id).options(
        selectinload(WorkoutPlan.days).selectinload(WorkoutPlanDay.routine).selectinload(WorkoutRoutine.exercises).selectinload(WorkoutRoutineExercise.exercise)
    )
    plan = (await db.execute(q)).scalar_one_or_none()
    if not plan:
        return {"error": "Resource not found or access denied"}
    return _serialize_plan(plan)


async def get_workout_history(db: AsyncSession, user_id, limit: int = 10):
    q = select(WorkoutSession).where(WorkoutSession.user_id == user_id).order_by(WorkoutSession.started_at.desc()).limit(limit)
    sessions = (await db.execute(q)).scalars().all()
    out = []
    for s in sessions:
        routine = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == s.routine_id))).scalar_one_or_none()
        out.append({"id": str(s.id), "date": s.started_at.isoformat() if s.started_at else None, "routine_name": routine.name if routine else None, "status": s.status})
    return out


async def get_nutrition_logs(db: AsyncSession, user_id, start_date=None, end_date=None):
    q = select(MealLog).where(MealLog.user_id == user_id)
    if start_date:
        q = q.where(func.date(MealLog.timestamp) >= date.fromisoformat(start_date))
    if end_date:
        q = q.where(func.date(MealLog.timestamp) <= date.fromisoformat(end_date))
    q = q.order_by(MealLog.timestamp.desc()).limit(100)
    meals = (await db.execute(q)).scalars().all()
    return [{
        "id": str(m.id), "meal_name": m.meal_name, "meal_type": m.meal_type,
        "calories": m.calories, "protein_g": m.protein_g, "carbs_g": m.carbs_g, "fats_g": m.fats_g,
        "is_estimated": m.is_estimated, "timestamp": m.timestamp.isoformat() if m.timestamp else None,
    } for m in meals]


async def get_body_measurements(db: AsyncSession, user_id, metric=None, limit: int = 10):
    if metric is not None:
        try:
            metric = normalize_measurement_metric(str(metric))
        except Exception:
            return {"error": f"Invalid arguments: metric must be one of {', '.join(sorted(MEASUREMENT_METRICS_V3))}"}
    q = select(BodyMeasurementLog).where(BodyMeasurementLog.user_id == user_id)
    if metric:
        q = q.where(BodyMeasurementLog.metric == metric)
    q = q.order_by(BodyMeasurementLog.logged_at.desc()).limit(limit)
    items = (await db.execute(q)).scalars().all()
    return [{"id": str(i.id), "metric": i.metric, "value": i.value, "unit": i.unit, "logged_at": i.logged_at.isoformat()} for i in items]


async def get_assessment_history(db: AsyncSession, user_id):
    q = select(Assessment).where(Assessment.user_id == user_id).order_by(Assessment.created_at.desc())
    items = (await db.execute(q)).scalars().all()
    return [{
        "id": str(a.id), "created_at": a.created_at.isoformat(), "age": a.age, "weight_kg": a.weight_kg,
        "height_cm": a.height_cm, "fitness_level": a.fitness_level, "equipment": a.equipment,
        "workout_style": a.workout_style, "injuries": a.injuries, "days_per_week": a.days_per_week,
        "safety_has_red_flags": a.safety_has_red_flags,
        "safety_acknowledged": a.safety_acknowledged,
        "safety_notes": a.safety_notes,
    } for a in items]


async def get_goal_progress(db: AsyncSession, user_id, goal_id):
    try:
        gid = UUID(str(goal_id))
    except Exception:
        return {"error": "Resource not found or access denied"}
    g = (await db.execute(select(Goal).where(Goal.id == gid, Goal.user_id == user_id))).scalar_one_or_none()
    if not g:
        return {"error": "Resource not found or access denied"}
    try:
        current_value = await _compute_goal_current_value(db, user_id, g)
    except Exception:
        current_value = g.current_value
    return {
        "id": str(g.id),
        "goal_type": g.goal_type,
        "status": g.status,
        "target_value": g.target_value,
        "current_value": current_value,
        "deadline": g.deadline.isoformat() if g.deadline else None,
    }


async def get_form_submissions(db: AsyncSession, user_id, limit: int = 10, template: str | None = None, context: str | None = None):
    limit = max(1, min(int(limit or 10), 50))
    q = (
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id, ChatMessage.form_submission.is_not(None))
        .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .limit(200)
    )
    rows = (await db.execute(q)).scalars().all()
    out = []
    for m in rows:
        fs = m.form_submission if isinstance(m.form_submission, dict) else {}
        tpl = fs.get("template")
        ctx = fs.get("context")
        if template and tpl != template:
            continue
        if context and ctx != context:
            continue
        out.append({
            "message_id": str(m.id),
            "created_at": m.created_at.isoformat() if m.created_at else None,
            "form_id": fs.get("form_id"),
            "template": tpl,
            "context": ctx,
            "submitted_at": fs.get("submitted_at"),
            "values": fs.get("values") if isinstance(fs.get("values"), dict) else fs.get("values"),
        })
        if len(out) >= limit:
            break
    return out
