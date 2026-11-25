from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.workout import (
    RoutineCreate,
    RoutineExerciseCreate,
    RoutineExerciseUpdate,
    RoutineResponse,
    ReorderExercisesRequest,
)
from app.services import routine_service

router = APIRouter(prefix="/routines", tags=["routines"])


@router.get("", response_model=list[RoutineResponse])
async def list_routines(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.list_routines(db, current_user.id)


@router.post("", response_model=RoutineResponse)
async def create_routine(payload: RoutineCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.create_routine(db, current_user.id, payload)


@router.get("/{routine_id}", response_model=RoutineResponse)
async def get_routine(routine_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.get_routine(db, routine_id, current_user.id)


@router.patch("/{routine_id}", response_model=RoutineResponse)
async def update_routine(routine_id: UUID, payload: RoutineCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.update_routine(db, routine_id, current_user.id, payload)


@router.delete("/{routine_id}")
async def delete_routine(routine_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await routine_service.delete_routine(db, routine_id, current_user.id)
    return {"status": "ok"}


@router.post("/{routine_id}/exercises", response_model=RoutineResponse)
async def add_exercise(routine_id: UUID, payload: RoutineExerciseCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.add_exercise_to_routine(db, routine_id, current_user.id, payload)


@router.patch("/{routine_id}/exercises/{exercise_id}", response_model=RoutineResponse)
async def update_exercise(routine_id: UUID, exercise_id: UUID, payload: RoutineExerciseUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.update_exercise_in_routine(db, routine_id, exercise_id, current_user.id, payload)


@router.delete("/{routine_id}/exercises/{exercise_id}", response_model=RoutineResponse)
async def remove_exercise(routine_id: UUID, exercise_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.remove_exercise_from_routine(db, routine_id, exercise_id, current_user.id)


@router.post("/{routine_id}/exercises/reorder", response_model=RoutineResponse)
async def reorder(routine_id: UUID, payload: ReorderExercisesRequest, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await routine_service.reorder_exercises(db, routine_id, current_user.id, payload.ordered_exercise_ids)
