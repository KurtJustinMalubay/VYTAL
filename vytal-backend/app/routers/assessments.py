from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.assessment import AssessmentCreate, AssessmentResponse
from app.schemas.common import PaginatedResponse
from app.services import assessment_service
from app.core.exceptions import ResourceNotFound

router = APIRouter(prefix="/assessments", tags=["assessments"])


@router.post("", response_model=AssessmentResponse)
async def create(payload: AssessmentCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await assessment_service.create_assessment(db, current_user.id, payload)


@router.get("/latest", response_model=AssessmentResponse)
async def latest(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    item = await assessment_service.get_latest_assessment(db, current_user.id)
    if not item:
        raise ResourceNotFound("No assessment found")
    return item


@router.get("", response_model=PaginatedResponse[AssessmentResponse])
async def list_assessments(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await assessment_service.list_assessments(db, current_user.id, page, page_size)
