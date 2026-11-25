from datetime import date
from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.nutrition import MealLogCreate, MealLogPatch, MealLogResponse, NutritionSummary
from app.services import nutrition_service

router = APIRouter(prefix="/nutrition", tags=["nutrition"])


@router.get("", response_model=PaginatedResponse[MealLogResponse])
async def list_nutrition(start_date: date | None = None, end_date: date | None = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await nutrition_service.list_meals(db, current_user.id, start_date, end_date, page, page_size)


@router.post("", response_model=MealLogResponse)
async def create_nutrition(payload: MealLogCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await nutrition_service.create_meal(db, current_user.id, payload)


@router.patch("/{meal_id}", response_model=MealLogResponse)
async def patch_nutrition(meal_id: UUID, payload: MealLogPatch, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await nutrition_service.update_meal(db, meal_id, current_user.id, payload)


@router.delete("/{meal_id}")
async def delete_nutrition(meal_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await nutrition_service.delete_meal(db, meal_id, current_user.id)
    return {"status": "ok"}


@router.get("/summary", response_model=NutritionSummary)
async def summary(date: date = Query(...), db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await nutrition_service.get_summary(db, current_user.id, date)
