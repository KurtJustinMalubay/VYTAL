from datetime import date, datetime, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Forbidden, ResourceNotFound
from app.models.nutrition import MealLog
from app.schemas.nutrition import MealLogCreate, MealLogPatch
from app.services.common import paginate


async def _get_meal_owned(db: AsyncSession, meal_id: UUID, user_id: UUID):
    meal = (await db.execute(select(MealLog).where(MealLog.id == meal_id))).scalar_one_or_none()
    if not meal:
        raise ResourceNotFound("Meal log not found")
    if meal.user_id != user_id:
        raise Forbidden("Resource belongs to another user")
    return meal


async def list_meals(db: AsyncSession, user_id, start_date: date | None, end_date: date | None, page: int, page_size: int):
    q = select(MealLog).where(MealLog.user_id == user_id)
    if start_date:
        q = q.where(func.date(MealLog.timestamp) >= start_date)
    if end_date:
        q = q.where(func.date(MealLog.timestamp) <= end_date)
    q = q.order_by(MealLog.timestamp.desc())
    return await paginate(db, q, page, page_size)


async def create_meal(db: AsyncSession, user_id, payload: MealLogCreate):
    meal = MealLog(
        user_id=user_id,
        meal_name=payload.meal_name,
        meal_type=payload.meal_type.value,
        calories=payload.calories,
        protein_g=payload.protein_g,
        carbs_g=payload.carbs_g,
        fats_g=payload.fats_g,
        is_estimated=payload.is_estimated,
        timestamp=payload.timestamp or datetime.now(timezone.utc),
        notes=payload.notes,
    )
    db.add(meal)
    await db.commit()
    await db.refresh(meal)
    return meal


async def update_meal(db: AsyncSession, meal_id: UUID, user_id, payload: MealLogPatch):
    meal = await _get_meal_owned(db, meal_id, user_id)
    data = payload.model_dump(exclude_unset=True)
    if "meal_type" in data and data["meal_type"] is not None:
        data["meal_type"] = data["meal_type"].value
    for k, v in data.items():
        setattr(meal, k, v)
    await db.commit()
    await db.refresh(meal)
    return meal


async def delete_meal(db: AsyncSession, meal_id: UUID, user_id):
    meal = await _get_meal_owned(db, meal_id, user_id)
    await db.delete(meal)
    await db.commit()


async def get_summary(db: AsyncSession, user_id, target_date: date):
    q = select(MealLog).where(MealLog.user_id == user_id, func.date(MealLog.timestamp) == target_date)
    meals = (await db.execute(q)).scalars().all()
    return {
        "date": target_date,
        "total_calories": sum(m.calories for m in meals),
        "total_protein_g": sum(m.protein_g for m in meals),
        "total_carbs_g": sum(m.carbs_g for m in meals),
        "total_fats_g": sum(m.fats_g for m in meals),
        "meal_count": len(meals),
        "estimated_meal_count": sum(1 for m in meals if m.is_estimated),
    }
