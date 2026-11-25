import pytest

pytestmark = pytest.mark.asyncio


async def test_register_success(client):
    res = await client.post("/auth/register", json={"email": "a@b.com", "password": "password123", "name": "User"})
    assert res.status_code == 200
    data = res.json()
    assert data["email"] == "a@b.com"
    assert data["name"] == "User"


async def test_register_duplicate_email_fails(client):
    payload = {"email": "dup@b.com", "password": "password123", "name": "User"}
    await client.post("/auth/register", json=payload)
    res = await client.post("/auth/register", json=payload)
    assert res.status_code == 409


async def test_login_success(client):
    await client.post("/auth/register", json={"email": "l@b.com", "password": "password123", "name": "User"})
    res = await client.post("/auth/login", json={"email": "l@b.com", "password": "password123"})
    assert res.status_code == 200
    assert "access_token" in res.json()


async def test_login_wrong_password_returns_401(client):
    await client.post("/auth/register", json={"email": "w@b.com", "password": "password123", "name": "User"})
    res = await client.post("/auth/login", json={"email": "w@b.com", "password": "wrongpass"})
    assert res.status_code == 401


async def test_me_requires_auth(client):
    res = await client.get("/auth/me")
    assert res.status_code == 401


async def test_me_returns_user(client, auth_headers):
    res = await client.get("/auth/me", headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["email"] == "t@t.com"


async def test_logout_invalidates_token(client, auth_headers):
    # token works before logout
    me = await client.get("/auth/me", headers=auth_headers)
    assert me.status_code == 200

    out = await client.post("/auth/logout", headers=auth_headers)
    assert out.status_code == 200

    # same token should be rejected after logout (DB-backed revocation)
    me_after = await client.get("/auth/me", headers=auth_headers)
    assert me_after.status_code == 401
    body = me_after.json()
    assert body.get("error", {}).get("code") == "UNAUTHORIZED"
