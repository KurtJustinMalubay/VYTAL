import base64
import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from uuid import UUID

import bcrypt
from jose import JWTError, jwt

from app.config import settings
from app.core.exceptions import Unauthorized


def _prehash_password(password: str) -> bytes:
    # bcrypt has a 72-byte input limit; pre-hash to support long/unicode passwords safely
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    return base64.b64encode(digest)


def hash_password(password: str) -> str:
    prehashed = _prehash_password(password)
    return bcrypt.hashpw(prehashed, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    prehashed = _prehash_password(plain_password)
    try:
        return bcrypt.checkpw(prehashed, password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: UUID | str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=settings.jwt_expire_days)
    payload = {"user_id": str(user_id), "exp": expire, "jti": uuid.uuid4().hex}
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError as e:
        raise Unauthorized("Missing or invalid JWT") from e
    user_id = payload.get("user_id")
    jti = payload.get("jti")
    if not user_id or not jti:
        raise Unauthorized("Missing or invalid JWT")
    return payload


def token_expiry_datetime(payload: dict) -> datetime:
    exp = payload.get("exp")
    if isinstance(exp, datetime):
        dt = exp
    elif isinstance(exp, (int, float)):
        dt = datetime.fromtimestamp(exp, tz=timezone.utc)
    else:
        raise Unauthorized("Missing or invalid JWT")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)
