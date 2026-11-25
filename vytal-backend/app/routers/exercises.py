from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ResourceNotFound
from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.assessment import Equipment
from app.schemas.exercise import ExerciseCreate, ExerciseResponse, ExerciseType, ExerciseUpdate
from app.services import exercise_service

router = APIRouter(prefix="/exercises", tags=["exercises"])


@router.get("", response_model=list[ExerciseResponse])
async def list_exercises(
    q: str | None = None,
    muscle_group: str | None = None,
    equipment: Equipment | None = None,
    exercise_type: ExerciseType | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await exercise_service.search_exercises(
        db,
        q=q,
        muscle_group=muscle_group,
        equipment=equipment.value if equipment else None,
        exercise_type=exercise_type.value if exercise_type else None,
        user_id=current_user.id,
    )


@router.post("", response_model=ExerciseResponse)
async def create_exercise(payload: ExerciseCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await exercise_service.create_exercise(db, payload, user_id=current_user.id, is_verified=False)


@router.get("/{exercise_id}", response_model=ExerciseResponse)
async def get_exercise(exercise_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    ex = await exercise_service.get_exercise(db, exercise_id, user_id=current_user.id)
    if not ex:
        raise ResourceNotFound("Exercise not found")
    return ex


@router.patch("/{exercise_id}", response_model=ExerciseResponse)
async def update_exercise(
    exercise_id: UUID,
    payload: ExerciseUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await exercise_service.update_exercise(db, exercise_id, user_id=current_user.id, payload=payload)


@router.delete("/{exercise_id}", status_code=204)
async def delete_exercise(exercise_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await exercise_service.delete_exercise(db, exercise_id, user_id=current_user.id)
    return Response(status_code=204)
