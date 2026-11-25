from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.domain_validation import normalize_muscle_group
from app.core.exceptions import Conflict, Forbidden, ResourceNotFound
from app.core.rate_limit import enforce_rate_limit_safe
from app.models.exercise import Exercise
from app.models.workout import WorkoutRoutineExercise, WorkoutSetLog
from app.schemas.exercise import ExerciseCreate


def _visible_to_user_clause(user_id):
    if user_id is None:
        return Exercise.user_id.is_(None)
    return or_(Exercise.user_id.is_(None), Exercise.user_id == user_id)


async def search_exercises(
    db: AsyncSession,
    q: str | None = None,
    muscle_group: str | None = None,
    equipment: str | None = None,
    exercise_type: str | None = None,
    limit: int = 20,
    user_id=None,
):
    stmt = select(Exercise).where(_visible_to_user_clause(user_id))
    if exercise_type:
        stmt = stmt.where(Exercise.exercise_type == exercise_type)
    # fetch broader set then filter in Python for cross-db JSON array portability
    result = await db.execute(stmt.limit(300))
    items = result.scalars().all()
    if q:
        ql = q.lower()
        items = [e for e in items if ql in (e.name or "").lower()]

    mg_filter = None
    if muscle_group:
        try:
            mg_filter = normalize_muscle_group(muscle_group)
        except Exception:
            mg_filter = muscle_group

    def has_mg(ex):
        return mg_filter in (ex.muscle_groups or []) if mg_filter else True

    def has_eq(ex):
        return equipment in (ex.equipment_required or []) if equipment else True

    filtered = [e for e in items if has_mg(e) and has_eq(e)]
    filtered.sort(key=lambda e: (0 if e.is_verified else 1, (e.name or "").lower(), str(e.id)))
    return filtered[:limit]


async def create_exercise(db: AsyncSession, payload: ExerciseCreate, user_id=None, is_verified: bool = False) -> Exercise:
    # v3 invariants: official => is_verified True and user_id NULL; personal => is_verified False and user_id set
    if user_id is not None and is_verified:
        raise Forbidden("Cannot create official exercises")
    if user_id is None and not is_verified:
        raise Forbidden("Cannot create personal exercises without an owner")

    if user_id is not None and not is_verified:
        await enforce_rate_limit_safe(
            db,
            f"exercise_create:user:{user_id}",
            settings.rate_limit_exercise_create_user,
            detail="Personal exercise creation rate limit exceeded",
        )
        quota = getattr(settings, "personal_exercise_quota_per_user", 200)
        if quota and quota > 0:
            count_q = select(func.count()).select_from(Exercise).where(Exercise.user_id == user_id, Exercise.is_verified == False)  # noqa: E712
            existing_count = (await db.execute(count_q)).scalar_one() or 0
            if existing_count >= quota:
                raise Forbidden("Personal exercise quota exceeded")

    ex = Exercise(
        user_id=user_id,
        name=payload.name,
        is_verified=is_verified,
        muscle_groups=payload.muscle_groups,
        equipment_required=[e.value if hasattr(e, "value") else e for e in payload.equipment_required],
        exercise_type=payload.exercise_type.value if hasattr(payload.exercise_type, "value") else payload.exercise_type,
        notes=payload.notes,
    )
    db.add(ex)
    await db.commit()
    await db.refresh(ex)
    return ex


async def get_exercise(db: AsyncSession, exercise_id, user_id=None):
    stmt = select(Exercise).where(Exercise.id == exercise_id)
    if user_id is not None:
        stmt = stmt.where(_visible_to_user_clause(user_id))
    res = await db.execute(stmt)
    return res.scalar_one_or_none()


async def update_exercise(db: AsyncSession, exercise_id, user_id, payload) -> Exercise:
    """Update a personal exercise owned by the user.

    v3: official exercises immutable; personal exercises owner-updatable even if referenced.
    Agent remains create-only (no agent tool exposed).
    """
    ex = await get_exercise(db, exercise_id, user_id=user_id)
    if not ex:
        raise ResourceNotFound("Exercise not found")
    if ex.is_verified or ex.user_id is None:
        raise Forbidden("Official exercises cannot be modified")
    if ex.user_id != user_id:
        raise ResourceNotFound("Exercise not found")

    data = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else dict(payload)

    if "name" in data and data["name"] is not None:
        ex.name = data["name"]
    if "muscle_groups" in data and data["muscle_groups"] is not None:
        # schema validator normalizes when provided; keep defense-in-depth normalization
        ex.muscle_groups = data["muscle_groups"]
    if "equipment_required" in data and data["equipment_required"] is not None:
        ex.equipment_required = [e.value if hasattr(e, "value") else e for e in data["equipment_required"]]
    if "exercise_type" in data and data["exercise_type"] is not None:
        ex.exercise_type = data["exercise_type"].value if hasattr(data["exercise_type"], "value") else data["exercise_type"]
    if "notes" in data:
        ex.notes = data["notes"]

    await db.commit()
    await db.refresh(ex)
    return ex


async def delete_exercise(db: AsyncSession, exercise_id, user_id) -> None:
    """Delete a personal exercise owned by the user if it is not referenced."""
    ex = await get_exercise(db, exercise_id, user_id=user_id)
    if not ex:
        raise ResourceNotFound("Exercise not found")
    if ex.is_verified or ex.user_id is None:
        raise Forbidden("Official exercises cannot be deleted")
    if ex.user_id != user_id:
        # _visible_to_user_clause should prevent this for other users' personal exercises, but keep defense-in-depth
        raise ResourceNotFound("Exercise not found")

    in_routine = (
        await db.execute(
            select(WorkoutRoutineExercise.id).where(WorkoutRoutineExercise.exercise_id == ex.id).limit(1)
        )
    ).scalar_one_or_none()
    in_set_log = (
        await db.execute(select(WorkoutSetLog.id).where(WorkoutSetLog.exercise_id == ex.id).limit(1))
    ).scalar_one_or_none()
    if in_routine or in_set_log:
        raise Conflict("Cannot delete exercise that is referenced by routines or set logs")

    await db.delete(ex)
    await db.commit()
