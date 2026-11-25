from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, InvalidCredentials
from app.core.security import create_access_token, decode_access_token, hash_password, token_expiry_datetime, verify_password
from app.models.revoked_token import RevokedToken
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest


async def register_user(db: AsyncSession, payload: RegisterRequest) -> User:
    existing = await db.execute(select(User).where(User.email == payload.email))
    if existing.scalar_one_or_none():
        raise Conflict("Email already registered")
    user = User(email=payload.email, password_hash=hash_password(payload.password), name=payload.name)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def login_user(db: AsyncSession, payload: LoginRequest) -> str:
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise InvalidCredentials()
    return create_access_token(user.id)


async def revoke_token(db: AsyncSession, token: str, user: User) -> None:
    from datetime import datetime, timezone
    from sqlalchemy import delete

    payload = decode_access_token(token)
    jti = str(payload.get("jti"))
    existing = await db.execute(select(RevokedToken).where(RevokedToken.jti == jti))
    if existing.scalar_one_or_none() is None:
        db.add(RevokedToken(jti=jti, user_id=user.id, expires_at=token_expiry_datetime(payload)))
    # lazy cleanup of expired records
    now = datetime.now(timezone.utc)
    await db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))
    await db.commit()
