import logging

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.client import (
    AI_MODEL,
    AI_PROVIDER,
    ai_client,
    gemini_client,
    get_gemini_model_candidates,
    is_gemini_retryable_error,
)
from app.models.chat import ChatMessage, ChatSummary

logger = logging.getLogger(__name__)


async def _generate_summary(prompt: str) -> str | None:
    try:
        if AI_PROVIDER == "gemini":
            if gemini_client is None:
                return None
            from google.genai import types

            candidates = get_gemini_model_candidates() or [AI_MODEL]
            for idx, model_name in enumerate(candidates):
                try:
                    resp = await gemini_client.aio.models.generate_content(
                        model=model_name,
                        contents=[types.Content(role="user", parts=[types.Part.from_text(text=prompt)])],
                    )
                    return getattr(resp, "text", None) or ""
                except Exception as exc:
                    retryable = is_gemini_retryable_error(exc)
                    if retryable and idx + 1 < len(candidates):
                        logger.warning(
                            "agent.compaction.retry_fallback failed_model=%s next_model=%s err=%s",
                            model_name,
                            candidates[idx + 1],
                            exc,
                        )
                        continue
                    if retryable:
                        logger.warning("agent.compaction.capacity_exhausted model=%s err=%s", model_name, exc)
                        return None
                    raise

        if ai_client is None:
            return None
        resp = await ai_client.chat.completions.create(
            model=AI_MODEL,
            messages=[{"role": "user", "content": prompt}],
        )
        return resp.choices[0].message.content or ""
    except Exception:
        # best effort; don't fail main flow
        logger.exception("agent.compaction.generate_summary_failed")
        return None


async def maybe_compact_conversation(db: AsyncSession, user_id):
    # count non-compacted
    q = (
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id, ChatMessage.is_compacted == False)
        .order_by(ChatMessage.created_at.asc())
    )
    msgs = (await db.execute(q)).scalars().all()
    if len(msgs) <= 10:
        return
    # exclude 5 most recent
    to_summarize = msgs[:-5]
    if not to_summarize:
        return
    convo = "\n".join([f"{m.role}: {m.content}" for m in to_summarize])
    prompt = (
        "Summarize the following fitness coaching conversation concisely. Capture: key facts about the user's fitness state, assessments created/reassessed (including safety red-flag/referral boundaries given, no sensitive medical detail), goals set/updated, plan intake preferences (C1), plans created or modified (codes/names), decisions made, and important constraints. Be specific with names, codes, numbers.\n\n"
        + convo
    )
    summary_text = await _generate_summary(prompt)
    if summary_text is None:
        return
    last_id = to_summarize[-1].id
    summary = ChatSummary(user_id=user_id, summary_text=summary_text, covers_up_to_message_id=last_id)
    db.add(summary)
    ids = [m.id for m in to_summarize]
    await db.execute(update(ChatMessage).where(ChatMessage.id.in_(ids)).values(is_compacted=True))
    await db.commit()
