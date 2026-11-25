from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Forbidden, ResourceNotFound
from app.models.goal import Goal
from app.models.measurement import BodyMeasurementLog
from app.models.nutrition import MealLog
from app.models.workout import WorkoutSession, WorkoutSetLog
from app.models.exercise import Exercise
from app.schemas.goal import GoalCreate, GoalPatch
from app.services.common import paginate


async def _get_goal_owned(db: AsyncSession, goal_id: UUID, user_id: UUID):
    goal = (await db.execute(select(Goal).where(Goal.id == goal_id))).scalar_one_or_none()
    if not goal:
        raise ResourceNotFound("Goal not found")
    if goal.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    return goal


async def _compute_current_value(db: AsyncSession, user_id: UUID, goal: Goal):
    if goal.goal_type == "weight":
        q = (
            select(BodyMeasurementLog.value)
            .where(BodyMeasurementLog.user_id == user_id, BodyMeasurementLog.metric == "weight")
            .order_by(BodyMeasurementLog.logged_at.desc(), BodyMeasurementLog.id.desc())
            .limit(1)
        )
        return (await db.execute(q)).scalar_one_or_none()

    if goal.goal_type == "body_measure" and goal.body_part:
        q = (
            select(BodyMeasurementLog.value)
            .where(BodyMeasurementLog.user_id == user_id, BodyMeasurementLog.metric == goal.body_part)
            .order_by(BodyMeasurementLog.logged_at.desc(), BodyMeasurementLog.id.desc())
            .limit(1)
        )
        return (await db.execute(q)).scalar_one_or_none()

    if goal.goal_type == "consistency":
        since = datetime.now(timezone.utc) - timedelta(days=7)
        q = select(func.count()).select_from(WorkoutSession).where(
            WorkoutSession.user_id == user_id,
            WorkoutSession.status == "completed",
            WorkoutSession.started_at >= since,
        )
        return float((await db.execute(q)).scalar_one() or 0)

    if goal.goal_type == "nutrition":
        since = datetime.now(timezone.utc) - timedelta(days=7)
        q = (
            select(func.date(MealLog.timestamp).label("d"), func.sum(MealLog.calories))
            .where(MealLog.user_id == user_id, MealLog.timestamp >= since)
            .group_by(func.date(MealLog.timestamp))
        )
        rows = (await db.execute(q)).all()
        if not rows:
            return None
        daily_totals = [float(r[1] or 0) for r in rows]
        return sum(daily_totals) / len(daily_totals)

    if goal.goal_type == "strength" and goal.exercise_name:
        ex_q = select(Exercise.id).where(Exercise.name == goal.exercise_name)
        ex_ids = [row[0] for row in (await db.execute(ex_q)).all()]
        if not ex_ids:
            return None
        q = (
            select(WorkoutSetLog.actual_weight)
            .join(WorkoutSession, WorkoutSession.id == WorkoutSetLog.session_id)
            .where(
                WorkoutSession.user_id == user_id,
                WorkoutSetLog.exercise_id.in_(ex_ids),
                WorkoutSetLog.actual_weight.is_not(None),
            )
            .order_by(WorkoutSetLog.logged_at.desc(), WorkoutSetLog.id.desc())
            .limit(1)
        )
        return (await db.execute(q)).scalar_one_or_none()

    return goal.current_value


async def _attach_progress(db: AsyncSession, user_id: UUID, goals):
    for goal in goals:
        computed = await _compute_current_value(db, user_id, goal)
        goal.current_value = computed
    return goals


async def list_goals(db: AsyncSession, user_id, status: str | None, page: int, page_size: int):
    q = select(Goal).where(Goal.user_id == user_id)
    if status:
        q = q.where(Goal.status == status)
    q = q.order_by(Goal.created_at.desc())
    result = await paginate(db, q, page, page_size)
    await _attach_progress(db, user_id, result["data"])
    return result


async def create_goal(db: AsyncSession, user_id, payload: GoalCreate):
    goal = Goal(
        user_id=user_id,
        goal_type=payload.goal_type.value,
        status="active",
        target_value=payload.target_value,
        deadline=payload.deadline,
        exercise_name=payload.exercise_name,
        target_reps=payload.target_reps,
        body_part=payload.body_part,
        target_workouts_per_week=payload.target_workouts_per_week,
        protein_target_g=payload.protein_target_g,
        notes=payload.notes,
    )
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    await _attach_progress(db, user_id, [goal])
    return goal


async def update_goal(db: AsyncSession, goal_id: UUID, user_id, payload: GoalPatch):
    goal = await _get_goal_owned(db, goal_id, user_id)
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        data["status"] = data["status"].value
    for k, v in data.items():
        setattr(goal, k, v)
    await db.commit()
    await db.refresh(goal)
    await _attach_progress(db, user_id, [goal])
    return goal


async def delete_goal(db: AsyncSession, goal_id: UUID, user_id):
    goal = await _get_goal_owned(db, goal_id, user_id)
    await db.delete(goal)
    await db.commit()
