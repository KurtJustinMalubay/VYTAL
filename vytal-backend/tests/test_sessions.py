import pytest


async def setup_plan_routine_exercise(client, auth_headers):
    ex = (await client.post("/exercises", json={
        "name": "Push Up", "muscle_groups": ["chest"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None
    }, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Push Day"}, headers=auth_headers)).json()
    await client.post(f"/routines/{routine['id']}/exercises", json={
        "exercise_id": ex["id"], "sets": 3, "target_reps": 10, "target_duration_seconds": None, "rest_time_seconds": 60
    }, headers=auth_headers)
    plan = (await client.post("/workout-plans", json={"name": "Plan A"}, headers=auth_headers)).json()
    await client.post(f"/workout-plans/{plan['code']}/days", json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]}, headers=auth_headers)
    return {"exercise": ex, "routine": routine, "plan": plan}


@pytest.mark.asyncio
async def test_start_session(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    res = await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "active"
    assert body["plan_id"] == ctx["plan"]["id"]
    assert body["routine_id"] == ctx["routine"]["id"]
    assert "id" in body and "started_at" in body
    assert body.get("sets", []) == []


@pytest.mark.asyncio
async def test_new_session_abandons_active(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    s1 = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    s2 = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    assert s2["status"] == "active"
    # previous should be abandoned
    got_s1 = (await client.get(f"/sessions/{s1['id']}", headers=auth_headers)).json()
    assert got_s1["status"] == "abandoned"
    active = (await client.get("/sessions/active", headers=auth_headers)).json()
    assert active["id"] == s2["id"]


@pytest.mark.asyncio
async def test_get_active_session(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    started = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    res = await client.get("/sessions/active", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body is not None
    assert body["id"] == started["id"]
    assert body["status"] == "active"


@pytest.mark.asyncio
async def test_log_set_reps(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    session = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    res = await client.post(f"/sessions/{session['id']}/sets", json={
        "exercise_id": ctx["exercise"]["id"], "set_number": 1, "actual_reps": 12, "actual_duration_seconds": None, "actual_weight": 20.0
    }, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert len(body["sets"]) == 1
    s = body["sets"][0]
    assert s["actual_reps"] == 12 and s["actual_duration_seconds"] is None and s["actual_weight"] == 20.0


@pytest.mark.asyncio
async def test_log_set_timed(client, auth_headers):
    ex = (await client.post("/exercises", json={"name": "Plank", "muscle_groups": ["core"], "equipment_required": ["none"], "exercise_type": "timed", "notes": None}, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Core"}, headers=auth_headers)).json()
    await client.post(f"/routines/{routine['id']}/exercises", json={
        "exercise_id": ex["id"], "sets": 1, "target_reps": None, "target_duration_seconds": 60, "rest_time_seconds": 30
    }, headers=auth_headers)
    plan = (await client.post("/workout-plans", json={"name": "Plan B"}, headers=auth_headers)).json()
    session = (await client.post("/sessions", json={"plan_id": plan["id"], "routine_id": routine["id"]}, headers=auth_headers)).json()
    res = await client.post(f"/sessions/{session['id']}/sets", json={
        "exercise_id": ex["id"], "set_number": 1, "actual_reps": None, "actual_duration_seconds": 45, "actual_weight": None
    }, headers=auth_headers)
    assert res.status_code == 200
    s = res.json()["sets"][0]
    assert s["actual_duration_seconds"] == 45 and s["actual_reps"] is None


@pytest.mark.asyncio
async def test_log_set_rep_failure(client, auth_headers):
    ex = (await client.post("/exercises", json={"name": "Max Pushups", "muscle_groups": ["chest"], "equipment_required": ["none"], "exercise_type": "rep_failure", "notes": None}, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Test"}, headers=auth_headers)).json()
    await client.post(f"/routines/{routine['id']}/exercises", json={
        "exercise_id": ex["id"], "sets": 1, "target_reps": None, "target_duration_seconds": None, "rest_time_seconds": 60
    }, headers=auth_headers)
    plan = (await client.post("/workout-plans", json={"name": "Plan C"}, headers=auth_headers)).json()
    session = (await client.post("/sessions", json={"plan_id": plan["id"], "routine_id": routine["id"]}, headers=auth_headers)).json()
    res = await client.post(f"/sessions/{session['id']}/sets", json={
        "exercise_id": ex["id"], "set_number": 1, "actual_reps": 25, "actual_duration_seconds": None, "actual_weight": None
    }, headers=auth_headers)
    assert res.status_code == 200
    s = res.json()["sets"][0]
    assert s["actual_reps"] == 25


@pytest.mark.asyncio
async def test_log_set_timed_failure(client, auth_headers):
    ex = (await client.post("/exercises", json={"name": "Dead Hang", "muscle_groups": ["back"], "equipment_required": ["pull_bar"], "exercise_type": "timed_failure", "notes": None}, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Grip"}, headers=auth_headers)).json()
    await client.post(f"/routines/{routine['id']}/exercises", json={
        "exercise_id": ex["id"], "sets": 1, "target_reps": None, "target_duration_seconds": None, "rest_time_seconds": 60
    }, headers=auth_headers)
    plan = (await client.post("/workout-plans", json={"name": "Plan D"}, headers=auth_headers)).json()
    session = (await client.post("/sessions", json={"plan_id": plan["id"], "routine_id": routine["id"]}, headers=auth_headers)).json()
    res = await client.post(f"/sessions/{session['id']}/sets", json={
        "exercise_id": ex["id"], "set_number": 1, "actual_reps": None, "actual_duration_seconds": 37, "actual_weight": None
    }, headers=auth_headers)
    assert res.status_code == 200
    s = res.json()["sets"][0]
    assert s["actual_duration_seconds"] == 37


@pytest.mark.asyncio
async def test_complete_session(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    session = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    res = await client.patch(f"/sessions/{session['id']}", json={"status": "completed"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "completed"
    assert body["completed_at"] is not None


@pytest.mark.asyncio
async def test_resume_returns_completed_sets(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    session = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
    await client.post(f"/sessions/{session['id']}/sets", json={"exercise_id": ctx["exercise"]["id"], "set_number": 1, "actual_reps": 10, "actual_duration_seconds": None, "actual_weight": None}, headers=auth_headers)
    await client.post(f"/sessions/{session['id']}/sets", json={"exercise_id": ctx["exercise"]["id"], "set_number": 2, "actual_reps": 8, "actual_duration_seconds": None, "actual_weight": None}, headers=auth_headers)
    res = await client.get("/sessions/active", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["id"] == session["id"]
    assert len(body["sets"]) == 2


@pytest.mark.asyncio
async def test_session_history_paginated(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    # create a few completed/abandoned sessions
    for _ in range(3):
        s = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
        await client.patch(f"/sessions/{s['id']}", json={"status": "completed"}, headers=auth_headers)
    res = await client.get("/sessions", params={"page": 1, "page_size": 2}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert "data" in body and "pagination" in body
    assert body["pagination"]["total"] >= 3
    assert len(body["data"]) == 2
    assert body["pagination"]["has_next"] is True
