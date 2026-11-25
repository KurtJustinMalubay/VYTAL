from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.goal import GoalCreate, GoalPatch, GoalResponse, GoalStatus
from app.services import goal_service

router = APIRouter(prefix="/goals", tags=["goals"])


@router.get("", response_model=PaginatedResponse[GoalResponse])
async def list_goals(
    status: GoalStatus | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await goal_service.list_goals(db, current_user.id, status.value if status else None, page, page_size)


@router.post("", response_model=GoalResponse)
async def create_goal(payload: GoalCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await goal_service.create_goal(db, current_user.id, payload)


@router.patch("/{goal_id}", response_model=GoalResponse)
async def update_goal(goal_id: UUID, payload: GoalPatch, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await goal_service.update_goal(db, goal_id, current_user.id, payload)


@router.delete("/{goal_id}")
async def delete_goal(goal_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await goal_service.delete_goal(db, goal_id, current_user.id)
    return {"status": "ok"}
