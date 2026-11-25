import pytest


async def create_exercise(client, auth_headers, name="Push Up", exercise_type="reps", equipment=None, muscle_groups=None):
    payload = {
        "name": name,
        "muscle_groups": muscle_groups or ["chest"],
        "equipment_required": equipment or ["none"],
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


@pytest.mark.asyncio
async def test_create_routine(client, auth_headers):
    res = await client.post("/routines", json={"name": "Push Day"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["name"] == "Push Day"
    assert "id" in body
    assert body.get("exercises", []) == []


@pytest.mark.asyncio
async def test_add_exercise_to_routine(client, auth_headers):
    routine = await create_routine(client, auth_headers)
    ex = await create_exercise(client, auth_headers)
    res = await client.post(
        f"/routines/{routine['id']}/exercises",
        json={
            "exercise_id": ex["id"],
            "sets": 3,
            "target_reps": 10,
            "rest_time_seconds": 90,
            "order": 0,
        },
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["exercises"]) == 1
    re = body["exercises"][0]
    assert re["exercise_id"] == ex["id"]
    assert re["sets"] == 3
    assert re["target_reps"] == 10
    assert re["rest_time_seconds"] == 90
    assert re["exercise"]["id"] == ex["id"]


@pytest.mark.asyncio
async def test_update_exercise_in_routine(client, auth_headers):
    routine = await create_routine(client, auth_headers)
    ex = await create_exercise(client, auth_headers)
    await client.post(
        f"/routines/{routine['id']}/exercises",
        json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 90},
        headers=auth_headers,
    )
    res = await client.patch(
        f"/routines/{routine['id']}/exercises/{ex['id']}",
        json={"sets": 4, "target_reps": 12, "rest_time_seconds": 120},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["exercises"]) == 1
    re = body["exercises"][0]
    assert re["sets"] == 4
    assert re["target_reps"] == 12
    assert re["rest_time_seconds"] == 120


@pytest.mark.asyncio
async def test_remove_exercise_from_routine(client, auth_headers):
    routine = await create_routine(client, auth_headers)
    ex = await create_exercise(client, auth_headers)
    await client.post(
        f"/routines/{routine['id']}/exercises",
        json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 90},
        headers=auth_headers,
    )
    res = await client.delete(f"/routines/{routine['id']}/exercises/{ex['id']}", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["exercises"] == []


@pytest.mark.asyncio
async def test_reorder_exercises(client, auth_headers):
    routine = await create_routine(client, auth_headers)
    ex1 = await create_exercise(client, auth_headers, name="Push Up")
    ex2 = await create_exercise(client, auth_headers, name="Dip", muscle_groups=["chest", "triceps"], equipment=["dip_bar"])
    ex3 = await create_exercise(client, auth_headers, name="Pike Push Up", muscle_groups=["shoulders"])
    for ex in (ex1, ex2, ex3):
        await client.post(
            f"/routines/{routine['id']}/exercises",
            json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 60},
            headers=auth_headers,
        )
    new_order = [ex3["id"], ex1["id"], ex2["id"]]
    res = await client.post(
        f"/routines/{routine['id']}/exercises/reorder",
        json={"ordered_exercise_ids": new_order},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    got = [re["exercise_id"] for re in sorted(body["exercises"], key=lambda x: x["order"])]
    assert got == new_order


@pytest.mark.asyncio
async def test_delete_routine(client, auth_headers):
    routine = await create_routine(client, auth_headers)
    res = await client.delete(f"/routines/{routine['id']}", headers=auth_headers)
    assert res.status_code == 200
    get_res = await client.get(f"/routines/{routine['id']}", headers=auth_headers)
    assert get_res.status_code == 404


@pytest.mark.asyncio
async def test_routine_scoped_to_user(client, auth_headers):
    routine = await create_routine(client, auth_headers, name="Secret Routine")
    # create second user
    await client.post("/auth/register", json={"email": "other@t.com", "password": "password123", "name": "Other"})
    login = await client.post("/auth/login", json={"email": "other@t.com", "password": "password123"})
    other_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    res = await client.get(f"/routines/{routine['id']}", headers=other_headers)
    assert res.status_code in (403, 404)
    # should not appear in other user's list
    list_res = await client.get("/routines", headers=other_headers)
    assert list_res.status_code == 200
    ids = [r["id"] for r in list_res.json()]
    assert routine["id"] not in ids


@pytest.mark.asyncio
async def test_delete_routine_blocked_when_assigned_to_draft_plan_day(client, auth_headers):
    routine = await create_routine(client, auth_headers, name="Draft Routine")
    plan = (await client.post("/workout-plans", json={"name": "Draft Plan"}, headers=auth_headers)).json()
    add_day = await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    assert add_day.status_code == 200

    res = await client.delete(f"/routines/{routine['id']}", headers=auth_headers)
    assert res.status_code == 409
    body = res.json()
    assert body["error"]["code"] == "CONFLICT"
    assert "referenced by plan days or workout sessions" in body["error"]["message"]


@pytest.mark.asyncio
async def test_delete_routine_blocked_when_referenced_by_session(client, auth_headers):
    ex = await create_exercise(client, auth_headers, name="Push Up")
    routine = await create_routine(client, auth_headers, name="Session Routine")
    await client.post(
        f"/routines/{routine['id']}/exercises",
        json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 60},
        headers=auth_headers,
    )
    plan = (await client.post("/workout-plans", json={"name": "Session Plan"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )

    # start session (creates WorkoutSession referencing routine_id)
    session_res = await client.post(
        "/sessions",
        json={"plan_id": plan["id"], "routine_id": routine["id"]},
        headers=auth_headers,
    )
    assert session_res.status_code == 200

    # remove from plan day to ensure session reference alone blocks deletion
    await client.delete(f"/workout-plans/{plan['code']}/days/1", headers=auth_headers)

    res = await client.delete(f"/routines/{routine['id']}", headers=auth_headers)
    assert res.status_code == 409
    body = res.json()
    assert body["error"]["code"] == "CONFLICT"
    assert "referenced by plan days or workout sessions" in body["error"]["message"]
