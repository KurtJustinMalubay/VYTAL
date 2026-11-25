from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Unauthorized
from app.core.security import decode_access_token
from app.database import get_db
from app.models.revoked_token import RevokedToken
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    if credentials is None or not credentials.credentials:
        raise Unauthorized("Missing or invalid JWT")
    payload = decode_access_token(credentials.credentials)
    try:
        user_id = UUID(str(payload.get("user_id")))
    except Exception:
        raise Unauthorized("Missing or invalid JWT")
    jti = payload.get("jti")
    if jti:
        revoked = await db.execute(select(RevokedToken.id).where(RevokedToken.jti == str(jti)))
        if revoked.scalar_one_or_none() is not None:
            raise Unauthorized("Missing or invalid JWT")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise Unauthorized("Missing or invalid JWT")
    return user


async def cleanup_expired_revoked_tokens(db: AsyncSession) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))
