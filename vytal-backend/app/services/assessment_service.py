from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.assessment import Assessment
from app.schemas.assessment import AssessmentCreate
from app.services.common import paginate


async def create_assessment(db: AsyncSession, user_id, payload: AssessmentCreate) -> Assessment:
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
        created_at=datetime.now(timezone.utc),
    )
    db.add(assessment)
    await db.commit()
    await db.refresh(assessment)
    return assessment


async def get_latest_assessment(db: AsyncSession, user_id):
    q = (
        select(Assessment)
        .where(Assessment.user_id == user_id)
        .order_by(Assessment.created_at.desc(), Assessment.id.desc())
        .limit(1)
    )
    return (await db.execute(q)).scalar_one_or_none()


async def list_assessments(db: AsyncSession, user_id, page: int, page_size: int):
    q = (
        select(Assessment)
        .where(Assessment.user_id == user_id)
        .order_by(Assessment.created_at.desc(), Assessment.id.desc())
    )
    return await paginate(db, q, page, page_size)
