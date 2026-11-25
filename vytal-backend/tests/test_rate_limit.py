import pytest

pytestmark = pytest.mark.asyncio


async def test_login_rate_limit_returns_429_rate_limited(client, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_login_ip", "1/10m")
    monkeypatch.setattr(config_mod.settings, "rate_limit_login_account", "0")

    await client.post("/auth/register", json={"email": "rl1@test.com", "password": "password123", "name": "User"})
    first = await client.post("/auth/login", json={"email": "rl1@test.com", "password": "wrongpass"})
    assert first.status_code == 401

    limited = await client.post("/auth/login", json={"email": "rl1@test.com", "password": "wrongpass"})
    assert limited.status_code == 429
    body = limited.json()
    assert body["error"]["code"] == "RATE_LIMITED"
    assert "message" in body["error"]


async def test_register_rate_limit_returns_429_rate_limited(client, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_register_ip", "1/60m")

    first = await client.post("/auth/register", json={"email": "r1@test.com", "password": "password123", "name": "User"})
    assert first.status_code == 200

    limited = await client.post("/auth/register", json={"email": "r2@test.com", "password": "password123", "name": "User2"})
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"


async def test_login_rate_limit_disabled_allows_requests(client, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_login_ip", "0")
    monkeypatch.setattr(config_mod.settings, "rate_limit_login_account", "0")

    await client.post("/auth/register", json={"email": "rl0@test.com", "password": "password123", "name": "User"})
    for _ in range(3):
        res = await client.post("/auth/login", json={"email": "rl0@test.com", "password": "wrongpass"})
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "INVALID_CREDENTIALS"


async def test_exercise_create_rate_limit_returns_429(client, auth_headers, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_exercise_create_user", "1/60m")
    monkeypatch.setattr(config_mod.settings, "personal_exercise_quota_per_user", 200)

    payload = {
        "name": "My Move",
        "muscle_groups": ["chest"],
        "equipment_required": ["none"],
        "exercise_type": "reps",
    }
    first = await client.post("/exercises", json=payload, headers=auth_headers)
    assert first.status_code == 200

    limited = await client.post("/exercises", json={**payload, "name": "My Move 2"}, headers=auth_headers)
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"

async def test_chat_rate_limit_returns_429(client, auth_headers, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_chat_user", "1/10m")
    monkeypatch.setattr(config_mod.settings, "rate_limit_chat_ip", "0")

    res1 = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    res2 = await client.post("/chat", json={"message": "hi again"}, headers=auth_headers)
    assert res2.status_code == 429
    assert res2.json()["error"]["code"] == "RATE_LIMITED"


async def test_report_rate_limit_returns_429(client, auth_headers, monkeypatch):
    import app.config as config_mod

    monkeypatch.setattr(config_mod.settings, "rate_limit_report_user", "1/10m")

    res1 = await client.get("/reports/generate", headers=auth_headers)
    res2 = await client.get("/reports/generate", headers=auth_headers)
    assert res2.status_code == 429
    assert res2.json()["error"]["code"] == "RATE_LIMITED"
