import pytest
from uuid import uuid4

from app.models.exercise import Exercise
from app.models.user import User
from app.core.security import hash_password


EXERCISE_PAYLOAD = {
    "name": "Push Up",
    "muscle_groups": ["chest", "triceps"],
    "equipment_required": ["none"],
    "exercise_type": "reps",
    "notes": "Keep core tight",
}


async def _register_and_login(client, email: str, password: str = "password123", name: str = "User"):
    await client.post("/auth/register", json={"email": email, "password": password, "name": name})
    res = await client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_search_by_query(client, auth_headers):
    await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    await client.post(
        "/exercises",
        json={**EXERCISE_PAYLOAD, "name": "Pull Up", "muscle_groups": ["back", "biceps"], "equipment_required": ["pull_bar"]},
        headers=auth_headers,
    )
    res = await client.get("/exercises", params={"q": "push"}, headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    assert any(ex["name"] == "Push Up" for ex in data)
    assert all("push" in ex["name"].lower() for ex in data)


@pytest.mark.asyncio
async def test_search_by_muscle_group(client, auth_headers):
    await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    await client.post(
        "/exercises",
        json={**EXERCISE_PAYLOAD, "name": "Squat", "muscle_groups": ["quads", "glutes"], "equipment_required": ["none"]},
        headers=auth_headers,
    )
    res = await client.get("/exercises", params={"muscle_group": "chest"}, headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1
    assert all("chest" in ex["muscle_groups"] for ex in data)


@pytest.mark.asyncio
async def test_search_by_equipment(client, auth_headers):
    await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    await client.post(
        "/exercises",
        json={**EXERCISE_PAYLOAD, "name": "Dumbbell Curl", "muscle_groups": ["biceps"], "equipment_required": ["dumbbells"]},
        headers=auth_headers,
    )
    res = await client.get("/exercises", params={"equipment": "dumbbells"}, headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1
    assert all("dumbbells" in ex["equipment_required"] for ex in data)


@pytest.mark.asyncio
async def test_search_by_type(client, auth_headers):
    await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    await client.post(
        "/exercises",
        json={**EXERCISE_PAYLOAD, "name": "Plank", "exercise_type": "timed", "muscle_groups": ["core"]},
        headers=auth_headers,
    )
    res = await client.get("/exercises", params={"exercise_type": "timed"}, headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1
    assert all(ex["exercise_type"] == "timed" for ex in data)


@pytest.mark.asyncio
async def test_create_unverified_exercise(client, auth_headers):
    res = await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["name"] == "Push Up"
    assert body["is_verified"] is False
    assert body["muscle_groups"] == ["chest", "triceps"]
    assert body["equipment_required"] == ["none"]
    assert body["exercise_type"] == "reps"
    assert "id" in body


@pytest.mark.asyncio
async def test_get_exercise_by_id(client, auth_headers):
    created = await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    ex_id = created.json()["id"]
    res = await client.get(f"/exercises/{ex_id}", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["id"] == ex_id
    assert body["name"] == "Push Up"
    assert body["library_scope"] == "personal"
    assert body["is_official"] is False

    missing = await client.get(f"/exercises/{uuid4()}", headers=auth_headers)
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_personal_exercise_not_visible_to_other_user(client, auth_headers):
    created = await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    ex_id = created.json()["id"]

    other_headers = await _register_and_login(client, "other-user@test.com", name="Other")
    res_get = await client.get(f"/exercises/{ex_id}", headers=other_headers)
    assert res_get.status_code == 404

    res_list = await client.get("/exercises", params={"q": "Push"}, headers=other_headers)
    assert res_list.status_code == 200
    assert all(ex["id"] != ex_id for ex in res_list.json())


@pytest.mark.asyncio
async def test_official_exercise_visible_and_not_deletable_via_user_api(client, auth_headers, db):
    official = Exercise(
        name="Official Seed Move",
        is_verified=True,
        user_id=None,
        muscle_groups=["chest"],
        equipment_required=["none"],
        exercise_type="reps",
        notes=None,
    )
    db.add(official)
    await db.commit()
    await db.refresh(official)

    listed = await client.get("/exercises", params={"q": "Official Seed"}, headers=auth_headers)
    assert listed.status_code == 200
    items = listed.json()
    match = next((ex for ex in items if ex["id"] == str(official.id)), None)
    assert match is not None
    assert match["is_official"] is True
    assert match["library_scope"] == "official"

    got = await client.get(f"/exercises/{official.id}", headers=auth_headers)
    assert got.status_code == 200
    assert got.json()["is_official"] is True

    delete_res = await client.delete(f"/exercises/{official.id}", headers=auth_headers)
    assert delete_res.status_code == 403


@pytest.mark.asyncio
async def test_delete_unreferenced_personal_exercise(client, auth_headers):
    created = await client.post("/exercises", json={**EXERCISE_PAYLOAD, "name": "Temp Personal"}, headers=auth_headers)
    assert created.status_code == 200
    ex_id = created.json()["id"]

    delete_res = await client.delete(f"/exercises/{ex_id}", headers=auth_headers)
    assert delete_res.status_code == 204

    get_res = await client.get(f"/exercises/{ex_id}", headers=auth_headers)
    assert get_res.status_code == 404


@pytest.mark.asyncio
async def test_delete_personal_exercise_blocked_if_referenced_by_routine(client, auth_headers):
    ex_res = await client.post("/exercises", json={**EXERCISE_PAYLOAD, "name": "Routine Ref Move"}, headers=auth_headers)
    assert ex_res.status_code == 200
    ex_id = ex_res.json()["id"]

    routine_res = await client.post("/routines", json={"name": "R1"}, headers=auth_headers)
    assert routine_res.status_code == 200
    routine_id = routine_res.json()["id"]

    add_res = await client.post(
        f"/routines/{routine_id}/exercises",
        json={
            "exercise_id": ex_id,
            "sets": 3,
            "target_reps": 10,
            "target_duration_seconds": None,
            "rest_time_seconds": 60,
        },
        headers=auth_headers,
    )
    assert add_res.status_code == 200

    delete_res = await client.delete(f"/exercises/{ex_id}", headers=auth_headers)
    assert delete_res.status_code == 409
    assert delete_res.json()["error"]["code"] == "CONFLICT"


@pytest.mark.asyncio
async def test_delete_personal_exercise_blocked_if_referenced_by_set_log(client, auth_headers):
    # exercise
    ex_res = await client.post("/exercises", json={**EXERCISE_PAYLOAD, "name": "Logged Move"}, headers=auth_headers)
    assert ex_res.status_code == 200
    ex_id = ex_res.json()["id"]
    # routine with exercise
    routine_res = await client.post("/routines", json={"name": "Push Day"}, headers=auth_headers)
    assert routine_res.status_code == 200
    routine_id = routine_res.json()["id"]
    add_res = await client.post(
        f"/routines/{routine_id}/exercises",
        json={"exercise_id": ex_id, "sets": 3, "target_reps": 8, "target_duration_seconds": None, "rest_time_seconds": 90},
        headers=auth_headers,
    )
    assert add_res.status_code == 200
    # plan + day + activate
    plan_res = await client.post("/workout-plans", json={"name": "P", "description": "d"}, headers=auth_headers)
    assert plan_res.status_code == 200
    code = plan_res.json()["code"]
    day_res = await client.post(
        f"/workout-plans/{code}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine_id},
        headers=auth_headers,
    )
    assert day_res.status_code == 200
    act = await client.patch(f"/workout-plans/{code}", json={"status": "active"}, headers=auth_headers)
    assert act.status_code == 200
    plan_id = act.json()["id"]
    # start session and log set
    sess_res = await client.post("/sessions", json={"plan_id": plan_id, "routine_id": routine_id}, headers=auth_headers)
    assert sess_res.status_code == 200
    session_id = sess_res.json()["id"]
    set_res = await client.post(
        f"/sessions/{session_id}/sets",
        json={"exercise_id": ex_id, "set_number": 1, "actual_reps": 8, "actual_duration_seconds": None, "actual_weight": None},
        headers=auth_headers,
    )
    assert set_res.status_code == 200

    delete_res = await client.delete(f"/exercises/{ex_id}", headers=auth_headers)
    assert delete_res.status_code == 409
    assert delete_res.json()["error"]["code"] == "CONFLICT"


@pytest.mark.asyncio
async def test_update_personal_exercise_success(client, auth_headers):
    created = await client.post("/exercises", json=EXERCISE_PAYLOAD, headers=auth_headers)
    assert created.status_code == 200
    ex_id = created.json()["id"]

    patch_res = await client.patch(
        f"/exercises/{ex_id}",
        json={
            "name": "Incline Push Up",
            "muscle_groups": ["abs", "triceps"],  # alias normalization -> core,triceps
            "equipment_required": ["none"],
            "exercise_type": "reps",
            "notes": "Updated",
        },
        headers=auth_headers,
    )
    assert patch_res.status_code == 200
    body = patch_res.json()
    assert body["id"] == ex_id
    assert body["name"] == "Incline Push Up"
    assert body["muscle_groups"] == ["core", "triceps"]
    assert body["notes"] == "Updated"
    assert body["is_official"] is False
    assert body["library_scope"] == "personal"


@pytest.mark.asyncio
async def test_update_personal_exercise_allowed_when_referenced(client, auth_headers):
    ex_res = await client.post("/exercises", json={**EXERCISE_PAYLOAD, "name": "Referenced Update Move"}, headers=auth_headers)
    assert ex_res.status_code == 200
    ex_id = ex_res.json()["id"]

    routine_res = await client.post("/routines", json={"name": "R-update"}, headers=auth_headers)
    assert routine_res.status_code == 200
    routine_id = routine_res.json()["id"]
    add_res = await client.post(
        f"/routines/{routine_id}/exercises",
        json={
            "exercise_id": ex_id,
            "sets": 3,
            "target_reps": 10,
            "target_duration_seconds": None,
            "rest_time_seconds": 60,
        },
        headers=auth_headers,
    )
    assert add_res.status_code == 200

    patch_res = await client.patch(
        f"/exercises/{ex_id}",
        json={"name": "Referenced Updated Name", "notes": "still referenced"},
        headers=auth_headers,
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "Referenced Updated Name"


@pytest.mark.asyncio
async def test_update_official_exercise_forbidden(client, auth_headers, db):
    official = Exercise(
        name="Official Immutable",
        is_verified=True,
        user_id=None,
        muscle_groups=["chest"],
        equipment_required=["none"],
        exercise_type="reps",
        notes=None,
    )
    db.add(official)
    await db.commit()
    await db.refresh(official)

    res = await client.patch(f"/exercises/{official.id}", json={"name": "Nope"}, headers=auth_headers)
    assert res.status_code == 403


@pytest.mark.asyncio
async def test_update_other_users_personal_exercise_not_found(client, auth_headers):
    created = await client.post("/exercises", json={**EXERCISE_PAYLOAD, "name": "Private Move"}, headers=auth_headers)
    assert created.status_code == 200
    ex_id = created.json()["id"]

    other_headers = await _register_and_login(client, "other-update@test.com", name="Other2")
    res = await client.patch(f"/exercises/{ex_id}", json={"name": "Hacked"}, headers=other_headers)
    assert res.status_code == 404
