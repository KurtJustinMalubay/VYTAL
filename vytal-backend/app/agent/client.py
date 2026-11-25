import logging
from app.config import settings

logger = logging.getLogger(__name__)

AI_PROVIDER = (settings.ai_provider or "openai_compat").lower()
AI_MODEL = settings.ai_model

ai_client = None
gemini_client = None


def _parse_csv_models(value: str | None) -> list[str]:
    if not value:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for raw in str(value).split(","):
        model = raw.strip()
        if not model or model in seen:
            continue
        seen.add(model)
        out.append(model)
    return out


def get_gemini_model_candidates() -> list[str]:
    """Ordered Gemini model candidates: configured model first, then fallbacks.

    OpenAI-compatible provider must remain single-model; callers should only use
    this for Gemini transient-capacity fallback.
    """
    configured = (settings.ai_model or AI_MODEL or "").strip()
    candidates: list[str] = []
    if configured:
        candidates.append(configured)
    for model in _parse_csv_models(getattr(settings, "gemini_fallback_models", "")):
        if model not in candidates:
            candidates.append(model)
    return candidates


def is_gemini_retryable_error(exc: Exception) -> bool:
    """Best-effort classification for transient Gemini capacity/availability errors."""
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if isinstance(status, str) and status.isdigit():
        status = int(status)
    if status in {503, 429}:
        return True

    # google.genai errors often expose .status / .response.json() / message payloads
    for attr in ("status", "reason"):
        v = getattr(exc, attr, None)
        if isinstance(v, str):
            u = v.upper()
            if u in {"UNAVAILABLE", "RESOURCE_EXHAUSTED", "TOO_MANY_REQUESTS"}:
                return True
            if "UNAVAILABLE" in u or "RESOURCE_EXHAUSTED" in u or "OVERLOADED" in u:
                return True

    msg = str(exc or "").lower()
    needles = [
        "503",
        "429",
        "unavailable",
        "high demand",
        "temporarily unavailable",
        "resource_exhausted",
        "resource exhausted",
        "overloaded",
        "too many requests",
        "rate limit",
    ]
    return any(n in msg for n in needles)


if AI_PROVIDER == "gemini":
    try:
        from google import genai  # type: ignore

        if not settings.gemini_api_key:
            logger.warning("agent.client.missing_api_key provider=gemini; chat/compaction calls will fail until configured")
        gemini_client = genai.Client(api_key=settings.gemini_api_key or None)
        logger.info(
            "agent.client.configured provider=gemini model=%s fallback_models=%s api_key_set=%s",
            AI_MODEL,
            get_gemini_model_candidates()[1:],
            bool(settings.gemini_api_key),
        )
    except Exception as e:
        logger.exception("agent.client.gemini_init_failed err=%s", e)
        raise
elif AI_PROVIDER == "openai_compat":
    from openai import AsyncOpenAI

    if not settings.aikilab_api_key:
        logger.warning("agent.client.missing_api_key provider=openai_compat; chat/compaction calls will fail until configured")
    ai_client = AsyncOpenAI(
        api_key=settings.aikilab_api_key or "missing-key",
        base_url=settings.aikilab_base_url,
    )
    logger.info(
        "agent.client.configured provider=openai_compat model=%s base_url=%s api_key_set=%s",
        AI_MODEL,
        settings.aikilab_base_url,
        bool(settings.aikilab_api_key),
    )
else:
    raise RuntimeError(f"Unsupported ai_provider '{settings.ai_provider}'. Expected 'openai_compat' or 'gemini'.")
