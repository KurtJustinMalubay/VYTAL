import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.code_generator import generate_unique_plan_code
from app.core.exceptions import Forbidden, ResourceNotFound, InvalidPlanStatus, ValidationError as AppValidationError
from app.models.exercise import Exercise
from app.models.workout import WorkoutPlan, WorkoutPlanDay, WorkoutRoutine, WorkoutRoutineExercise, WorkoutSession, WorkoutSetLog
from app.schemas.workout import (
    WorkoutPlanCreate, WorkoutPlanPatch, WorkoutPlanDayCreate, WorkoutPlanDayPatch,
    SessionCreate, SessionPatch, SetLogCreate
)


async def _plan_with_details(db: AsyncSession, code: str, user_id):
    q = (
        select(WorkoutPlan)
        .where(WorkoutPlan.code == code)
        .options(
            selectinload(WorkoutPlan.days)
            .selectinload(WorkoutPlanDay.routine)
            .selectinload(WorkoutRoutine.exercises)
            .selectinload(WorkoutRoutineExercise.exercise)
        )
        .execution_options(populate_existing=True)
    )
    plan = (await db.execute(q)).scalar_one_or_none()
    if not plan:
        raise ResourceNotFound(f"Workout plan with code '{code}' not found.")
    if plan.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    return plan


async def create_workout_plan(db: AsyncSession, user_id, payload: WorkoutPlanCreate) -> WorkoutPlan:
    code = await generate_unique_plan_code(db, user_id)
    plan = WorkoutPlan(user_id=user_id, name=payload.name, description=payload.description, code=code, status="draft")
    db.add(plan)
    await db.commit()
    return await _plan_with_details(db, code, user_id)


async def list_workout_plans(db: AsyncSession, user_id, status: str | None = None):
    q = select(WorkoutPlan).where(WorkoutPlan.user_id == user_id)
    if status:
        q = q.where(WorkoutPlan.status == status)
    q = (
        q.order_by(WorkoutPlan.created_at.desc())
        .options(
            selectinload(WorkoutPlan.days)
            .selectinload(WorkoutPlanDay.routine)
            .selectinload(WorkoutRoutine.exercises)
            .selectinload(WorkoutRoutineExercise.exercise)
        )
        .execution_options(populate_existing=True)
    )
    return (await db.execute(q)).scalars().unique().all()


async def get_workout_plan_codes(db: AsyncSession, user_id):
    q = select(WorkoutPlan).where(WorkoutPlan.user_id == user_id).order_by(WorkoutPlan.created_at.desc())
    return (await db.execute(q)).scalars().all()


async def get_workout_plan(db: AsyncSession, code: str, user_id) -> WorkoutPlan:
    return await _plan_with_details(db, code, user_id)


def _validate_plan_activation(plan: WorkoutPlan):
    days = list(plan.days or [])
    if len(days) < 1:
        raise InvalidPlanStatus("Cannot activate plan: plan must have at least 1 day.")
    for day in days:
        routine = getattr(day, "routine", None)
        if routine is None or not getattr(routine, "exercises", None):
            raise InvalidPlanStatus("Cannot activate plan: every day must reference a routine with at least 1 exercise.")


async def patch_workout_plan(db: AsyncSession, code: str, user_id, payload: WorkoutPlanPatch) -> WorkoutPlan:
    plan = await _plan_with_details(db, code, user_id)
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        new_status = data["status"].value if hasattr(data["status"], "value") else str(data["status"])
        old_status = plan.status
        allowed = {
            ("draft", "active"),
            ("draft", "archived"),
            ("active", "archived"),
            ("archived", "active"),
        }
        if new_status != old_status:
            if (old_status, new_status) not in allowed:
                raise InvalidPlanStatus(f"Invalid plan status transition: {old_status} -> {new_status}")
            if new_status == "active":
                _validate_plan_activation(plan)
        plan.status = new_status
    if "name" in data and data["name"] is not None:
        plan.name = data["name"]
    if "description" in data:
        plan.description = data["description"]
    await db.commit()
    return await _plan_with_details(db, code, user_id)


async def delete_workout_plan(db: AsyncSession, code: str, user_id):
    plan = await _plan_with_details(db, code, user_id)
    if plan.status != "draft":
        raise InvalidPlanStatus("Only draft plans can be deleted.")
    await db.delete(plan)
    await db.commit()


async def add_plan_day(db: AsyncSession, code: str, user_id, payload: WorkoutPlanDayCreate):
    plan = await _plan_with_details(db, code, user_id)
    if plan.status != "draft":
        raise InvalidPlanStatus("Cannot modify an active plan directly. Clone it first.")
    # verify routine belongs to user
    r = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == payload.routine_id))).scalar_one_or_none()
    if not r or r.user_id != user_id:
        raise ResourceNotFound("Routine not found")
    day = WorkoutPlanDay(plan_id=plan.id, day_number=payload.day_number, label=payload.label, routine_id=payload.routine_id)
    db.add(day)
    await db.commit()
    return await _plan_with_details(db, code, user_id)


async def patch_plan_day(db: AsyncSession, code: str, day_number: int, user_id, payload: WorkoutPlanDayPatch):
    plan = await _plan_with_details(db, code, user_id)
    if plan.status != "draft":
        raise InvalidPlanStatus("Cannot modify an active plan directly. Clone it first.")
    day = next((d for d in plan.days if d.day_number == day_number), None)
    if not day:
        raise ResourceNotFound("Plan day not found")
    data = payload.model_dump(exclude_unset=True)
    if "label" in data and data["label"] is not None:
        day.label = data["label"]
    if "routine_id" in data and data["routine_id"] is not None:
        r = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == data["routine_id"]))).scalar_one_or_none()
        if not r or r.user_id != user_id:
            raise ResourceNotFound("Routine not found")
        day.routine_id = data["routine_id"]
    await db.commit()
    return await _plan_with_details(db, code, user_id)


async def remove_plan_day(db: AsyncSession, code: str, day_number: int, user_id):
    plan = await _plan_with_details(db, code, user_id)
    if plan.status != "draft":
        raise InvalidPlanStatus("Cannot modify an active plan directly. Clone it first.")
    day = next((d for d in plan.days if d.day_number == day_number), None)
    if not day:
        raise ResourceNotFound("Plan day not found")
    await db.delete(day)
    await db.commit()
    return await _plan_with_details(db, code, user_id)


async def clone_workout_plan(db: AsyncSession, source_code: str, user_id) -> str:
    """Deep copy plan, days, routines, routine exercises. No shared refs except exercise library IDs."""
    source = await _plan_with_details(db, source_code, user_id)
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
    # map old routine id -> new routine
    routine_map = {}
    # collect unique routines in plan order
    for day in sorted(source.days, key=lambda d: d.day_number):
        old_r = day.routine
        if old_r.id not in routine_map:
            new_r = WorkoutRoutine(user_id=user_id, name=old_r.name)
            db.add(new_r)
            await db.flush()
            routine_map[old_r.id] = new_r
            # copy exercises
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
        new_day = WorkoutPlanDay(
            plan_id=new_plan.id,
            day_number=day.day_number,
            label=day.label,
            routine_id=routine_map[day.routine_id].id,
        )
        db.add(new_day)
    await db.commit()
    return new_code


# Sessions
async def start_session(db: AsyncSession, user_id, payload: SessionCreate) -> WorkoutSession:
    # auto-abandon active
    active_q = select(WorkoutSession).where(WorkoutSession.user_id == user_id, WorkoutSession.status == "active")
    for s in (await db.execute(active_q)).scalars().all():
        s.status = "abandoned"
        s.completed_at = datetime.now(timezone.utc)
    # validate plan/routine belong to user
    plan = (await db.execute(select(WorkoutPlan).where(WorkoutPlan.id == payload.plan_id))).scalar_one_or_none()
    routine = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == payload.routine_id))).scalar_one_or_none()
    if not plan or plan.user_id != user_id or not routine or routine.user_id != user_id:
        raise ResourceNotFound("Plan or routine not found")
    session = WorkoutSession(user_id=user_id, plan_id=payload.plan_id, routine_id=payload.routine_id, status="active")
    db.add(session)
    await db.commit()
    return await get_session(db, session.id, user_id)


async def _session_owned(db: AsyncSession, session_id, user_id):
    q = (
        select(WorkoutSession)
        .where(WorkoutSession.id == session_id)
        .options(selectinload(WorkoutSession.sets))
        .execution_options(populate_existing=True)
    )
    session = (await db.execute(q)).scalar_one_or_none()
    if not session:
        raise ResourceNotFound("Session not found")
    if session.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    return session


async def get_active_session(db: AsyncSession, user_id):
    q = (
        select(WorkoutSession)
        .where(WorkoutSession.user_id == user_id, WorkoutSession.status == "active")
        .options(selectinload(WorkoutSession.sets))
        .execution_options(populate_existing=True)
    )
    return (await db.execute(q)).scalar_one_or_none()


def _validate_set_log_for_exercise_type(exercise_type: str, payload: SetLogCreate):
    reps = payload.actual_reps
    dur = payload.actual_duration_seconds
    if exercise_type in ("reps", "rep_failure"):
        if reps is None:
            raise AppValidationError("actual_reps is required for reps/rep_failure exercises")
        if dur is not None:
            raise AppValidationError("actual_duration_seconds must be null for reps/rep_failure exercises")
    elif exercise_type in ("timed", "timed_failure"):
        if dur is None:
            raise AppValidationError("actual_duration_seconds is required for timed/timed_failure exercises")
        if reps is not None:
            raise AppValidationError("actual_reps must be null for timed/timed_failure exercises")
    else:
        raise AppValidationError("Unsupported exercise type for set logging")


async def log_set(db: AsyncSession, session_id, user_id, payload: SetLogCreate):
    session = await _session_owned(db, session_id, user_id)
    if session.status != "active":
        raise AppValidationError("Can only log sets for an active session")
    exercise = (await db.execute(select(Exercise).where(Exercise.id == payload.exercise_id))).scalar_one_or_none()
    if not exercise:
        raise ResourceNotFound("Exercise not found")
    # ensure exercise belongs to the session routine context
    in_routine = (
        await db.execute(
            select(WorkoutRoutineExercise.id).where(
                WorkoutRoutineExercise.routine_id == session.routine_id,
                WorkoutRoutineExercise.exercise_id == payload.exercise_id,
            )
        )
    ).scalar_one_or_none()
    if not in_routine:
        raise AppValidationError("Exercise is not part of the session routine")
    _validate_set_log_for_exercise_type(exercise.exercise_type, payload)
    log = WorkoutSetLog(
        session_id=session.id,
        exercise_id=payload.exercise_id,
        set_number=payload.set_number,
        actual_reps=payload.actual_reps,
        actual_duration_seconds=payload.actual_duration_seconds,
        actual_weight=payload.actual_weight,
    )
    db.add(log)
    await db.commit()
    return await _session_owned(db, session_id, user_id)


async def patch_session(db: AsyncSession, session_id, user_id, payload: SessionPatch):
    session = await _session_owned(db, session_id, user_id)
    session.status = payload.status.value
    if payload.status.value in ("completed", "abandoned"):
        session.completed_at = datetime.now(timezone.utc)
    await db.commit()
    return await _session_owned(db, session_id, user_id)


async def list_sessions(db: AsyncSession, user_id, page: int, page_size: int):
    base_filter = WorkoutSession.user_id == user_id
    q = (
        select(WorkoutSession)
        .where(base_filter)
        .order_by(WorkoutSession.started_at.desc())
        .options(selectinload(WorkoutSession.sets))
        .execution_options(populate_existing=True)
    )
    count_q = select(func.count()).select_from(select(WorkoutSession.id).where(base_filter).subquery())
    total = (await db.execute(count_q)).scalar_one() or 0
    res = await db.execute(q.offset((page - 1) * page_size).limit(page_size))
    items = res.scalars().unique().all()
    from math import ceil

    total_pages = ceil(total / page_size) if total > 0 else 1
    return {
        "data": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_prev": page > 1,
        },
    }


async def get_session(db: AsyncSession, session_id, user_id):
    return await _session_owned(db, session_id, user_id)
