from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.loop import run_agent, _resolve_mentions
from app.config import settings
from app.core.exceptions import ValidationError
from app.core.rate_limit import enforce_rate_limit_safe, get_client_ip
from app.database import get_db
from app.dependencies import get_current_user
from app.models.chat import ChatMessage, ChatSummary
from app.models.user import User
from app.schemas.chat import ChatRequest, ChatMessageResponse
from app.schemas.common import PaginatedResponse
from app.services.common import paginate

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("")
async def chat(
    payload: ChatRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ip = get_client_ip(request)
    await enforce_rate_limit_safe(db, f"chat:user:{current_user.id}", settings.rate_limit_chat_user)
    await enforce_rate_limit_safe(db, f"chat:ip:{ip}", settings.rate_limit_chat_ip)
    fs = payload.form_submission
    if fs and str(getattr(fs, "template", None) or "").strip() == "safety_a2":
        raise ValidationError(
            "Safety check is now part of Assessment. Please complete the assessment form (assessment_a1/reassessment_d) with safety screening fields.",
            details={"template": "safety_a2", "moved_to": "assessment"},
        )
    mentions = await _resolve_mentions(db, current_user.id, payload.message)
    generator = run_agent(
        db,
        current_user,
        payload.message,
        mentions=mentions,
        form_submission=payload.form_submission,
    )
    return StreamingResponse(generator, media_type="text/event-stream")


@router.get("/history", response_model=PaginatedResponse[ChatMessageResponse])
async def history(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    q = select(ChatMessage).where(ChatMessage.user_id == current_user.id).order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
    return await paginate(db, q, page, page_size)


@router.delete("/history")
async def clear_history(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Clear user-visible chat history and AI context history (summaries) for this user.
    # AgentToolLog is audit history and intentionally preserved.
    await db.execute(delete(ChatMessage).where(ChatMessage.user_id == current_user.id))
    await db.execute(delete(ChatSummary).where(ChatSummary.user_id == current_user.id))
    await db.commit()
    return {"status": "ok"}
