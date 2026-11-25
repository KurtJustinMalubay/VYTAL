from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.workout import (
    PlanStatus,
    WorkoutPlanCreate, WorkoutPlanPatch, WorkoutPlanResponse, WorkoutPlanCodeResponse,
    WorkoutPlanDayCreate, WorkoutPlanDayPatch, CloneResponse
)
from app.services import workout_service

router = APIRouter(prefix="/workout-plans", tags=["workout-plans"])


@router.get("", response_model=list[WorkoutPlanResponse])
async def list_plans(
    status: PlanStatus | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await workout_service.list_workout_plans(db, current_user.id, status.value if status else None)


@router.post("", response_model=WorkoutPlanResponse)
async def create_plan(payload: WorkoutPlanCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.create_workout_plan(db, current_user.id, payload)


@router.get("/codes", response_model=list[WorkoutPlanCodeResponse])
async def get_codes(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.get_workout_plan_codes(db, current_user.id)


@router.get("/{code}", response_model=WorkoutPlanResponse)
async def get_plan(code: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.get_workout_plan(db, code, current_user.id)


@router.patch("/{code}", response_model=WorkoutPlanResponse)
async def patch_plan(code: str, payload: WorkoutPlanPatch, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.patch_workout_plan(db, code, current_user.id, payload)


@router.delete("/{code}")
async def delete_plan(code: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await workout_service.delete_workout_plan(db, code, current_user.id)
    return {"status": "ok"}


@router.post("/{code}/days", response_model=WorkoutPlanResponse)
async def add_day(code: str, payload: WorkoutPlanDayCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.add_plan_day(db, code, current_user.id, payload)


@router.patch("/{code}/days/{day_number}", response_model=WorkoutPlanResponse)
async def patch_day(code: str, day_number: int, payload: WorkoutPlanDayPatch, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.patch_plan_day(db, code, day_number, current_user.id, payload)


@router.delete("/{code}/days/{day_number}", response_model=WorkoutPlanResponse)
async def remove_day(code: str, day_number: int, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.remove_plan_day(db, code, day_number, current_user.id)


@router.post("/{code}/clone", response_model=CloneResponse)
async def clone_plan(code: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    new_code = await workout_service.clone_workout_plan(db, code, current_user.id)
    return CloneResponse(new_code=new_code)
