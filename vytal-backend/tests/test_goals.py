import pytest
from datetime import date, timedelta


async def setup_plan_routine_exercise(client, auth_headers):
    ex = (await client.post("/exercises", json={
        "name": "Bench Press", "muscle_groups": ["chest"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": None
    }, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Strength"}, headers=auth_headers)).json()
    plan = (await client.post("/workout-plans", json={"name": "Plan G"}, headers=auth_headers)).json()
    return {"exercise": ex, "routine": routine, "plan": plan}


@pytest.mark.asyncio
async def test_create_weight_goal(client, auth_headers):
    res = await client.post("/goals", json={"goal_type": "weight", "target_value": 65.0, "deadline": "2027-03-01"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["goal_type"] == "weight"
    assert body["target_value"] == 65.0
    assert body["status"] == "active"
    assert "id" in body


@pytest.mark.asyncio
async def test_create_strength_goal(client, auth_headers):
    res = await client.post("/goals", json={"goal_type": "strength", "target_value": 100.0, "exercise_name": "Bench Press", "target_reps": 5}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["goal_type"] == "strength"
    assert body["exercise_name"] == "Bench Press"
    assert body["target_reps"] == 5


@pytest.mark.asyncio
async def test_create_consistency_goal(client, auth_headers):
    res = await client.post("/goals", json={"goal_type": "consistency", "target_value": 4.0, "target_workouts_per_week": 4}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["goal_type"] == "consistency"
    assert body["target_workouts_per_week"] == 4


@pytest.mark.asyncio
async def test_create_body_measure_goal(client, auth_headers):
    res = await client.post("/goals", json={"goal_type": "body_measure", "target_value": 80.0, "body_part": "waist"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["goal_type"] == "body_measure"
    assert body["body_part"] == "waist"


@pytest.mark.asyncio
async def test_create_nutrition_goal(client, auth_headers):
    res = await client.post("/goals", json={"goal_type": "nutrition", "target_value": 2200.0, "protein_target_g": 150.0}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["goal_type"] == "nutrition"
    assert body["protein_target_g"] == 150.0


@pytest.mark.asyncio
async def test_update_goal_status(client, auth_headers):
    goal = (await client.post("/goals", json={"goal_type": "weight", "target_value": 65.0}, headers=auth_headers)).json()
    res = await client.patch(f"/goals/{goal['id']}", json={"status": "achieved"}, headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["status"] == "achieved"


@pytest.mark.asyncio
async def test_goal_progress_weight(client, auth_headers):
    await client.post("/goals", json={"goal_type": "weight", "target_value": 65.0}, headers=auth_headers)
    await client.post("/measurements", json={"metric": "weight", "value": 72.0, "unit": "kg"}, headers=auth_headers)
    await client.post("/measurements", json={"metric": "weight", "value": 70.5, "unit": "kg"}, headers=auth_headers)
    res = await client.get("/goals", headers=auth_headers)
    assert res.status_code == 200
    goals = res.json()["data"]
    weight_goal = next(g for g in goals if g["goal_type"] == "weight")
    assert weight_goal["current_value"] == 70.5


@pytest.mark.asyncio
async def test_goal_progress_consistency(client, auth_headers):
    ctx = await setup_plan_routine_exercise(client, auth_headers)
    await client.post("/goals", json={"goal_type": "consistency", "target_value": 4.0, "target_workouts_per_week": 4}, headers=auth_headers)
    # complete 2 sessions
    for _ in range(2):
        s = (await client.post("/sessions", json={"plan_id": ctx["plan"]["id"], "routine_id": ctx["routine"]["id"]}, headers=auth_headers)).json()
        r = await client.patch(f"/sessions/{s['id']}", json={"status": "completed"}, headers=auth_headers)
        assert r.status_code == 200
    res = await client.get("/goals", headers=auth_headers)
    assert res.status_code == 200
    goals = res.json()["data"]
    consistency_goal = next(g for g in goals if g["goal_type"] == "consistency")
    assert consistency_goal["current_value"] == 2.0


@pytest.mark.asyncio
async def test_delete_goal(client, auth_headers):
    goal = (await client.post("/goals", json={"goal_type": "weight", "target_value": 65.0}, headers=auth_headers)).json()
    res = await client.delete(f"/goals/{goal['id']}", headers=auth_headers)
    assert res.status_code == 200
    listed = await client.get("/goals", headers=auth_headers)
    assert goal["id"] not in [g["id"] for g in listed.json()["data"]]
