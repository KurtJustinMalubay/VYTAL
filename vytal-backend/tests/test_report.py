import pytest
from datetime import date, datetime, timedelta, timezone


@pytest.mark.asyncio
async def test_report_generates_successfully(client, auth_headers):
    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert "latest_assessment" in body
    assert "active_plans" in body
    assert "goals" in body
    assert "nutrition_summary_30_days" in body
    assert "session_history_30_days" in body
    assert "measurement_history" in body


@pytest.mark.asyncio
async def test_report_includes_assessment(client, auth_headers):
    payload = {
        "age": 25,
        "weight_kg": 70.0,
        "height_cm": 175.0,
        "fitness_level": "beginner",
        "equipment": ["dumbbells"],
        "workout_style": ["gym"],
        "injuries": None,
        "days_per_week": 3,
        "safety_has_red_flags": False,
        "safety_acknowledged": True,
        "safety_notes": None,
    }
    await client.post("/assessments", json=payload, headers=auth_headers)
    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    assessment = res.json()["latest_assessment"]
    assert assessment is not None
    assert assessment["age"] == 25
    assert assessment["weight_kg"] == 70.0
    assert assessment["fitness_level"] == "beginner"


@pytest.mark.asyncio
async def test_report_includes_active_plans(client, auth_headers):
    ex = (await client.post("/exercises", json={
        "name": "Push Up", "muscle_groups": ["chest"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None
    }, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Push"}, headers=auth_headers)).json()
    await client.post(
        f"/routines/{routine['id']}/exercises",
        json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 60},
        headers=auth_headers,
    )
    plan = (await client.post("/workout-plans", json={"name": "Active Plan"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    act = await client.patch(f"/workout-plans/{plan['code']}", json={"status": "active"}, headers=auth_headers)
    assert act.status_code == 200
    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    plans = res.json()["active_plans"]
    assert any(p["code"] == plan["code"] for p in plans)
    p = next(p for p in plans if p["code"] == plan["code"])
    assert p["status"] == "active"
    assert "days" in p
    assert "ai_label" in p and p["ai_label"]


@pytest.mark.asyncio
async def test_report_includes_goals_with_progress(client, auth_headers):
    # weight goal + measurement to compute progress
    goal = (await client.post("/goals", json={"goal_type": "weight", "target_value": 65.0}, headers=auth_headers)).json()
    await client.post("/measurements", json={"metric": "weight", "value": 70.0, "unit": "kg"}, headers=auth_headers)
    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    goals = res.json()["goals"]
    assert any(g["id"] == goal["id"] for g in goals)
    g = next(g for g in goals if g["id"] == goal["id"])
    assert g["goal_type"] == "weight"
    assert g["target_value"] == 65.0
    # progress/current_value should reflect latest weight measurement
    assert g.get("current_value") == 70.0 or "progress" in g


@pytest.mark.asyncio
async def test_report_includes_nutrition_summary(client, auth_headers):
    # log a recent meal
    meal = {
        "meal_name": "Chicken",
        "meal_type": "lunch",
        "calories": 500,
        "protein_g": 40,
        "carbs_g": 30,
        "fats_g": 20,
        "is_estimated": False,
    }
    await client.post("/nutrition", json=meal, headers=auth_headers)
    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    summary = res.json()["nutrition_summary_30_days"]
    assert summary["meal_count"] >= 1
    assert summary["total_calories"] >= 500
    assert "days" in summary


@pytest.mark.asyncio
async def test_report_includes_session_history(client, auth_headers):
    # create plan/routine and a completed session in last 30 days
    ex = (await client.post("/exercises", json={
        "name": "Push Up", "muscle_groups": ["chest"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None
    }, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Push"}, headers=auth_headers)).json()
    await client.post(
        f"/routines/{routine['id']}/exercises",
        json={"exercise_id": ex["id"], "sets": 3, "target_reps": 10, "rest_time_seconds": 60},
        headers=auth_headers,
    )
    plan = (await client.post("/workout-plans", json={"name": "Plan"}, headers=auth_headers)).json()
    await client.post(
        f"/workout-plans/{plan['code']}/days",
        json={"day_number": 1, "label": "Day 1", "routine_id": routine["id"]},
        headers=auth_headers,
    )
    act = await client.patch(f"/workout-plans/{plan['code']}", json={"status": "active"}, headers=auth_headers)
    assert act.status_code == 200

    session = (await client.post("/sessions", json={"plan_id": plan["id"], "routine_id": routine["id"]}, headers=auth_headers)).json()
    await client.patch(f"/sessions/{session['id']}", json={"status": "completed"}, headers=auth_headers)

    res = await client.get("/reports/generate", headers=auth_headers)
    assert res.status_code == 200
    history = res.json()["session_history_30_days"]
    assert isinstance(history, list)
    assert any(s["id"] == session["id"] for s in history)
    s = next(s for s in history if s["id"] == session["id"])
    assert s["status"] == "completed"
