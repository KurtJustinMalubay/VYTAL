import pytest


ASSESSMENT_PAYLOAD = {
    "age": 22,
    "weight_kg": 70.0,
    "height_cm": 170.0,
    "fitness_level": "beginner",
    "equipment": ["dumbbells", "pull_bar"],
    "workout_style": ["calisthenics"],
    "injuries": None,
    "days_per_week": 4,
    "safety_has_red_flags": False,
    "safety_acknowledged": True,
    "safety_notes": None,
}


@pytest.mark.asyncio
async def test_create_assessment(client, auth_headers):
    res = await client.post("/assessments", json=ASSESSMENT_PAYLOAD, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["age"] == 22
    assert body["weight_kg"] == 70.0
    assert body["fitness_level"] == "beginner"
    assert body["equipment"] == ["dumbbells", "pull_bar"]
    assert body["workout_style"] == ["calisthenics"]
    assert body["days_per_week"] == 4
    assert body["safety_has_red_flags"] is False
    assert body["safety_acknowledged"] is True
    assert body["safety_notes"] is None
    assert "id" in body
    assert "user_id" in body
    assert "created_at" in body


@pytest.mark.asyncio
async def test_create_assessment_requires_safety_ack(client, auth_headers):
    payload = {**ASSESSMENT_PAYLOAD, "safety_acknowledged": False}
    res = await client.post("/assessments", json=payload, headers=auth_headers)
    assert res.status_code == 400
    body = res.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_create_assessment_red_flags_allowed_when_acknowledged(client, auth_headers):
    payload = {
        **ASSESSMENT_PAYLOAD,
        "safety_has_red_flags": True,
        "safety_acknowledged": True,
        "safety_notes": "Chest pain in past; doctor cleared light exercise.",
    }
    res = await client.post("/assessments", json=payload, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["safety_has_red_flags"] is True
    assert body["safety_acknowledged"] is True
    assert body["safety_notes"] == "Chest pain in past; doctor cleared light exercise."


@pytest.mark.asyncio
async def test_latest_assessment_returns_most_recent(client, auth_headers):
    first = {**ASSESSMENT_PAYLOAD, "weight_kg": 72.0}
    second = {**ASSESSMENT_PAYLOAD, "weight_kg": 68.0}
    r1 = await client.post("/assessments", json=first, headers=auth_headers)
    assert r1.status_code == 200
    r2 = await client.post("/assessments", json=second, headers=auth_headers)
    assert r2.status_code == 200

    res = await client.get("/assessments/latest", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["weight_kg"] == 68.0
    assert body["id"] == r2.json()["id"]


@pytest.mark.asyncio
async def test_assessment_history_preserved_on_resubmit(client, auth_headers):
    await client.post("/assessments", json={**ASSESSMENT_PAYLOAD, "weight_kg": 72.0}, headers=auth_headers)
    await client.post("/assessments", json={**ASSESSMENT_PAYLOAD, "weight_kg": 68.0}, headers=auth_headers)

    res = await client.get("/assessments", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert "data" in body and "pagination" in body
    assert body["pagination"]["total"] == 2
    assert len(body["data"]) == 2
    weights = [item["weight_kg"] for item in body["data"]]
    assert 72.0 in weights and 68.0 in weights


@pytest.mark.asyncio
async def test_assessment_requires_auth(client):
    res_post = await client.post("/assessments", json=ASSESSMENT_PAYLOAD)
    res_latest = await client.get("/assessments/latest")
    res_list = await client.get("/assessments")
    assert res_post.status_code == 401
    assert res_latest.status_code == 401
    assert res_list.status_code == 401
