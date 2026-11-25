from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.rate_limit import enforce_rate_limit_safe
from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.services import report_service

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/generate")
async def generate(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await enforce_rate_limit_safe(db, f"report:user:{current_user.id}", settings.rate_limit_report_user)
    return await report_service.generate_report(db, current_user.id)
