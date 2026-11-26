import re

from pydantic_settings import BaseSettings, SettingsConfigDict


_RATE_LIMIT_RE = re.compile(r"^\s*(\d+)\s*/\s*(\d+)\s*([smhd])\s*$", re.IGNORECASE)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    debug: bool = True
    cors_origins: str = ""

    database_url: str = "sqlite+aiosqlite:///./vytal.db"
    test_database_url: str = "sqlite+aiosqlite:///./test.db"

    jwt_secret_key: str | None = None
    jwt_algorithm: str = "HS256"
    jwt_expire_days: int = 7

    ai_provider: str = "openai_compat"  # "openai_compat" | "gemini"

    aikilab_api_key: str = ""
    aikilab_base_url: str = "https://api.aikilabs.example/v1"

    gemini_api_key: str = ""
    gemini_fallback_models: str = "gemini-2.5-flash,gemini-2.0-flash"

    ai_model: str = "gpt-6-luna"

    max_loop_iterations: int = 10
    max_tool_calls_per_iteration: int = 5
    agent_loop_timeout_seconds: int = 45

    # v3 quotas/policies
    personal_exercise_quota_per_user: int = 200
    rate_limit_backend: str = "db"
    rate_limit_login_ip: str = "10/10m"
    rate_limit_login_account: str = "10/10m"
    rate_limit_register_ip: str = "5/60m"
    rate_limit_chat_user: str = "20/10m"
    rate_limit_chat_ip: str = "40/10m"
    rate_limit_report_user: str = "10/10m"
    rate_limit_exercise_create_user: str = "30/60m"


def _normalize_rate_limit_spec(spec: str | None, *, name: str) -> str:
    if spec is None:
        return "0"
    normalized = str(spec).strip()
    if normalized == "" or normalized == "0":
        return "0"
    m = _RATE_LIMIT_RE.match(normalized)
    if not m:
        raise RuntimeError(f"Invalid rate limit spec for {name}: {spec}")
    limit = int(m.group(1))
    window_value = int(m.group(2))
    if limit <= 0 or window_value <= 0:
        return "0"
    return f"{limit}/{window_value}{m.group(3).lower()}"


def _validate_settings(s: Settings) -> Settings:
    secret = (s.jwt_secret_key or "").strip()
    placeholders = {"", "change-me", "change-me-in-production"}
    if secret in placeholders or len(secret) < 32:
        raise RuntimeError(
            "Invalid JWT secret configuration: JWT_SECRET_KEY must be set via environment/.env, "
            "not a placeholder, and at least 32 characters."
        )
    s.jwt_secret_key = secret

    # v3 D15: validate/normalize rate limit specs (allow 0/empty to disable)
    s.rate_limit_backend = (s.rate_limit_backend or "db").strip().lower() or "db"
    s.rate_limit_login_ip = _normalize_rate_limit_spec(s.rate_limit_login_ip, name="rate_limit_login_ip")
    s.rate_limit_login_account = _normalize_rate_limit_spec(s.rate_limit_login_account, name="rate_limit_login_account")
    s.rate_limit_register_ip = _normalize_rate_limit_spec(s.rate_limit_register_ip, name="rate_limit_register_ip")
    s.rate_limit_chat_user = _normalize_rate_limit_spec(s.rate_limit_chat_user, name="rate_limit_chat_user")
    s.rate_limit_chat_ip = _normalize_rate_limit_spec(s.rate_limit_chat_ip, name="rate_limit_chat_ip")
    s.rate_limit_report_user = _normalize_rate_limit_spec(s.rate_limit_report_user, name="rate_limit_report_user")
    s.rate_limit_exercise_create_user = _normalize_rate_limit_spec(
        s.rate_limit_exercise_create_user, name="rate_limit_exercise_create_user"
    )
    return s


settings = _validate_settings(Settings())
