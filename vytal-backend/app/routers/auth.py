from fastapi import APIRouter, Depends, Request
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.rate_limit import enforce_rate_limit_safe, get_client_ip
from app.database import get_db
from app.dependencies import bearer_scheme, get_current_user
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserResponse
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse)
async def register(payload: RegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ip = get_client_ip(request)
    await enforce_rate_limit_safe(db, f"register:ip:{ip}", settings.rate_limit_register_ip)
    return await auth_service.register_user(db, payload)


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ip = get_client_ip(request)
    email_key = (payload.email or "").strip().lower()
    await enforce_rate_limit_safe(db, f"login:ip:{ip}", settings.rate_limit_login_ip)
    await enforce_rate_limit_safe(db, f"login:account:{email_key}", settings.rate_limit_login_account)
    token = await auth_service.login_user(db, payload)
    return TokenResponse(access_token=token)


@router.post("/logout")
async def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if credentials and credentials.credentials:
        await auth_service.revoke_token(db, credentials.credentials, current_user)
    return {"status": "ok"}


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return current_user
