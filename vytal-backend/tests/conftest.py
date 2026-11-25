import os
import asyncio
import uuid
import logging
logging.basicConfig(level=logging.WARNING)
logging.getLogger("sqlalchemy.pool").setLevel(logging.DEBUG)

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

# ensure test db and required secrets before app import
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test.db")
os.environ.setdefault("TEST_DATABASE_URL", "sqlite+aiosqlite:///./test.db")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-0123456789abcdef0123456789")
os.environ.setdefault("AI_PROVIDER", "openai_compat")
os.environ.setdefault("AI_MODEL", "test-model")

from app.main import app as fastapi_app  # noqa: E402
from app.database import Base, get_db  # noqa: E402
import app.models  # noqa: E402,F401
from app.models.user import User  # noqa: E402
from app.core.security import hash_password  # noqa: E402

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "sqlite+aiosqlite:///./test.db")
engine_test = create_async_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False} if TEST_DATABASE_URL.startswith("sqlite") else {},
    poolclass=NullPool,
    echo_pool="debug",
)
TestingSessionLocal = async_sessionmaker(engine_test, expire_on_commit=False)

# Ensure any code touching app.database uses the test engine/session
import app.database as app_db  # noqa: E402
_app_engine_original = app_db.engine
try:
    _app_engine_original.pool.echo = "debug"
except Exception:
    pass
app_db.engine = engine_test
app_db.AsyncSessionLocal = TestingSessionLocal


@pytest_asyncio.fixture(scope="session", loop_scope="session", autouse=True)
async def dispose_engine():
    yield
    await engine_test.dispose()
    try:
        await _app_engine_original.dispose()
    except Exception:
        pass


async def override_get_db():
    async with TestingSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


fastapi_app.dependency_overrides[get_db] = override_get_db


@pytest_asyncio.fixture(scope="function")
async def client():
    async with AsyncClient(transport=ASGITransport(app=fastapi_app), base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture(scope="function", autouse=True)
async def reset_db():
    async with engine_test.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with engine_test.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    import gc

    gc.collect()
    gc.collect()


@pytest_asyncio.fixture
async def auth_headers(client):
    await client.post("/auth/register", json={"email": "t@t.com", "password": "password123", "name": "Test"})
    res = await client.post("/auth/login", json={"email": "t@t.com", "password": "password123"})
    token = res.json().get("access_token")
    return {"Authorization": f"Bearer {token}"}


@pytest_asyncio.fixture
async def db(reset_db):
    async with TestingSessionLocal() as session:
        try:
            yield session
        finally:
            await session.rollback()
            await session.close()


# ---- AI mock helpers ----
from types import SimpleNamespace
from unittest.mock import AsyncMock


def make_tool_call(name, arguments=None, call_id="call_1"):
    if arguments is None:
        arguments = {}
    if not isinstance(arguments, str):
        import json as _json
        arguments = _json.dumps(arguments)
    return SimpleNamespace(
        id=call_id,
        type="function",
        function=SimpleNamespace(name=name, arguments=arguments),
    )


def make_ai_response(content=None, tool_calls=None):
    # tool_calls: list of tool call objects or None
    msg = SimpleNamespace(content=content, tool_calls=tool_calls)
    choice = SimpleNamespace(message=msg, finish_reason="tool_calls" if tool_calls else "stop")
    return SimpleNamespace(choices=[choice])


@pytest_asyncio.fixture
async def mock_ai(monkeypatch):
    """Patch AI client create method; configure .side_effect or .return_value on mock_create."""
    import app.agent.client as agent_client
    import app.agent.loop as agent_loop
    import app.agent.compaction as agent_compaction

    mock_create = AsyncMock()
    # default: harmless text response (and summary response)
    mock_create.return_value = make_ai_response(content="ok")

    # Ensure OpenAI-compatible client path is mockable even if provider config differs
    if getattr(agent_client, "ai_client", None) is None:
        agent_client.ai_client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=mock_create)))
    monkeypatch.setattr(agent_client.ai_client.chat.completions, "create", mock_create)

    # modules that imported names/objects
    if getattr(agent_loop, "ai_client", None) is not None:
        monkeypatch.setattr(agent_loop.ai_client.chat.completions, "create", mock_create)
    else:
        monkeypatch.setattr(agent_loop, "ai_client", agent_client.ai_client, raising=False)
    if getattr(agent_compaction, "ai_client", None) is not None:
        monkeypatch.setattr(agent_compaction.ai_client.chat.completions, "create", mock_create)
    else:
        monkeypatch.setattr(agent_compaction, "ai_client", agent_client.ai_client, raising=False)

    # Gemini client path (if used)
    if getattr(agent_client, "gemini_client", None) is not None:
        if not hasattr(agent_client.gemini_client, "aio"):
            monkeypatch.setattr(agent_client.gemini_client, "aio", SimpleNamespace(models=SimpleNamespace(generate_content=AsyncMock())), raising=False)
        monkeypatch.setattr(agent_client.gemini_client.aio.models, "generate_content", mock_create, raising=False)

    return SimpleNamespace(create=mock_create, make_response=make_ai_response, make_tool_call=make_tool_call)


@pytest_asyncio.fixture
async def user(db):
    u = User(
        id=uuid.uuid4(),
        email="user@test.com",
        password_hash=hash_password("password123"),
        name="User",
    )
    db.add(u)
    await db.commit()
    await db.refresh(u)
    return u


@pytest_asyncio.fixture
async def other_user(db):
    u = User(
        id=uuid.uuid4(),
        email="other@test.com",
        password_hash=hash_password("password123"),
        name="Other",
    )
    db.add(u)
    await db.commit()
    await db.refresh(u)
    return u
