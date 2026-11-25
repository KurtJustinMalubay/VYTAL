import asyncio
import json
import pytest
from sqlalchemy import select, func

from app.models.assessment import Assessment
from app.models.chat import ChatMessage
from app.models.workout import WorkoutPlan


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
async def test_loop_text_only_response(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Hello there")
    res = await client.post("/chat", json={"message": "Hi"}, headers=auth_headers)
    assert res.status_code == 200
    assert "text/event-stream" in res.headers.get("content-type", "")
    events = await _parse_sse(res.text)
    names = [e for e, _ in events]
    assert "done" in names
    # should contain token(s) with text
    token_data = "".join(d for e, d in events if e == "token")
    assert "Hello" in token_data


@pytest.mark.asyncio
async def test_loop_executes_single_tool_call(client, auth_headers, mock_ai):
    # tool call to create draft, then final text
    asmt = await client.post("/assessments", json={"age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner", "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3, "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None}, headers=auth_headers)
    assert asmt.status_code in (200, 201)
    tc = mock_ai.make_tool_call("create_workout_plan_draft", {"name": "AI Plan", "description": "d"}, "c1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Created your plan."),
    ]
    res = await client.post("/chat", json={"message": "make plan"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "done" for e, _ in events)
    # tool was executed -> plan exists
    plans_res = await client.get("/workout-plans", headers=auth_headers)
    assert any(p["name"] == "AI Plan" for p in plans_res.json())


@pytest.mark.asyncio
async def test_loop_executes_sequential_tool_calls(client, auth_headers, mock_ai):
    asmt = await client.post("/assessments", json={"age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner", "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3, "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None}, headers=auth_headers)
    assert asmt.status_code in (200, 201)
    tc1 = mock_ai.make_tool_call("create_workout_plan_draft", {"name": "Seq Plan", "description": ""}, "c1")
    # second turn create routine
    tc2 = mock_ai.make_tool_call("create_routine", {"name": "Day 1"}, "c2")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc1]),
        mock_ai.make_response(content=None, tool_calls=[tc2]),
        mock_ai.make_response(content="Done"),
    ]
    res = await client.post("/chat", json={"message": "build"}, headers=auth_headers)
    assert res.status_code == 200
    # at least 2 tool-calling iterations happened
    assert mock_ai.create.call_count >= 3
    plans = (await client.get("/workout-plans", headers=auth_headers)).json()
    assert any(p["name"] == "Seq Plan" for p in plans)
    routines = (await client.get("/routines", headers=auth_headers)).json()
    assert any(r["name"] == "Day 1" for r in routines)


@pytest.mark.asyncio
async def test_loop_stops_at_max_iterations(client, auth_headers, mock_ai):
    # always return a tool call to force loop; use harmless read tool
    def always_tool(*args, **kwargs):
        return mock_ai.make_response(content=None, tool_calls=[mock_ai.make_tool_call("get_workout_history", {"limit": 1}, "loop")])
    mock_ai.create.side_effect = always_tool
    res = await client.post("/chat", json={"message": "loop"}, headers=auth_headers)
    assert res.status_code == 200
    text = res.text
    assert "exceeded maximum iterations" in text.lower() or "maximum iterations" in text
    events = await _parse_sse(text)
    assert any(e == "done" for e, _ in events)


@pytest.mark.asyncio
async def test_loop_returns_tool_error_to_ai_not_crash(client, auth_headers, mock_ai):
    # unknown tool -> executor returns error result to AI; AI should respond gracefully
    tc = mock_ai.make_tool_call("totally_unknown_tool", {}, "bad")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Handled error"),
    ]
    res = await client.post("/chat", json={"message": "x"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Handled" in token_data or "error" in token_data.lower() or "Handled error" in res.text
    # second call received tool result with error
    assert mock_ai.create.call_count >= 2
    second_call = mock_ai.create.call_args_list[1]
    second_msgs = second_call.kwargs.get("messages")
    if second_msgs is None and second_call.args:
        second_msgs = second_call.args[0]
    second_msgs = second_msgs or []
    # find tool role message containing Unknown tool
    tool_msgs = [m for m in second_msgs if isinstance(m, dict) and m.get("role") == "tool"]
    contents = [m.get("content") for m in tool_msgs]
    assert any("Unknown tool" in (c or "") for c in contents), {
        "count": mock_ai.create.call_count,
        "kw_keys": list(second_call.kwargs.keys()),
        "roles": [m.get("role") for m in second_msgs if isinstance(m, dict)],
        "contents": contents,
    }


@pytest.mark.asyncio
async def test_loop_rejects_unknown_tool(client, auth_headers, mock_ai):
    # alias of above behavior emphasis
    tc = mock_ai.make_tool_call("delete_everything", {}, "x")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Nope"),
    ]
    res = await client.post("/chat", json={"message": "delete"}, headers=auth_headers)
    assert res.status_code == 200
    assert mock_ai.create.call_count >= 2
    second_msgs = mock_ai.create.call_args_list[1].kwargs.get("messages") or []
    tool_msgs = [m for m in second_msgs if isinstance(m, dict) and m.get("role") == "tool"]
    assert any("Unknown tool" in (m.get("content") or "") for m in tool_msgs)


@pytest.mark.asyncio
async def test_loop_rejects_cross_user_resource(client, auth_headers, mock_ai):
    # create plan as other user, try to access via tool as authed user
    reg = await client.post("/auth/register", json={"email": "o@o.com", "password": "password123", "name": "Other"})
    login = await client.post("/auth/login", json={"email": "o@o.com", "password": "password123"})
    other_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    plan = (await client.post("/workout-plans", json={"name": "Secret"}, headers=other_headers)).json()
    code = plan["code"]

    tc = mock_ai.make_tool_call("get_workout_plan", {"code": code}, "c1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Could not access"),
    ]
    res = await client.post("/chat", json={"message": "show it"}, headers=auth_headers)
    assert res.status_code == 200
    second_msgs = mock_ai.create.call_args_list[1].kwargs.get("messages") or []
    tool_msgs = [m for m in second_msgs if isinstance(m, dict) and m.get("role") == "tool"]
    assert any("not found" in (m.get("content") or "").lower() or "access denied" in (m.get("content") or "").lower() for m in tool_msgs)


@pytest.mark.asyncio
async def test_loop_enforces_max_tool_calls_per_iteration(client, auth_headers, mock_ai, monkeypatch):
    import app.config as cfg
    monkeypatch.setattr(cfg.settings, "max_tool_calls_per_iteration", 5)
    # return >5 tool calls in single response
    calls = [mock_ai.make_tool_call("get_workout_history", {"limit": 1}, f"c{i}") for i in range(7)]
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=calls),
        mock_ai.make_response(content="done"),
    ]
    res = await client.post("/chat", json={"message": "many"}, headers=auth_headers)
    assert res.status_code == 200
    second_msgs = mock_ai.create.call_args_list[1].kwargs.get("messages") or []
    tool_msgs = [m for m in second_msgs if isinstance(m, dict) and m.get("role") == "tool"]
    assert len(tool_msgs) == 7
    assert any("Tool call limit per iteration exceeded" in (m.get("content") or "") for m in tool_msgs)


@pytest.mark.asyncio
async def test_loop_timeout(client, auth_headers, mock_ai, monkeypatch):
    import app.config as cfg
    monkeypatch.setattr(cfg.settings, "agent_loop_timeout_seconds", 0.01)

    async def slow(*args, **kwargs):
        await asyncio.sleep(0.1)
        return mock_ai.make_response(content="late")

    mock_ai.create.side_effect = slow
    res = await client.post("/chat", json={"message": "slow"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token").lower()
    assert "took too long" in token_data


@pytest.mark.asyncio
async def test_draft_event_emitted_after_plan_creation(client, auth_headers, mock_ai):
    asmt = await client.post("/assessments", json={"age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner", "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3, "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None}, headers=auth_headers)
    assert asmt.status_code in (200, 201)
    tc = mock_ai.make_tool_call("create_workout_plan_draft", {"name": "Drafty", "description": ""}, "c1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Here you go"),
    ]
    res = await client.post("/chat", json={"message": "draft"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    draft_events = [(e, d) for e, d in events if e == "draft"]
    assert len(draft_events) >= 1
    payload = json.loads(draft_events[0][1])
    assert payload.get("type") == "workout_plan"
    assert "code" in payload and payload["code"]
    assert "data" in payload


@pytest.mark.asyncio
async def test_no_draft_event_on_text_response(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Just chatting")
    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert not any(e == "draft" for e, _ in events)
    assert any(e == "done" for e, _ in events)


@pytest.mark.asyncio
async def test_form_submission_validation_injected_into_agent_messages(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Thanks, I checked your submission.")
    res = await client.post(
        "/chat",
        json={
            "message": "Submitted assessment form",
            "form_submission": {
                "form_id": "f1",
                "context": "assessment",
                "template": "assessment_a1",
                "values": {
                    "age": 25,
                    "weight_kg": 70,
                    "height_cm": 175,
                    "fitness_level": "beginner",
                    "equipment": ["none"],
                    "workout_style": ["gym"],
                    "injuries": None,
                    "days_per_week": 3,
                    "safety_has_red_flags": "no",
                    "safety_acknowledged": True,
                    "safety_notes": None,
                },
            },
        },
        headers=auth_headers,
    )
    assert res.status_code == 200
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    sys_msgs = [m.get("content", "") for m in messages if isinstance(m, dict) and m.get("role") == "system"]
    joined = "\n".join(sys_msgs)
    assert "Form submission (UNTRUSTED DATA" in joined
    assert '"validation"' in joined
    assert '"ok": true' in joined.lower() or '"ok":true' in joined.lower()


@pytest.mark.asyncio
async def test_form_submission_invalid_validation_warns_agent(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Please fix the form.")
    res = await client.post(
        "/chat",
        json={
            "message": "Submitted assessment form",
            "form_submission": {
                "form_id": "f2",
                "context": "assessment",
                "template": "assessment_a1",
                "values": {
                    "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
                    "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3,
                    "safety_has_red_flags": "no", "safety_acknowledged": False,
                },
            },
        },
        headers=auth_headers,
    )
    assert res.status_code == 200
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    joined = "\n".join(m.get("content", "") for m in messages if isinstance(m, dict) and m.get("role") == "system")
    assert '"ok": false' in joined.lower() or '"ok":false' in joined.lower()
    assert "acknowledgement" in joined.lower()


# ---- Spec-v4 mocked agent-loop scenario tests (implemented-3 agenda #5) ----


@pytest.mark.asyncio
async def test_scenario_a1_form_submit_creates_assessment(client, auth_headers, mock_ai, db):
    values = {
        "age": 28,
        "weight_kg": 72.5,
        "height_cm": 178,
        "fitness_level": "beginner",
        "equipment": ["dumbbells", "pull_bar"],
        "workout_style": ["gym"],
        "injuries": None,
        "days_per_week": 3,
        "safety_has_red_flags": False,
        "safety_acknowledged": True,
        "safety_notes": None,
    }
    tc = mock_ai.make_tool_call("create_assessment", values, "a1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Assessment saved. You're set to move on to goals."),
    ]

    res = await client.post(
        "/chat",
        json={
            "message": "Submitted assessment_a1 form",
            "form_submission": {
                "form_id": "scenario-a1",
                "context": "assessment",
                "template": "assessment_a1",
                "values": values,
            },
        },
        headers=auth_headers,
    )

    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "done" for e, _ in events)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Assessment saved" in token_data

    me = (await client.get("/auth/me", headers=auth_headers)).json()
    uid = __import__("uuid").UUID(me["id"])
    assessments = (await db.execute(select(Assessment).where(Assessment.user_id == uid))).scalars().all()
    assert len(assessments) == 1
    a = assessments[0]
    assert a.age == 28
    assert a.weight_kg == 72.5
    assert a.fitness_level == "beginner"
    assert a.days_per_week == 3

    # Agent received the form submission context
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    blob = json.dumps(messages, default=str)
    assert "Form submission" in blob
    assert "assessment_a1" in blob


@pytest.mark.asyncio
async def test_scenario_red_flag_assessment_allows_cautious_draft(client, auth_headers, mock_ai, db):
    # Red flags in latest assessment do NOT hard-block drafting; agent should give caution/referral and may draft safely.
    asmt = await client.post(
        "/assessments",
        json={
            "age": 30, "weight_kg": 75, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3,
            "safety_has_red_flags": True, "safety_acknowledged": True, "safety_notes": "Chest pain history",
        },
        headers=auth_headers,
    )
    assert asmt.status_code == 200

    tc = mock_ai.make_tool_call("create_workout_plan_draft", {"name": "Cautious Starter", "description": "Conservative plan with medical referral caution"}, "rf1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="I created a conservative draft. Because your assessment noted red flags, please consult a qualified healthcare professional before starting. The draft avoids high-intensity work."),
    ]

    res = await client.post("/chat", json={"message": "Create a workout plan for me"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "draft" for e, _ in events)
    token_data = "".join(d for e, d in events if e == "token").lower()
    assert any(k in token_data for k in ["healthcare", "consult", "caut", "conservative", "red flag"])

    plans = (await db.execute(select(WorkoutPlan))).scalars().all()
    assert len(plans) == 1
    assert plans[0].status == "draft"


@pytest.mark.asyncio
async def test_scenario_c1_intake_before_plan_draft(client, auth_headers, mock_ai, db):
    asmt = await client.post(
        "/assessments",
        json={
            "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3,
            "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None,
        },
        headers=auth_headers,
    )
    assert asmt.status_code in (200, 201)

    tc = mock_ai.make_tool_call("create_workout_plan_draft", {"name": "C1 Guided Plan", "description": "Built after intake"}, "c1draft")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="I used your intake preferences and created a draft plan."),
    ]

    res = await client.post(
        "/chat",
        json={
            "message": "Submitted plan_intake_c1 form",
            "form_submission": {
                "form_id": "scenario-c1",
                "context": "plan_intake",
                "template": "plan_intake_c1",
                "values": {
                    "focus": "strength",
                    "session_length": "45-60",
                    "split_preference": "full_body",
                    "include_exercises": "",
                    "avoid_exercises": "",
                    "progression_style": "simple",
                    "milestone": "",
                },
            },
        },
        headers=auth_headers,
    )

    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "draft" for e, _ in events)
    assert any(e == "done" for e, _ in events)

    plans = (await client.get("/workout-plans", headers=auth_headers)).json()
    assert any(p["name"] == "C1 Guided Plan" for p in plans)

    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    blob = json.dumps(messages, default=str)
    assert "plan_intake_c1" in blob
    assert "Form submission" in blob


@pytest.mark.asyncio
async def test_scenario_reassessment_creates_new_assessment(client, auth_headers, mock_ai, db):
    first = await client.post(
        "/assessments",
        json={
            "age": 25, "weight_kg": 75, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3,
            "safety_has_red_flags": False, "safety_acknowledged": True, "safety_notes": None,
        },
        headers=auth_headers,
    )
    assert first.status_code in (200, 201)

    values = {
        "age": 26,
        "weight_kg": 73.0,
        "height_cm": 175,
        "fitness_level": "intermediate",
        "equipment": ["dumbbells"],
        "workout_style": ["gym"],
        "injuries": "none",
        "days_per_week": 4,
        "safety_has_red_flags": False,
        "safety_acknowledged": True,
        "safety_notes": None,
    }
    tc = mock_ai.make_tool_call("create_assessment", values, "reassess1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Reassessment saved as a new assessment record."),
    ]

    res = await client.post(
        "/chat",
        json={
            "message": "Submitted reassessment_d form",
            "form_submission": {
                "form_id": "scenario-reassess",
                "context": "reassessment",
                "template": "reassessment_d",
                "values": values,
            },
        },
        headers=auth_headers,
    )

    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "done" for e, _ in events)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Reassessment saved" in token_data

    me = (await client.get("/auth/me", headers=auth_headers)).json()
    uid = __import__("uuid").UUID(me["id"])
    assessments = (await db.execute(select(Assessment).where(Assessment.user_id == uid).order_by(Assessment.created_at, Assessment.id))).scalars().all()
    assert len(assessments) == 2
    ages = sorted([a.age for a in assessments])
    assert ages == [25, 26]
    newer = next(a for a in assessments if a.age == 26)
    assert newer.fitness_level == "intermediate"
    assert newer.days_per_week == 4


def _gemini_resp(text=None, function_calls=None, prompt_tokens=10, candidates_tokens=5, total_tokens=15):
    from types import SimpleNamespace
    parts = []
    for fc in (function_calls or []):
        parts.append(SimpleNamespace(function_call=SimpleNamespace(name=fc["name"], args=fc.get("args", {}), id=fc.get("id")), text=None))
    if text:
        parts.append(SimpleNamespace(text=text, function_call=None))
    content = SimpleNamespace(parts=parts)
    cand = SimpleNamespace(content=content, finish_reason="STOP")
    usage = SimpleNamespace(prompt_token_count=prompt_tokens, candidates_token_count=candidates_tokens, total_token_count=total_tokens)
    return SimpleNamespace(candidates=[cand], text=text, usage_metadata=usage)


@pytest.mark.asyncio
async def test_gemini_503_falls_back_to_next_model(client, auth_headers, mock_ai, monkeypatch):
    import app.agent.loop as loop
    import app.agent.client as agent_client

    calls = []

    class FakeModels:
        async def generate_content(self, model, contents, config):
            calls.append(model)
            if model == "gemini-primary":
                raise Exception("503 UNAVAILABLE. This model is currently experiencing high demand")
            return _gemini_resp(text="Fallback worked")

    fake_client = type("C", (), {"aio": type("A", (), {"models": FakeModels()})()})()
    monkeypatch.setattr(loop, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(loop, "gemini_client", fake_client)
    monkeypatch.setattr(agent_client, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])

    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Fallback worked" in token_data
    assert calls == ["gemini-primary", "gemini-fallback"]


@pytest.mark.asyncio
async def test_gemini_503_after_tool_call_does_not_replay_tool(client, auth_headers, mock_ai, monkeypatch, db):
    import app.agent.loop as loop
    import app.agent.client as agent_client
    from sqlalchemy import select, func
    from app.models.goal import Goal

    # Create assessment + first goal so plan draft tool can run if needed? create_goal doesn't require assessment.
    calls = []
    tool_exec_count = {"n": 0}

    async def counting_execute_tool(db_, user_id, tool_name, arguments):
        if tool_name == "create_goal":
            tool_exec_count["n"] += 1
        from app.agent.tools.executor import execute_tool as real_exec
        return await real_exec(db_, user_id, tool_name, arguments)

    class FakeModels:
        async def generate_content(self, model, contents, config):
            calls.append((model, len(contents)))
            # first call: returns tool call
            if len(calls) == 1:
                return _gemini_resp(function_calls=[{"name": "create_goal", "args": {"goal_type": "consistency", "target_value": 3, "target_workouts_per_week": 3}, "id": "fc1"}])
            # second call: primary fails with 503
            if model == "gemini-primary":
                raise Exception("503 UNAVAILABLE high demand")
            return _gemini_resp(text="Goal created after fallback")

    fake_client = type("C", (), {"aio": type("A", (), {"models": FakeModels()})()})()
    monkeypatch.setattr(loop, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(loop, "gemini_client", fake_client)
    monkeypatch.setattr(agent_client, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "execute_tool", counting_execute_tool)

    res = await client.post("/chat", json={"message": "set my goal"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Goal created after fallback" in token_data
    assert tool_exec_count["n"] == 1
    me = (await client.get("/auth/me", headers=auth_headers)).json()
    uid = __import__("uuid").UUID(me["id"])
    goal_count = (await db.execute(select(func.count()).select_from(Goal).where(Goal.user_id == uid))).scalar_one()
    assert goal_count == 1


@pytest.mark.asyncio
async def test_gemini_all_candidates_503_returns_friendly_message(client, auth_headers, mock_ai, monkeypatch):
    import app.agent.loop as loop
    import app.agent.client as agent_client

    class FakeModels:
        async def generate_content(self, model, contents, config):
            raise Exception("503 UNAVAILABLE. This model is currently experiencing high demand. Please try again later.")

    fake_client = type("C", (), {"aio": type("A", (), {"models": FakeModels()})()})()
    monkeypatch.setattr(loop, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(loop, "gemini_client", fake_client)
    monkeypatch.setattr(agent_client, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])

    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "experiencing high demand" in token_data.lower()
    assert "Agent loop failed" not in token_data


@pytest.mark.asyncio
async def test_gemini_non_retryable_error_returns_safe_message(client, auth_headers, mock_ai, monkeypatch):
    import app.agent.loop as loop
    import app.agent.client as agent_client

    class FakeModels:
        async def generate_content(self, model, contents, config):
            raise RuntimeError("bad request schema")

    fake_client = type("C", (), {"aio": type("A", (), {"models": FakeModels()})()})()
    monkeypatch.setattr(loop, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(loop, "gemini_client", fake_client)
    monkeypatch.setattr(agent_client, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])

    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Agent loop failed. Please try again." in token_data


@pytest.mark.asyncio
async def test_openai_usage_logging_emitted(client, auth_headers, mock_ai, caplog):
    from types import SimpleNamespace
    caplog.set_level("INFO")
    msg = SimpleNamespace(content="ok", tool_calls=None)
    choice = SimpleNamespace(message=msg, finish_reason="stop")
    usage = SimpleNamespace(prompt_tokens=12, completion_tokens=7, total_tokens=19)
    mock_ai.create.return_value = SimpleNamespace(choices=[choice], usage=usage)

    res = await client.post("/chat", json={"message": "hi"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    assert any("agent.llm.usage" in r.message for r in caplog.records)
    assert any("agent.run.usage" in r.message for r in caplog.records)


@pytest.mark.asyncio
async def test_form_first_hint_for_plan_creation_missing_goal(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="Please fill the goal form first.")
    res = await client.post("/chat", json={"message": "Create a workout plan for me"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    blob = "\n".join(m.get("content", "") for m in messages if isinstance(m, dict))
    assert "FORM FIRST" in blob
    assert "goal_minimal" in blob


def test_build_system_prompt_includes_full_periodization_reference():
    from app.agent.system_prompt import build_system_prompt
    prompt = build_system_prompt({"user": {"name": "Test"}})
    assert "VYTAL Periodization Reference" in prompt
    assert "Agent Implementation Checklist" in prompt
    assert "docs/periodization_reference.md as the canonical planning reference" not in prompt


@pytest.mark.asyncio
async def test_plan_creation_intent_injects_periodization_hint(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="I can help with that plan.")
    res = await client.post("/chat", json={"message": "Create a workout plan for me"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    blob = "\n".join(m.get("content", "") for m in messages if isinstance(m, dict))
    assert "Periodization adherence hint (internal)" in blob
    assert "MANDATORY PERIODIZATION CHECKLIST" in blob
    assert "Section 8" in blob
    assert "warm-up/prep and cool-down/downshift by default for every session" in blob
    assert "explicitly justify any intentional omission" in blob
    assert "session ordering" in blob.lower()
    assert "block focus/horizon" in blob
    assert "conservative progression rule" in blob
    assert "deload/unloading plan" in blob
    assert "no outcome guarantees" in blob


@pytest.mark.asyncio
async def test_plan_revision_intent_injects_periodization_hint(client, auth_headers, mock_ai):
    mock_ai.create.return_value = mock_ai.make_response(content="I can revise that plan.")
    res = await client.post("/chat", json={"message": "Please modify my workout plan to add more recovery"}, headers=auth_headers)
    assert res.status_code == 200
    _ = res.text
    first_call = mock_ai.create.call_args_list[0]
    messages = first_call.kwargs.get("messages") or (first_call.args[0] if first_call.args else [])
    blob = "\n".join(m.get("content", "") for m in messages if isinstance(m, dict))
    assert "Periodization adherence hint (internal)" in blob
    assert "Plan-creation/revision intent detected" in blob


@pytest.mark.asyncio
async def test_gemini_fallback_run_still_receives_periodization_hint(client, auth_headers, mock_ai, monkeypatch):
    import app.agent.loop as loop
    import app.agent.client as agent_client

    seen_messages = []

    class FakeModels:
        async def generate_content(self, model, contents, config):
            # capture contents from the request that actually succeeds/fails
            seen_messages.append((model, contents, config))
            if model == "gemini-primary":
                raise Exception("503 UNAVAILABLE. This model is currently experiencing high demand")
            return _gemini_resp(text="Fallback plan guidance")

    fake_client = type("C", (), {"aio": type("A", (), {"models": FakeModels()})()})()
    monkeypatch.setattr(loop, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(loop, "gemini_client", fake_client)
    monkeypatch.setattr(agent_client, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])
    monkeypatch.setattr(loop, "get_gemini_model_candidates", lambda: ["gemini-primary", "gemini-fallback"])

    res = await client.post("/chat", json={"message": "Create a workout plan for me"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    token_data = "".join(d for e, d in events if e == "token")
    assert "Fallback plan guidance" in token_data
    assert [m for m, _, _ in seen_messages] == ["gemini-primary", "gemini-fallback"]
    # System instruction/content should include periodization hint
    _, contents, config = seen_messages[-1]
    sys_instruction = getattr(config, "system_instruction", "") or ""
    all_text = sys_instruction + "\n" + "\n".join(
        p.text for c in contents for p in (getattr(c, "parts", None) or []) if getattr(p, "text", None)
    )
    assert "MANDATORY PERIODIZATION CHECKLIST" in all_text or "Periodization adherence hint" in all_text or "<periodization_guidance>" in all_text


@pytest.mark.asyncio
async def test_section8_lint_warning_injected_but_non_blocking(client, auth_headers, mock_ai):
    # Build a sparse active plan then clone it through agent so draft capture triggers lint.
    ex = (await client.post("/exercises", json={
        "name": "Push-up", "muscle_groups": ["chest"], "equipment_required": ["none"],
        "exercise_type": "reps", "notes": None
    }, headers=auth_headers)).json()
    routine = (await client.post("/routines", json={"name": "Sparse"}, headers=auth_headers)).json()
    await client.post(f"/routines/{routine['id']}/exercises", json={
        "exercise_id": ex["id"], "sets": 3, "target_reps": 10, "target_duration_seconds": None,
        "rest_time_seconds": 60, "order": 1
    }, headers=auth_headers)
    plan = (await client.post("/workout-plans", json={"name": "Sparse Plan", "description": "d"}, headers=auth_headers)).json()
    await client.post(f"/workout-plans/{plan['code']}/days", json={
        "day_number": 1, "label": "Day 1", "routine_id": routine["id"]
    }, headers=auth_headers)

    tc = mock_ai.make_tool_call("clone_workout_plan", {"source_code": plan["code"]}, "clone1")
    mock_ai.create.side_effect = [
        mock_ai.make_response(content=None, tool_calls=[tc]),
        mock_ai.make_response(content="Draft cloned. I kept it conservative."),
    ]
    res = await client.post("/chat", json={"message": "modify my plan"}, headers=auth_headers)
    assert res.status_code == 200
    events = await _parse_sse(res.text)
    assert any(e == "draft" for e, _ in events)
    assert any(e == "done" for e, _ in events)

    second_call = mock_ai.create.call_args_list[1]
    messages = second_call.kwargs.get("messages") or (second_call.args[0] if second_call.args else [])
    blob = "\n".join(m.get("content", "") for m in messages if isinstance(m, dict) and m.get("role") == "system")
    assert "Section 8 session-structure lint warnings" in blob
    assert "warning-only" in blob.lower()
