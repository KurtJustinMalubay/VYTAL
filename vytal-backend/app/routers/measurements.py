from datetime import date
from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.measurement import MeasurementCreate, MeasurementMetric, MeasurementResponse
from app.services import measurement_service

router = APIRouter(prefix="/measurements", tags=["measurements"])


@router.get("", response_model=PaginatedResponse[MeasurementResponse])
async def list_measurements(
    metric: MeasurementMetric | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await measurement_service.list_measurements(
        db, current_user.id, metric.value if metric else None, start_date, end_date, page, page_size
    )


@router.post("", response_model=MeasurementResponse)
async def create_measurement(payload: MeasurementCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await measurement_service.create_measurement(db, current_user.id, payload)


@router.delete("/{measurement_id}")
async def delete_measurement(measurement_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await measurement_service.delete_measurement(db, measurement_id, current_user.id)
    return {"status": "ok"}
