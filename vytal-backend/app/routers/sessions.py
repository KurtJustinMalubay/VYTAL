from uuid import UUID
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.workout import SessionCreate, SessionPatch, SessionResponse, SetLogCreate
from app.schemas.common import PaginatedResponse
from app.services import workout_service
from app.core.exceptions import ResourceNotFound

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.post("", response_model=SessionResponse)
async def start_session(payload: SessionCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.start_session(db, current_user.id, payload)


@router.get("/active", response_model=SessionResponse | None)
async def get_active(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.get_active_session(db, current_user.id)


@router.post("/{session_id}/sets", response_model=SessionResponse)
async def log_set(session_id: UUID, payload: SetLogCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.log_set(db, session_id, current_user.id, payload)


@router.patch("/{session_id}", response_model=SessionResponse)
async def patch_session(session_id: UUID, payload: SessionPatch, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.patch_session(db, session_id, current_user.id, payload)


@router.get("", response_model=PaginatedResponse[SessionResponse])
async def list_sessions(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.list_sessions(db, current_user.id, page, page_size)


@router.get("/{session_id}", response_model=SessionResponse)
async def get_session(session_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await workout_service.get_session(db, session_id, current_user.id)
