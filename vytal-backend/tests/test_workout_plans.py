import pytest
from uuid import uuid4


async def register_and_login(client, email, password="password123", name="User"):
    await client.post("/auth/register", json={"email": email, "password": password, "name": name})
    res = await client.post("/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def create_exercise(client, auth_headers, name="Push Up", exercise_type="reps"):
    payload = {
        "name": name,
        "muscle_groups": ["chest"],
        "equipment_required": ["none"],
        "exercise_type": exercise_type,
        "notes": None,
    }
    res = await client.post("/exercises", json=payload, headers=auth_headers)
    assert res.status_code == 200
    return res.json()


async def create_routine(client, auth_headers, name="Push Day"):
    res = await client.post("/routines", json={"name": name}, headers=auth_headers)
    assert res.status_code == 200
    return res.json()


async def add_exercise_to_routine(client, auth_headers, routine_id, exercise_id, sets=3, target_reps=10):
    res = await client.post(
        f"/routines/{routine_id}/exercises",
        json={
            "exercise_id": exercise_id,
            "sets": sets,
            "target_reps": target_reps,
            "target_duration_seconds": None,
            "rest_time_seconds": 90,
            "order": 0,
        },
        headers=auth_headers,
    )
    assert res.status_code == 200
    return res.json()


@pytest.mark.asyncio
async def test_create_draft_plan(client, auth_headers):
    res = await client.post("/workout-plans", json={"name": "PPL Split", "description": "Push Pull Legs"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["name"] == "PPL Split"
    assert body["description"] == "Push Pull Legs"
    assert body["status"] == "draft"
    assert "code" in body and body["code"]
    assert "id" in body
    assert body.get("days", []) == []


@pytest.mark.asyncio
async def test_plan_code_is_generated(client, auth_headers):
    res = await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)
    assert res.status_code == 200
    code = res.json()["code"]
    assert isinstance(code, str) and "_" in code


@pytest.mark.asyncio
async def test_get_plan_by_code(client, auth_headers):
    created = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    res = await client.get(f"/workout-plans/{created['code']}", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["code"] == created["code"]
    assert body["id"] == created["id"]
    missing = await client.get("/workout-plans/does_not_exist", headers=auth_headers)
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_assign_routine_to_day(client, auth_headers):
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    routine = await create_routine(client, auth_headers, name="Push Day")
    res = await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Push", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["days"]) == 1
    assert body["days"][0]["day_number"] == 1
    assert body["days"][0]["label"] == "Push"
    assert body["days"][0]["routine"]["id"] == routine["id"]


@pytest.mark.asyncio
async def test_remove_plan_day(client, auth_headers):
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    routine = await create_routine(client, auth_headers)
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    res = await client.delete(f"/workout-plans/{plan['code']}/days/1", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["days"] == []


@pytest.mark.asyncio
async def test_activate_plan(client, auth_headers):
    ex = await create_exercise(client, auth_headers, name="Push Up")
    routine = await create_routine(client, auth_headers, name="Push Day")
    await add_exercise_to_routine(client, auth_headers, routine["id"], ex["id"], sets=3, target_reps=10)
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    res = await client.patch(f"/workout-plans/{plan['code']}", json={"status": "active"}, headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["status"] == "active"


@pytest.mark.asyncio
async def test_archive_plan(client, auth_headers):
    ex = await create_exercise(client, auth_headers, name="Push Up")
    routine = await create_routine(client, auth_headers, name="Push Day")
    await add_exercise_to_routine(client, auth_headers, routine["id"], ex["id"], sets=3, target_reps=10)
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    await client.patch(f"/workout-plans/{plan['code']}", json={"status": "active"}, headers=auth_headers)
    res = await client.patch(f"/workout-plans/{plan['code']}", json={"status": "archived"}, headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["status"] == "archived"


@pytest.mark.asyncio
async def test_clone_creates_draft(client, auth_headers):
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    res = await client.post(f"/workout-plans/{plan['code']}/clone", headers=auth_headers)
    assert res.status_code == 200
    new_code = res.json()["new_code"]
    assert new_code and new_code != plan["code"]
    cloned = (await client.get(f"/workout-plans/{new_code}", headers=auth_headers)).json()
    assert cloned["status"] == "draft"


@pytest.mark.asyncio
async def test_clone_is_deep_copy_original_untouched(client, auth_headers):
    ex = await create_exercise(client, auth_headers, name="Push Up")
    routine = await create_routine(client, auth_headers, name="Push Day")
    await add_exercise_to_routine(client, auth_headers, routine["id"], ex["id"], sets=3, target_reps=10)
    plan = (await client.post("/workout-plans", json={"name": "Original"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Push", "routine_id": routine["id"]},
        headers=auth_headers,
    )

    clone_res = await client.post(f"/workout-plans/{plan['code']}/clone", headers=auth_headers)
    assert clone_res.status_code == 200
    new_code = clone_res.json()["new_code"]
    cloned = (await client.get(f"/workout-plans/{new_code}", headers=auth_headers)).json()
    assert len(cloned["days"]) == 1
    cloned_routine_id = cloned["days"][0]["routine"]["id"]
    assert cloned_routine_id != routine["id"]

    # mutate cloned routine (change exercise prescription)
    upd = await client.patch(
        f"/routines/{cloned_routine_id}/exercises/{ex['id']}",
        json={"sets": 5, "target_reps": 20},
        headers=auth_headers,
    )
    assert upd.status_code == 200

    # original plan's routine must be untouched
    original = (await client.get(f"/workout-plans/{plan['code']}", headers=auth_headers)).json()
    orig_routine = original["days"][0]["routine"]
    assert orig_routine["id"] == routine["id"]
    assert orig_routine["exercises"][0]["sets"] == 3
    assert orig_routine["exercises"][0]["target_reps"] == 10


@pytest.mark.asyncio
async def test_codes_endpoint(client, auth_headers):
    p1 = (await client.post("/workout-plans", json={"name": "Plan 1"}, headers=auth_headers)).json()
    p2 = (await client.post("/workout-plans", json={"name": "Plan 2"}, headers=auth_headers)).json()
    res = await client.get("/workout-plans/codes", headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    codes = {item["code"] for item in data}
    assert p1["code"] in codes and p2["code"] in codes
    for item in data:
        assert "code" in item and "name" in item and "status" in item


@pytest.mark.asyncio
async def test_plan_scoped_to_user(client, auth_headers):
    plan = (await client.post("/workout-plans", json={"name": "Secret Plan"}, headers=auth_headers)).json()
    other_headers = await register_and_login(client, "other2@t.com")
    res = await client.get(f"/workout-plans/{plan['code']}", headers=other_headers)
    assert res.status_code in (403, 404)
    codes = await client.get("/workout-plans/codes", headers=other_headers)
    assert plan["code"] not in [c["code"] for c in codes.json()]
    listed = await client.get("/workout-plans", headers=other_headers)
    assert plan["code"] not in [p["code"] for p in listed.json()]
