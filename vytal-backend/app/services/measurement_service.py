from datetime import date, datetime, timezone
from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.exceptions import Forbidden, ResourceNotFound
from app.models.measurement import BodyMeasurementLog
from app.schemas.measurement import MeasurementCreate
from app.services.common import paginate


async def list_measurements(db: AsyncSession, user_id, metric: str | None, start_date: date | None, end_date: date | None, page: int, page_size: int):
    q = select(BodyMeasurementLog).where(BodyMeasurementLog.user_id == user_id)
    if metric:
        q = q.where(BodyMeasurementLog.metric == metric)
    if start_date:
        q = q.where(func.date(BodyMeasurementLog.logged_at) >= start_date)
    if end_date:
        q = q.where(func.date(BodyMeasurementLog.logged_at) <= end_date)
    q = q.order_by(BodyMeasurementLog.logged_at.desc())
    return await paginate(db, q, page, page_size)


async def create_measurement(db: AsyncSession, user_id, payload: MeasurementCreate):
    m = BodyMeasurementLog(
        user_id=user_id,
        metric=payload.metric.value,
        value=payload.value,
        unit=payload.unit,
        logged_at=payload.logged_at or datetime.now(timezone.utc),
    )
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return m


async def delete_measurement(db: AsyncSession, measurement_id: UUID, user_id):
    m = (await db.execute(select(BodyMeasurementLog).where(BodyMeasurementLog.id == measurement_id))).scalar_one_or_none()
    if not m:
        raise ResourceNotFound("Measurement not found")
    if m.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    await db.delete(m)
    await db.commit()
