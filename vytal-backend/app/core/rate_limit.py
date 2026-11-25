from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import RateLimited
from app.models.rate_limit import RateLimitCounter


_LIMIT_RE = re.compile(r"^\s*(\d+)\s*/\s*(\d+)\s*([smhd])\s*$", re.IGNORECASE)
_UNIT_SECONDS = {"s": 1, "m": 60, "h": 3600, "d": 86400}


def parse_rate_limit(spec: str | None) -> tuple[int, int] | None:
    """Parse '<limit>/<window><unit>' into (limit, window_seconds).

    Returns None to disable limiting for None/empty/"0" specs or when limit/window resolve to <= 0.
    Raises ValueError for invalid non-empty specs so configuration can fail fast.
    """
    if spec is None:
        return None
    spec = str(spec).strip()
    if spec == "" or spec == "0":
        return None
    m = _LIMIT_RE.match(spec)
    if not m:
        raise ValueError(f"Invalid rate limit spec: {spec}")
    limit = int(m.group(1))
    window_value = int(m.group(2))
    unit = m.group(3).lower()
    if limit <= 0 or window_value <= 0:
        return None
    return limit, window_value * _UNIT_SECONDS[unit]


def validate_rate_limit_spec(spec: str | None, *, name: str = "rate_limit") -> str | None:
    """Normalize/validate a rate-limit spec string for config use.

    Accepts None/empty/"0" as disabled. Returns normalized stripped spec or "0" for disabled inputs.
    """
    if spec is None:
        return "0"
    normalized = str(spec).strip()
    if normalized == "":
        return "0"
    if normalized == "0":
        return "0"
    # parse for validation (raises ValueError if invalid)
    parsed = parse_rate_limit(normalized)
    if parsed is None:
        # e.g. 0/10m -> disabled
        return "0"
    # return compact normalized representation
    m = _LIMIT_RE.match(normalized)
    assert m is not None
    return f"{int(m.group(1))}/{int(m.group(2))}{m.group(3).lower()}"


def window_start(now: datetime, window_seconds: int) -> datetime:
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)
    epoch = int(now.timestamp())
    bucket_epoch = epoch - (epoch % window_seconds)
    return datetime.fromtimestamp(bucket_epoch, tz=timezone.utc)


def get_client_ip(request) -> str:
    if request is None:
        return "unknown"
    try:
        client = getattr(request, "client", None)
        host = getattr(client, "host", None) if client else None
        if host:
            return str(host)
    except Exception:
        pass
    return "unknown"


async def enforce_rate_limit(db: AsyncSession, bucket_key: str, spec: str | None, *, detail: str | None = None) -> None:
    parsed = parse_rate_limit(spec)
    if parsed is None:
        return
    limit, window_seconds = parsed
    now = datetime.now(timezone.utc)
    ws = window_start(now, window_seconds)

    # read current counter
    q = select(RateLimitCounter).where(
        RateLimitCounter.bucket_key == bucket_key,
        RateLimitCounter.window_start == ws,
    )
    counter = (await db.execute(q)).scalar_one_or_none()
    if counter is not None:
        if counter.count >= limit:
            raise RateLimited(detail or "Rate limit exceeded")
        counter.count += 1
        await db.flush()
        return

    # create new counter row; handle race on unique constraint
    counter = RateLimitCounter(bucket_key=bucket_key, window_start=ws, count=1)
    db.add(counter)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()  # rollback savepoint/state for this failed insert attempt in current txn context
        # retry once by incrementing existing row in a fresh state
        # caller session is request-scoped; rollback here is problematic for overall request if other work done.
        # To minimize impact, use SAVEPOINT-like behavior via begin_nested when supported.
        raise
    return


async def enforce_rate_limit_safe(db: AsyncSession, bucket_key: str, spec: str | None, *, detail: str | None = None) -> None:
    """Enforce with race-safe retry using nested transaction when possible."""
    parsed = parse_rate_limit(spec)
    if parsed is None:
        return
    limit, window_seconds = parsed
    now = datetime.now(timezone.utc)
    ws = window_start(now, window_seconds)

    async def _attempt() -> bool:
        q = select(RateLimitCounter).where(
            RateLimitCounter.bucket_key == bucket_key,
            RateLimitCounter.window_start == ws,
        )
        counter = (await db.execute(q)).scalar_one_or_none()
        if counter is not None:
            if counter.count >= limit:
                raise RateLimited(detail or "Rate limit exceeded")
            counter.count += 1
            await db.flush()
            return True
        db.add(RateLimitCounter(bucket_key=bucket_key, window_start=ws, count=1))
        await db.flush()
        return True

    try:
        async with db.begin_nested():
            await _attempt()
            return
    except IntegrityError:
        # concurrent insert won/lost; retry read+increment path
        pass
    except RateLimited:
        raise

    async with db.begin_nested():
        q = select(RateLimitCounter).where(
            RateLimitCounter.bucket_key == bucket_key,
            RateLimitCounter.window_start == ws,
        )
        counter = (await db.execute(q)).scalar_one_or_none()
        if counter is None:
            db.add(RateLimitCounter(bucket_key=bucket_key, window_start=ws, count=1))
            await db.flush()
            return
        if counter.count >= limit:
            raise RateLimited(detail or "Rate limit exceeded")
        counter.count += 1
        await db.flush()
