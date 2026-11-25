from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.attributes import set_committed_value

from app.core.exceptions import Conflict, Forbidden, InvalidPlanStatus, ResourceNotFound, ValidationError
from app.models.exercise import Exercise
from app.models.workout import WorkoutPlan, WorkoutPlanDay, WorkoutRoutine, WorkoutRoutineExercise, WorkoutSession
from app.schemas.workout import RoutineCreate, RoutineExerciseCreate, RoutineExerciseUpdate


async def _get_routine_owned(db: AsyncSession, routine_id: UUID, user_id: UUID) -> WorkoutRoutine:
    q = (
        select(WorkoutRoutine)
        .where(WorkoutRoutine.id == routine_id)
        .options(selectinload(WorkoutRoutine.exercises).selectinload(WorkoutRoutineExercise.exercise))
        .execution_options(populate_existing=True)
    )
    routine = (await db.execute(q)).scalar_one_or_none()
    if not routine:
        raise ResourceNotFound("Routine not found")
    if routine.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    return routine


async def _routine_in_non_draft_plan(db: AsyncSession, routine_id: UUID) -> bool:
    q = (
        select(WorkoutPlan.id)
        .join(WorkoutPlanDay, WorkoutPlanDay.plan_id == WorkoutPlan.id)
        .where(WorkoutPlanDay.routine_id == routine_id, WorkoutPlan.status != "draft")
        .limit(1)
    )
    return (await db.execute(q)).scalar_one_or_none() is not None


async def _ensure_routine_mutable(db: AsyncSession, routine_id: UUID) -> None:
    if await _routine_in_non_draft_plan(db, routine_id):
        raise InvalidPlanStatus("Cannot modify an active plan directly. Clone it first.")


def _validate_exercise_targets(
    exercise_type: str,
    sets: int | None,
    target_reps: int | None,
    target_duration_seconds: int | None,
) -> None:
    if sets is not None and sets < 1:
        raise ValidationError("sets must be >= 1")
    if exercise_type == "reps":
        if target_reps is None:
            raise ValidationError("target_reps is required for reps exercises")
        if target_duration_seconds is not None:
            raise ValidationError("target_duration_seconds must be null for reps exercises")
    elif exercise_type == "timed":
        if target_duration_seconds is None:
            raise ValidationError("target_duration_seconds is required for timed exercises")
        if target_reps is not None:
            raise ValidationError("target_reps must be null for timed exercises")
    elif exercise_type in ("rep_failure", "timed_failure"):
        if target_reps is not None or target_duration_seconds is not None:
            raise ValidationError("targets must be null for failure exercises")
    else:
        raise ValidationError(f"Unsupported exercise_type '{exercise_type}'")


async def list_routines(db: AsyncSession, user_id: UUID):
    q = (
        select(WorkoutRoutine)
        .where(WorkoutRoutine.user_id == user_id)
        .options(selectinload(WorkoutRoutine.exercises).selectinload(WorkoutRoutineExercise.exercise))
        .execution_options(populate_existing=True)
    )
    return (await db.execute(q)).scalars().unique().all()


async def create_routine(db: AsyncSession, user_id: UUID, payload: RoutineCreate) -> WorkoutRoutine:
    routine = WorkoutRoutine(user_id=user_id, name=payload.name)
    db.add(routine)
    await db.commit()
    await db.refresh(routine)
    set_committed_value(routine, "exercises", [])
    return routine


async def get_routine(db: AsyncSession, routine_id: UUID, user_id: UUID) -> WorkoutRoutine:
    return await _get_routine_owned(db, routine_id, user_id)


async def update_routine(db: AsyncSession, routine_id: UUID, user_id: UUID, payload: RoutineCreate) -> WorkoutRoutine:
    routine = await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)
    routine.name = payload.name
    await db.commit()
    await db.refresh(routine)
    return await _get_routine_owned(db, routine_id, user_id)


async def delete_routine(db: AsyncSession, routine_id: UUID, user_id: UUID):
    routine = await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)

    in_plan_day = (
        await db.execute(
            select(WorkoutPlanDay.id).where(WorkoutPlanDay.routine_id == routine_id).limit(1)
        )
    ).scalar_one_or_none()
    in_session = (
        await db.execute(
            select(WorkoutSession.id).where(WorkoutSession.routine_id == routine_id).limit(1)
        )
    ).scalar_one_or_none()
    if in_plan_day or in_session:
        raise Conflict("Cannot delete routine that is referenced by plan days or workout sessions")

    await db.delete(routine)
    await db.commit()


async def add_exercise_to_routine(db: AsyncSession, routine_id: UUID, user_id: UUID, payload: RoutineExerciseCreate):
    routine = await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)
    ex = (
        await db.execute(
            select(Exercise).where(
                Exercise.id == payload.exercise_id,
                or_(Exercise.user_id.is_(None), Exercise.user_id == user_id),
            )
        )
    ).scalar_one_or_none()
    if not ex:
        raise ResourceNotFound("Exercise not found")
    _validate_exercise_targets(
        ex.exercise_type,
        payload.sets,
        payload.target_reps,
        payload.target_duration_seconds,
    )
    # determine order
    existing_orders = [re.order for re in routine.exercises]
    order = payload.order if payload.order is not None else (max(existing_orders) + 1 if existing_orders else 0)
    re = WorkoutRoutineExercise(
        routine_id=routine.id,
        exercise_id=payload.exercise_id,
        sets=payload.sets,
        target_reps=payload.target_reps,
        target_duration_seconds=payload.target_duration_seconds,
        rest_time_seconds=payload.rest_time_seconds,
        order=order,
    )
    db.add(re)
    await db.commit()
    return await _get_routine_owned(db, routine_id, user_id)


async def update_exercise_in_routine(db: AsyncSession, routine_id: UUID, exercise_id: UUID, user_id: UUID, payload: RoutineExerciseUpdate):
    await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)
    q = (
        select(WorkoutRoutineExercise)
        .where(
            WorkoutRoutineExercise.routine_id == routine_id,
            WorkoutRoutineExercise.exercise_id == exercise_id,
        )
        .options(selectinload(WorkoutRoutineExercise.exercise))
    )
    re = (await db.execute(q)).scalar_one_or_none()
    if not re:
        raise ResourceNotFound("Exercise not in routine")
    updates = payload.model_dump(exclude_unset=True)
    final_sets = updates.get("sets", re.sets)
    final_target_reps = updates.get("target_reps", re.target_reps)
    final_target_duration = updates.get("target_duration_seconds", re.target_duration_seconds)
    exercise_type = re.exercise.exercise_type if re.exercise else None
    if not exercise_type:
        ex = (await db.execute(select(Exercise).where(Exercise.id == exercise_id))).scalar_one_or_none()
        exercise_type = ex.exercise_type if ex else None
    if exercise_type:
        _validate_exercise_targets(exercise_type, final_sets, final_target_reps, final_target_duration)
    for field, value in updates.items():
        setattr(re, field, value)
    await db.commit()
    return await _get_routine_owned(db, routine_id, user_id)


async def remove_exercise_from_routine(db: AsyncSession, routine_id: UUID, exercise_id: UUID, user_id: UUID):
    await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)
    q = select(WorkoutRoutineExercise).where(
        WorkoutRoutineExercise.routine_id == routine_id, WorkoutRoutineExercise.exercise_id == exercise_id
    )
    re = (await db.execute(q)).scalar_one_or_none()
    if not re:
        raise ResourceNotFound("Exercise not in routine")
    await db.delete(re)
    await db.commit()
    return await _get_routine_owned(db, routine_id, user_id)


async def reorder_exercises(db: AsyncSession, routine_id: UUID, user_id: UUID, ordered_exercise_ids: list[UUID]):
    routine = await _get_routine_owned(db, routine_id, user_id)
    await _ensure_routine_mutable(db, routine_id)
    by_ex = {re.exercise_id: re for re in routine.exercises}
    for idx, ex_id in enumerate(ordered_exercise_ids):
        if ex_id in by_ex:
            by_ex[ex_id].order = idx
    await db.commit()
    return await _get_routine_owned(db, routine_id, user_id)
