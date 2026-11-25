import pytest
from datetime import date, datetime, timedelta, timezone


MEAL_PAYLOAD = {
    "meal_name": "Chicken Bowl",
    "meal_type": "lunch",
    "calories": 650.0,
    "protein_g": 45.0,
    "carbs_g": 60.0,
    "fats_g": 20.0,
    "is_estimated": False,
    "timestamp": None,
    "notes": "homemade",
}


@pytest.mark.asyncio
async def test_log_meal_manual(client, auth_headers):
    res = await client.post("/nutrition", json=MEAL_PAYLOAD, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["meal_name"] == "Chicken Bowl"
    assert body["meal_type"] == "lunch"
    assert body["calories"] == 650.0
    assert body["is_estimated"] is False
    assert "id" in body and "user_id" in body and "timestamp" in body


@pytest.mark.asyncio
async def test_get_logs_by_date_range(client, auth_headers):
    d1 = datetime(2026, 11, 10, 12, 0, tzinfo=timezone.utc)
    d2 = datetime(2026, 11, 12, 12, 0, tzinfo=timezone.utc)
    d3 = datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)
    for dt in (d1, d2, d3):
        payload = {**MEAL_PAYLOAD, "timestamp": dt.isoformat(), "meal_name": f"Meal {dt.day}"}
        r = await client.post("/nutrition", json=payload, headers=auth_headers)
        assert r.status_code == 200

    res = await client.get("/nutrition", params={"start_date": "2026-11-11", "end_date": "2026-11-13"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["pagination"]["total"] == 1
    assert len(body["data"]) == 1
    assert body["data"][0]["meal_name"] == "Meal 12"


@pytest.mark.asyncio
async def test_correct_meal_log(client, auth_headers):
    created = (await client.post("/nutrition", json=MEAL_PAYLOAD, headers=auth_headers)).json()
    meal_id = created["id"]
    res = await client.patch(
        f"/nutrition/{meal_id}",
        json={"calories": 700.0, "protein_g": 50.0, "is_estimated": False, "notes": "corrected"},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["calories"] == 700.0
    assert body["protein_g"] == 50.0
    assert body["notes"] == "corrected"


@pytest.mark.asyncio
async def test_delete_meal_log(client, auth_headers):
    created = (await client.post("/nutrition", json=MEAL_PAYLOAD, headers=auth_headers)).json()
    meal_id = created["id"]
    res = await client.delete(f"/nutrition/{meal_id}", headers=auth_headers)
    assert res.status_code == 200
    listed = await client.get("/nutrition", headers=auth_headers)
    ids = [m["id"] for m in listed.json()["data"]]
    assert meal_id not in ids


@pytest.mark.asyncio
async def test_summary_daily(client, auth_headers):
    day = datetime(2026, 11, 13, 8, 0, tzinfo=timezone.utc)
    p1 = {**MEAL_PAYLOAD, "meal_name": "Breakfast", "meal_type": "breakfast", "calories": 400, "protein_g": 20, "carbs_g": 50, "fats_g": 10, "is_estimated": False, "timestamp": day.isoformat()}
    p2 = {**MEAL_PAYLOAD, "meal_name": "Lunch", "meal_type": "lunch", "calories": 600, "protein_g": 40, "carbs_g": 55, "fats_g": 15, "is_estimated": True, "timestamp": (day + timedelta(hours=5)).isoformat()}
    await client.post("/nutrition", json=p1, headers=auth_headers)
    await client.post("/nutrition", json=p2, headers=auth_headers)
    res = await client.get("/nutrition/summary", params={"date": "2026-11-13"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["date"] == "2026-11-13"
    assert body["total_calories"] == 1000.0
    assert body["total_protein_g"] == 60.0
    assert body["total_carbs_g"] == 105.0
    assert body["total_fats_g"] == 25.0
    assert body["meal_count"] == 2
    assert body["estimated_meal_count"] == 1


@pytest.mark.asyncio
async def test_summary_weekly(client, auth_headers):
    # API provides daily summary; validate summaries across a week of logged meals
    start = date(2026, 11, 9)
    totals = 0.0
    for i in range(7):
        d = start + timedelta(days=i)
        ts = datetime(d.year, d.month, d.day, 12, 0, tzinfo=timezone.utc).isoformat()
        payload = {**MEAL_PAYLOAD, "calories": 500.0 + i, "timestamp": ts, "meal_name": f"Meal {i}"}
        await client.post("/nutrition", json=payload, headers=auth_headers)
        totals += 500.0 + i
    weekly = 0.0
    for i in range(7):
        d = start + timedelta(days=i)
        res = await client.get("/nutrition/summary", params={"date": d.isoformat()}, headers=auth_headers)
        assert res.status_code == 200
        weekly += res.json()["total_calories"]
    assert weekly == totals
