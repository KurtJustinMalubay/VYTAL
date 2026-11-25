import pytest
from datetime import datetime, timedelta, timezone


@pytest.mark.asyncio
async def test_log_weight(client, auth_headers):
    res = await client.post(
        "/measurements",
        json={"metric": "weight", "value": 70.5, "unit": "kg", "logged_at": None},
        headers=auth_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["metric"] == "weight"
    assert body["value"] == 70.5
    assert body["unit"] == "kg"
    assert "id" in body and "logged_at" in body


@pytest.mark.asyncio
async def test_log_multiple_metrics_independently(client, auth_headers):
    for metric, value, unit in [("weight", 70.0, "kg"), ("waist", 80.0, "cm"), ("chest", 95.0, "cm")]:
        r = await client.post("/measurements", json={"metric": metric, "value": value, "unit": unit}, headers=auth_headers)
        assert r.status_code == 200
    res = await client.get("/measurements", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["pagination"]["total"] == 3
    metrics = {m["metric"] for m in body["data"]}
    assert metrics == {"weight", "waist", "chest"}


@pytest.mark.asyncio
async def test_get_by_metric(client, auth_headers):
    await client.post("/measurements", json={"metric": "weight", "value": 70.0, "unit": "kg"}, headers=auth_headers)
    await client.post("/measurements", json={"metric": "waist", "value": 80.0, "unit": "cm"}, headers=auth_headers)
    res = await client.get("/measurements", params={"metric": "weight"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["pagination"]["total"] == 1
    assert all(m["metric"] == "weight" for m in body["data"])


@pytest.mark.asyncio
async def test_get_by_date_range(client, auth_headers):
    t1 = datetime(2026, 11, 10, 10, 0, tzinfo=timezone.utc)
    t2 = datetime(2026, 11, 12, 10, 0, tzinfo=timezone.utc)
    t3 = datetime(2026, 11, 14, 10, 0, tzinfo=timezone.utc)
    await client.post("/measurements", json={"metric": "weight", "value": 71.0, "unit": "kg", "logged_at": t1.isoformat()}, headers=auth_headers)
    await client.post("/measurements", json={"metric": "weight", "value": 70.0, "unit": "kg", "logged_at": t2.isoformat()}, headers=auth_headers)
    await client.post("/measurements", json={"metric": "weight", "value": 69.0, "unit": "kg", "logged_at": t3.isoformat()}, headers=auth_headers)
    res = await client.get("/measurements", params={"start_date": "2026-11-11", "end_date": "2026-11-13"}, headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["pagination"]["total"] == 1
    assert body["data"][0]["value"] == 70.0


@pytest.mark.asyncio
async def test_delete_measurement(client, auth_headers):
    created = (await client.post("/measurements", json={"metric": "weight", "value": 70.0, "unit": "kg"}, headers=auth_headers)).json()
    mid = created["id"]
    res = await client.delete(f"/measurements/{mid}", headers=auth_headers)
    assert res.status_code == 200
    listed = await client.get("/measurements", headers=auth_headers)
    assert mid not in [m["id"] for m in listed.json()["data"]]
