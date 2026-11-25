import json
import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import select, func

from app.models.chat import ChatMessage, ChatSummary


async def _parse_sse(text: str):
    events = []
    current_event = None
    current_data = []
    for line in text.splitlines():
        if line.startswith("event: "):
            if current_event is not None:
                events.append((current_event, "\n".join(current_data)))
            current_event = line[len("event: "):]
            current_data = []
        elif line.startswith("data: "):
            current_data.append(line[len("data: "):])
        elif line == "":
            if current_event is not None:
                events.append((current_event, "\n".join(current_data)))
                current_event = None
                current_data = []
    if current_event is not None:
        events.append((current_event, "\n".join(current_data)))
    return events


@pytest.mark.asyncio
async def test_chat_requires_auth(client):
    res = await client.post("/chat", json={"message": "hi"})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_chat_returns_sse_stream(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="hello")
    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    assert "text/event-stream" in res.headers.get("content-type", "")
    events = await _parse_sse(res.text)
    assert any(e == "token" for e, _ in events) or any(e == "done" for e, _ in events)
    assert any(e == "done" for e, _ in events)


@pytest.mark.asyncio
async def test_chat_history_stored(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="reply")
    res = await client.post("/chat", json={"message": "store me"}, headers=auth_headers)
    assert res.status_code == 200
    # consume stream
    _ = res.text
    hist = await client.get("/chat/history", headers=auth_headers)
    assert hist.status_code == 200
    data = hist.json()
    assert "data" in data and "pagination" in data
    contents = [m["content"] for m in data["data"]]
    assert "store me" in contents
    assert "reply" in contents


@pytest.mark.asyncio
async def test_chat_history_pagination(client, auth_headers, mock_ai):
    # create multiple messages
    mock_ai.create.return_value = mock_ai.make_response(content="r")
    for i in range(3):
        r = await client.post("/chat", json={"message": f"m{i}"}, headers=auth_headers)
        assert r.status_code == 200
        _ = r.text
    hist = await client.get("/chat/history?page=1&page_size=2", headers=auth_headers)
    assert hist.status_code == 200
    body = hist.json()
    assert body["pagination"]["page"] == 1
    assert body["pagination"]["page_size"] == 2
    assert len(body["data"]) <= 2
    # newest first
    if len(body["data"]) >= 2:
        assert body["data"][0]["created_at"] >= body["data"][1]["created_at"]


@pytest.mark.asyncio
async def test_chat_history_clear(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="r")
    res = await client.post("/chat", json={"message": "to clear"}, headers=auth_headers)
    _ = res.text
    del_res = await client.delete("/chat/history", headers=auth_headers)
    assert del_res.status_code == 200
    hist = await client.get("/chat/history", headers=auth_headers)
    assert hist.status_code == 200
    assert hist.json()["data"] == [] or hist.json()["pagination"]["total"] == 0


@pytest.mark.asyncio
async def test_mention_valid_code_resolves(client, auth_headers, mock_ai):
    plan = (await client.post("/workout-plans", json={"name": "Fire Plan"}, headers=auth_headers)).json()
    code = plan["code"]
    mock_ai.create.return_value = mock_ai.make_response(content="ok")
    res = await client.post("/chat", json={"message": f"look at @{code}"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    # verify mention context was sent to AI
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or []
    mention_msgs = [m for m in messages if isinstance(m, dict) and "Referenced entities" in (m.get("content") or "")]
    assert mention_msgs, "Expected mention context system message"
    assert code in mention_msgs[0]["content"]


@pytest.mark.asyncio
async def test_mention_invalid_code_returns_400(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="ok")
    res = await client.post("/chat", json={"message": "look at @nope_nope"}, headers=auth_headers)
    assert res.status_code == 400
    body = res.json()
    assert body.get("error", {}).get("code") == "INVALID_MENTION"


@pytest.mark.asyncio
async def test_mention_other_user_code_returns_400(client, auth_headers, mock_ai):
    # create plan as other user
    await client.post("/auth/register", json={"email": "o2@o.com", "password": "password123", "name": "Other"})
    login = await client.post("/auth/login", json={"email": "o2@o.com", "password": "password123"})
    other_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    plan = (await client.post("/workout-plans", json={"name": "Secret"}, headers=other_headers)).json()
    code = plan["code"]

    mock_ai.create.return_value = mock_ai.make_response(content="ok")
    res = await client.post("/chat", json={"message": f"see @{code}"}, headers=auth_headers)
    assert res.status_code == 400
    assert res.json().get("error", {}).get("code") == "INVALID_MENTION"


@pytest.mark.asyncio
async def test_compaction_triggered_after_threshold(client, auth_headers, mock_ai, db):
    # seed >10 non-compacted messages for current user
    # get user id from /auth/me
    me = (await client.get("/auth/me", headers=auth_headers)).json()
    import uuid as _uuid
    uid = _uuid.UUID(me["id"])
    for i in range(12):
        db.add(ChatMessage(user_id=uid, role="user" if i % 2 == 0 else "assistant", content=f"msg {i}", is_compacted=False))
    await db.commit()

    # AI call for chat reply and for compaction summary
    def side_effect(*args, **kwargs):
        messages = kwargs.get("messages") or (args[0] if args else [])
        # compaction prompt contains "Summarize the following fitness coaching conversation"
        text = json.dumps(messages, default=str)
        if "Summarize the following fitness coaching conversation" in text:
            return mock_ai.make_response(content="summary text")
        return mock_ai.make_response(content="reply")
    mock_ai.create.side_effect = side_effect

    res = await client.post("/chat", json={"message": "trigger"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text

    # check summary created and older messages compacted
    summaries = (await db.execute(select(ChatSummary).where(ChatSummary.user_id == uid))).scalars().all()
    assert len(summaries) >= 1
    non_compacted = (await db.execute(select(func.count()).select_from(ChatMessage).where(ChatMessage.user_id == uid, ChatMessage.is_compacted == False))).scalar_one()
    # should leave recent window uncompacted (spec excludes last 5 from summarization batch; plus new messages may exist)
    assert non_compacted <= 10


@pytest.mark.asyncio
async def test_compacted_messages_not_re_summarized(client, auth_headers, mock_ai, db):
    me = (await client.get("/auth/me", headers=auth_headers)).json()
    import uuid as _uuid
    uid = _uuid.UUID(me["id"])
    # create 12 compacted + 2 recent uncompacted
    for i in range(12):
        db.add(ChatMessage(user_id=uid, role="user" if i % 2 == 0 else "assistant", content=f"old {i}", is_compacted=True))
    for i in range(2):
        db.add(ChatMessage(user_id=uid, role="user", content=f"recent {i}", is_compacted=False))
    await db.commit()

    summary_calls = {"n": 0}
    def side_effect(*args, **kwargs):
        messages = kwargs.get("messages") or []
        text = json.dumps(messages, default=str)
        if "Summarize the following fitness coaching conversation" in text:
            summary_calls["n"] += 1
            return mock_ai.make_response(content="new summary")
        return mock_ai.make_response(content="reply")
    mock_ai.create.side_effect = side_effect

    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    # should not need to summarize since non-compacted <= 10
    assert summary_calls["n"] == 0

@pytest.mark.asyncio
async def test_chat_form_event_emitted(client, auth_headers, mock_ai):
    # AI calls present_questionnaire_form tool, then responds
    tc = mock_ai.make_tool_call("present_questionnaire_form", {"template": "assessment_a1"}, "fc1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Please fill out this assessment form."),
    ]
    res = await client.post("/chat", json={"message": "start assessment"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    form_events = [(e, d) for e, d in events if e == "form"]
    assert len(form_events) >= 1
    payload = json.loads(form_events[0][1])
    assert payload.get("type") == "questionnaire_form"
    assert payload.get("template") == "assessment_a1"
    assert payload.get("form_id")


@pytest.mark.asyncio
async def test_chat_form_submission_accepted(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Thanks, assessment received.")
    res = await client.post(
        "/chat",
        json={
            "message": "Submitted assessment_a1 form",
            "form_submission": {
                "form_id": "form-123",
                "context": "assessment",
                "template": "assessment_a1",
                "values": {"age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner", "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3},
            },
        },
        headers=auth_headers,
    )
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "done" for e, _ in events)
    # verify AI received form submission context
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or []
    blob = json.dumps(messages, default=str)
    assert "Form submission" in blob
    assert "assessment_a1" in blob
    hist = await client.get("/chat/history", headers=auth_headers)
    assert hist.status_code == 200
    user_msgs = [m for m in hist.json()["data"] if m["role"] == "user"]
    assert any(m.get("form_submission") and m["form_submission"].get("template") == "assessment_a1" for m in user_msgs)


@pytest.mark.asyncio
async def test_chat_history_includes_form(client, auth_headers, mock_ai):
    tc = mock_ai.make_tool_call("present_questionnaire_form", {"template": "goal_minimal"}, "fc2")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Please set your first goal."),
    ]
    res = await client.post("/chat", json={"message": "set goal"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    hist = await client.get("/chat/history", headers=auth_headers)
    assert hist.status_code == 200
    msgs = hist.json()["data"]
    assistant_msgs = [m for m in msgs if m["role"] == "assistant"]
    assert any(m.get("form") and m["form"].get("template") == "goal_minimal" for m in assistant_msgs)

@pytest.mark.asyncio
async def test_chat_request_form_submission_schema():
    from app.schemas.chat import ChatRequest, FormPayload

    req = ChatRequest(
        message="Submitted form",
        form_submission={
            "form_id": "f1",
            "context": "assessment",
            "template": "assessment_a1",
            "values": {"age": 25},
        },
    )
    assert req.form_submission is not None
    assert req.form_submission.template == "assessment_a1"
    assert req.form_submission.values["age"] == 25

    form = FormPayload(form_id="f1", context="assessment", template="assessment_a1", title="Assessment", fields=[])
    assert form.type == "questionnaire_form"
    assert form.schema_version == "v1"


@pytest.mark.asyncio
async def test_safety_a2_form_submission_rejected(client, auth_headers, mock_ai):
    res = await client.post(
        "/chat",
        json={
            "message": "Submitted safety_a2 form",
            "form_submission": {
                "form_id": "a2-1",
                "context": "assessment",
                "template": "safety_a2",
                "values": {"has_red_flags": "no", "acknowledgement": ["acknowledged"]},
            },
        },
        headers=auth_headers,
    )
    assert res.status_code == 400
    body = res.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert "safety_a2" in body["error"]["message"].lower() or "assessment" in body["error"]["message"].lower()


@pytest.mark.asyncio
async def test_no_repeated_safety_gate_when_assessment_acknowledged(client, auth_headers, mock_ai):
    payload = {
        "age": 25, "weight_kg": 70.0, "height_cm": 175.0, "fitness_level": "beginner",
        "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3,
        "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None,
    }
    a = await client.post("/assessments", json=payload, headers=auth_headers)
    assert a.status_code == 200

    mock_ai.create.return_value = mock_ai.make_response(content="Let's build your plan. What is your focus?")
    res = await client.post("/chat", json={"message": "Create a workout plan for me"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    # No safety_a2 form should be presented
    form_events = [json.loads(d) for e, d in events if e == "form"]
    assert not any((f.get("template") == "safety_a2") for f in form_events)


@pytest.mark.asyncio
async def test_chat_history_clear_removes_messages_and_summaries(client, auth_headers, mock_ai, db):
    me = (await client.get("/auth/me", headers=auth_headers)).json()
    import uuid as _uuid
    uid = _uuid.UUID(me["id"])
    # seed messages and summary (AI context history)
    m1 = ChatMessage(user_id=uid, role="user", content="old", is_compacted=True)
    m2 = ChatMessage(user_id=uid, role="assistant", content="old reply", is_compacted=True)
    db.add(m1)
    db.add(m2)
    await db.flush()
    db.add(ChatSummary(user_id=uid, summary_text="old summary", covers_up_to_message_id=m2.id))
    await db.commit()

    res = await client.delete("/chat/history", headers=auth_headers)
    assert res.status_code == 200
    hist = await client.get("/chat/history", headers=auth_headers)
    assert hist.status_code == 200
    assert hist.json()["pagination"]["total"] == 0

    msg_count = (await db.execute(select(func.count()).select_from(ChatMessage).where(ChatMessage.user_id == uid))).scalar_one()
    sum_count = (await db.execute(select(func.count()).select_from(ChatSummary).where(ChatSummary.user_id == uid))).scalar_one()
    assert msg_count == 0
    assert sum_count == 0

    # idempotent
    res2 = await client.delete("/chat/history", headers=auth_headers)
    assert res2.status_code == 200
