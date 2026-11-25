import uuid

import pytest
from sqlalchemy import select, func

from app.agent.tools import write_tools, read_tools
from app.agent.tools.executor import execute_tool
from app.models.chat import AgentToolLog
from app.models.exercise import Exercise
from app.models.goal import Goal
from app.models.nutrition import MealLog
from app.models.workout import (
    WorkoutPlan,
    WorkoutPlanDay,
    WorkoutRoutine,
    WorkoutRoutineExercise,
)


async def _create_exercise(db, name="Push Up", exercise_type="reps", user_id=None, is_verified=False):
    ex = Exercise(
        id=uuid.uuid4(),
        user_id=user_id,
        name=name,
        is_verified=is_verified,
        muscle_groups=["chest"],
        equipment_required=["none"],
        exercise_type=exercise_type,
        notes=None,
    )
    db.add(ex)
    await db.commit()
    await db.refresh(ex)
    return ex


async def _create_plan_with_day(db, user, status="draft"):
    # routine + exercise + plan + day
    ex = await _create_exercise(db, name="Push Up", user_id=user.id)
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="Push Day")
    db.add(routine)
    await db.flush()
    re = WorkoutRoutineExercise(
        id=uuid.uuid4(),
        routine_id=routine.id,
        exercise_id=ex.id,
        order=0,
        sets=3,
        target_reps=10,
        target_duration_seconds=None,
        rest_time_seconds=90,
    )
    db.add(re)
    plan = WorkoutPlan(
        id=uuid.uuid4(),
        user_id=user.id,
        name="Plan A",
        description="desc",
        code=f"code_{uuid.uuid4().hex[:6]}",
        status=status,
    )
    db.add(plan)
    await db.flush()
    day = WorkoutPlanDay(
        id=uuid.uuid4(),
        plan_id=plan.id,
        day_number=1,
        label="Day 1",
        routine_id=routine.id,
    )
    db.add(day)
    await db.commit()
    return plan, routine, ex, re


@pytest.mark.asyncio
async def test_tool_create_workout_plan_draft(db, user):
    await write_tools.create_assessment(db, user.id, 25, 70.0, 175.0, "beginner", ["none"], ["gym"], None, 3, False, True, None)
    res = await write_tools.create_workout_plan_draft(db, user.id, "My Plan", "desc")
    assert "code" in res and res["code"]
    plan = (await db.execute(select(WorkoutPlan).where(WorkoutPlan.code == res["code"]))).scalar_one()
    assert plan.user_id == user.id
    assert plan.name == "My Plan"
    assert plan.status == "draft"


@pytest.mark.asyncio
async def test_tool_create_workout_plan_draft_requires_assessment(db, user):
    res = await write_tools.create_workout_plan_draft(db, user.id, "No Assessment Plan", "desc")
    assert "error" in res
    assert "Assessment required" in res["error"]


@pytest.mark.asyncio
async def test_tool_clone_workout_plan_deep_copy(db, user):
    plan, routine, ex, re = await _create_plan_with_day(db, user, status="draft")
    res = await write_tools.clone_workout_plan(db, user.id, plan.code)
    assert "new_code" in res
    new_code = res["new_code"]
    assert new_code != plan.code

    new_plan = (await db.execute(select(WorkoutPlan).where(WorkoutPlan.code == new_code))).scalar_one()
    assert new_plan.status == "draft"
    assert new_plan.id != plan.id

    new_days = (await db.execute(select(WorkoutPlanDay).where(WorkoutPlanDay.plan_id == new_plan.id))).scalars().all()
    old_days = (await db.execute(select(WorkoutPlanDay).where(WorkoutPlanDay.plan_id == plan.id))).scalars().all()
    assert len(new_days) == 1 and len(old_days) == 1
    assert new_days[0].id != old_days[0].id
    assert new_days[0].routine_id != old_days[0].routine_id

    new_re = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == new_days[0].routine_id))).scalars().all()
    old_re = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == old_days[0].routine_id))).scalars().all()
    assert len(new_re) == 1 and len(old_re) == 1
    assert new_re[0].id != old_re[0].id
    assert new_re[0].exercise_id == old_re[0].exercise_id == ex.id

    # mutate clone, original untouched
    new_re[0].sets = 99
    await db.commit()
    refreshed_old = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.id == old_re[0].id))).scalar_one()
    assert refreshed_old.sets == 3


@pytest.mark.asyncio
async def test_tool_create_routine(db, user):
    res = await write_tools.create_routine(db, user.id, "Leg Day")
    assert "routine_id" in res
    rid = uuid.UUID(res["routine_id"])
    r = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == rid))).scalar_one()
    assert r.user_id == user.id
    assert r.name == "Leg Day"


@pytest.mark.asyncio
async def test_tool_add_exercise_to_routine(db, user):
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add(routine)
    ex = await _create_exercise(db, name="Squat")
    await db.commit()
    res = await write_tools.add_exercise_to_routine(db, user.id, str(routine.id), str(ex.id), 4, 8, None, 120, 0)
    assert res.get("ok") is True or "error" not in res
    items = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == routine.id))).scalars().all()
    assert len(items) == 1
    assert items[0].exercise_id == ex.id
    assert items[0].sets == 4
    assert items[0].target_reps == 8
    assert items[0].rest_time_seconds == 120


@pytest.mark.asyncio
async def test_tool_update_exercise_in_routine(db, user):
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add(routine)
    ex = await _create_exercise(db)
    await db.flush()
    db.add(WorkoutRoutineExercise(routine_id=routine.id, exercise_id=ex.id, order=0, sets=3, target_reps=10, rest_time_seconds=60))
    await db.commit()
    res = await write_tools.update_exercise_in_routine(db, user.id, str(routine.id), str(ex.id), 5, 12, None, 75)
    assert res.get("ok") is True or "error" not in res
    re = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == routine.id, WorkoutRoutineExercise.exercise_id == ex.id))).scalar_one()
    assert re.sets == 5 and re.target_reps == 12 and re.rest_time_seconds == 75


@pytest.mark.asyncio
async def test_tool_remove_exercise_from_routine(db, user):
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add(routine)
    ex = await _create_exercise(db)
    await db.flush()
    db.add(WorkoutRoutineExercise(routine_id=routine.id, exercise_id=ex.id, order=0, sets=3, target_reps=10, rest_time_seconds=60))
    await db.commit()
    res = await write_tools.remove_exercise_from_routine(db, user.id, str(routine.id), str(ex.id))
    assert res.get("ok") is True or "error" not in res
    count = (await db.execute(select(func.count()).select_from(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == routine.id))).scalar_one()
    assert count == 0


@pytest.mark.asyncio
async def test_tool_reorder_exercises_in_routine(db, user):
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add(routine)
    ex1 = await _create_exercise(db, name="A")
    ex2 = await _create_exercise(db, name="B")
    ex3 = await _create_exercise(db, name="C")
    await db.flush()
    db.add_all([
        WorkoutRoutineExercise(routine_id=routine.id, exercise_id=ex1.id, order=0, sets=3, rest_time_seconds=60),
        WorkoutRoutineExercise(routine_id=routine.id, exercise_id=ex2.id, order=1, sets=3, rest_time_seconds=60),
        WorkoutRoutineExercise(routine_id=routine.id, exercise_id=ex3.id, order=2, sets=3, rest_time_seconds=60),
    ])
    await db.commit()
    new_order = [str(ex3.id), str(ex1.id), str(ex2.id)]
    res = await write_tools.reorder_exercises_in_routine(db, user.id, str(routine.id), new_order)
    assert res.get("ok") is True or "error" not in res
    rows = (await db.execute(select(WorkoutRoutineExercise).where(WorkoutRoutineExercise.routine_id == routine.id))).scalars().all()
    by_id = {r.exercise_id: r.order for r in rows}
    assert by_id[ex3.id] == 0 and by_id[ex1.id] == 1 and by_id[ex2.id] == 2


@pytest.mark.asyncio
async def test_tool_assign_routine_to_plan_day(db, user):
    plan = WorkoutPlan(id=uuid.uuid4(), user_id=user.id, name="P", description=None, code="plan_aa", status="draft")
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add_all([plan, routine])
    await db.commit()
    res = await write_tools.assign_routine_to_plan_day(db, user.id, plan.code, 1, "Day 1", str(routine.id))
    assert res.get("ok") is True or "error" not in res
    day = (await db.execute(select(WorkoutPlanDay).where(WorkoutPlanDay.plan_id == plan.id, WorkoutPlanDay.day_number == 1))).scalar_one()
    assert day.label == "Day 1" and day.routine_id == routine.id


@pytest.mark.asyncio
async def test_tool_remove_plan_day(db, user):
    plan = WorkoutPlan(id=uuid.uuid4(), user_id=user.id, name="P", description=None, code="plan_bb", status="draft")
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add_all([plan, routine])
    await db.flush()
    db.add(WorkoutPlanDay(plan_id=plan.id, day_number=1, label="D1", routine_id=routine.id))
    await db.commit()
    res = await write_tools.remove_plan_day(db, user.id, plan.code, 1)
    assert res.get("ok") is True or "error" not in res
    count = (await db.execute(select(func.count()).select_from(WorkoutPlanDay).where(WorkoutPlanDay.plan_id == plan.id))).scalar_one()
    assert count == 0


@pytest.mark.asyncio
async def test_tool_log_meal(db, user):
    res = await write_tools.log_meal(db, user.id, "Chicken", "lunch", 500, 40, 30, 20, True, "note")
    assert "id" in res
    meal = (await db.execute(select(MealLog).where(MealLog.id == uuid.UUID(res["id"])))).scalar_one()
    assert meal.user_id == user.id
    assert meal.meal_name == "Chicken"
    assert meal.is_estimated is True


@pytest.mark.asyncio
async def test_tool_create_goal(db, user):
    res = await write_tools.create_goal(db, user.id, "weight", 70.0, "2027-01-01", None, None, None, None, None, "cut")
    assert "id" in res
    goal = (await db.execute(select(Goal).where(Goal.id == uuid.UUID(res["id"])))).scalar_one()
    assert goal.user_id == user.id and goal.goal_type == "weight" and goal.target_value == 70.0


@pytest.mark.asyncio
async def test_tool_update_goal(db, user):
    goal = Goal(id=uuid.uuid4(), user_id=user.id, goal_type="weight", status="active", target_value=70.0)
    db.add(goal)
    await db.commit()
    res = await write_tools.update_goal(db, user.id, str(goal.id), status="achieved", target_value=68.0, notes="done")
    assert res.get("ok") is True or "error" not in res
    refreshed = (await db.execute(select(Goal).where(Goal.id == goal.id))).scalar_one()
    assert refreshed.status == "achieved" and refreshed.target_value == 68.0 and refreshed.notes == "done"


@pytest.mark.asyncio
async def test_tool_create_exercise(db, user):
    res = await write_tools.create_exercise(db, user.id, "My Move", ["chest"], ["dumbbells"], "reps", "n")
    assert "id" in res
    ex = (await db.execute(select(Exercise).where(Exercise.id == uuid.UUID(res["id"])))).scalar_one()
    assert ex.name == "My Move" and ex.is_verified is False
    assert ex.user_id == user.id


@pytest.mark.asyncio
async def test_tool_cannot_access_other_users_data(db, user, other_user):
    plan, routine, ex, re = await _create_plan_with_day(db, other_user, status="draft")
    # read plan
    res = await read_tools.get_workout_plan(db, user.id, plan.code)
    assert isinstance(res, dict) and res.get("error")
    # write on other's plan/routine
    res2 = await write_tools.assign_routine_to_plan_day(db, user.id, plan.code, 2, "X", str(routine.id))
    assert isinstance(res2, dict) and res2.get("error")
    # clone other's plan
    res3 = await write_tools.clone_workout_plan(db, user.id, plan.code)
    assert isinstance(res3, dict) and res3.get("error")
    # goal
    goal = Goal(id=uuid.uuid4(), user_id=other_user.id, goal_type="weight", status="active", target_value=70.0)
    db.add(goal)
    await db.commit()
    res4 = await read_tools.get_goal_progress(db, user.id, str(goal.id))
    assert isinstance(res4, dict) and res4.get("error")
    res5 = await write_tools.update_goal(db, user.id, str(goal.id), status="achieved")
    assert isinstance(res5, dict) and res5.get("error")


@pytest.mark.asyncio
async def test_tool_cannot_modify_active_plan(db, user):
    plan = WorkoutPlan(id=uuid.uuid4(), user_id=user.id, name="P", description=None, code="active_aa", status="active")
    routine = WorkoutRoutine(id=uuid.uuid4(), user_id=user.id, name="R")
    db.add_all([plan, routine])
    await db.commit()
    res = await write_tools.assign_routine_to_plan_day(db, user.id, plan.code, 1, "Day 1", str(routine.id))
    assert isinstance(res, dict) and res.get("error") == "Cannot modify an active plan directly. Clone it first."
    # removing a day from active (if existed) should also be blocked; create draft scenario for remove not directly set up but check error on missing day vs status - ensure status checked
    res2 = await write_tools.remove_plan_day(db, user.id, plan.code, 1)
    assert isinstance(res2, dict) and res2.get("error") == "Cannot modify an active plan directly. Clone it first."
    # clone of active should be allowed
    res3 = await write_tools.clone_workout_plan(db, user.id, plan.code)
    assert "new_code" in res3 and "error" not in res3
    new_plan = (await db.execute(select(WorkoutPlan).where(WorkoutPlan.code == res3["new_code"]))).scalar_one()
    assert new_plan.status == "draft"


@pytest.mark.asyncio
async def test_tool_cannot_modify_routine_attached_to_active_plan(db, user):
    plan, routine, ex, re = await _create_plan_with_day(db, user, status="active")
    ex2 = await _create_exercise(db, name="Lunge", user_id=user.id)
    msg = "Cannot modify an active plan directly. Clone it first."

    res_add = await write_tools.add_exercise_to_routine(db, user.id, str(routine.id), str(ex2.id), 3, 10, None, 60, 1)
    assert isinstance(res_add, dict) and res_add.get("error") == msg

    res_upd = await write_tools.update_exercise_in_routine(db, user.id, str(routine.id), str(ex.id), sets=5)
    assert isinstance(res_upd, dict) and res_upd.get("error") == msg

    res_reorder = await write_tools.reorder_exercises_in_routine(db, user.id, str(routine.id), [str(ex.id)])
    assert isinstance(res_reorder, dict) and res_reorder.get("error") == msg

    res_rm = await write_tools.remove_exercise_from_routine(db, user.id, str(routine.id), str(ex.id))
    assert isinstance(res_rm, dict) and res_rm.get("error") == msg


@pytest.mark.asyncio
async def test_tool_executor_logs_and_unknown_tool(db, user):
    # unknown tool
    res = await execute_tool(db, user.id, "no_such_tool", {})
    assert res.get("error") == "Unknown tool"
    log = (await db.execute(select(AgentToolLog).where(AgentToolLog.user_id == user.id, AgentToolLog.tool_name == "no_such_tool"))).scalar_one()
    assert log.success is False
    # successful write logged
    res2 = await execute_tool(db, user.id, "create_routine", {"name": "Logged"})
    assert "routine_id" in res2
    log2 = (await db.execute(select(AgentToolLog).where(AgentToolLog.user_id == user.id, AgentToolLog.tool_name == "create_routine").order_by(AgentToolLog.called_at.desc()))).scalars().first()
    assert log2 is not None and log2.success is True

@pytest.mark.asyncio
async def test_tool_create_assessment(db, user):
    from app.agent.tools import write_tools

    res = await write_tools.create_assessment(
        db, user.id, 25, 70.5, 175.0, "beginner", ["dumbbells"], ["gym"], None, 3, False, True, "no issues"
    )
    assert "id" in res
    assert res["fitness_level"] == "beginner"
    assert res["days_per_week"] == 3
    assert res["safety_has_red_flags"] is False
    assert res["safety_acknowledged"] is True
    from app.models.assessment import Assessment

    a = (await db.execute(select(Assessment).where(Assessment.user_id == user.id))).scalar_one()
    assert a.age == 25
    assert a.weight_kg == 70.5
    assert a.equipment == ["dumbbells"]
    assert a.safety_has_red_flags is False
    assert a.safety_acknowledged is True
    assert a.safety_notes == "no issues"


@pytest.mark.asyncio
async def test_tool_create_assessment_invalid_enum(db, user):
    from app.agent.tools import write_tools

    res = await write_tools.create_assessment(
        db, user.id, 25, 70.5, 175.0, "nope", ["dumbbells"], ["gym"], None, 3, False, True, None
    )
    assert "error" in res


@pytest.mark.asyncio
async def test_tool_create_assessment_requires_ack(db, user):
    from app.agent.tools import write_tools

    res = await write_tools.create_assessment(
        db, user.id, 25, 70.5, 175.0, "beginner", ["dumbbells"], ["gym"], None, 3, False, False, None
    )
    assert "error" in res
    assert "acknowledgement" in str(res["error"]).lower()


@pytest.mark.asyncio
async def test_tool_present_questionnaire_form(db, user):
    from app.agent.tools import write_tools

    res = await write_tools.present_questionnaire_form(template="assessment_a1")
    assert res.get("ok") is True
    assert "form" in res
    form = res["form"]
    assert form["type"] == "questionnaire_form"
    assert form["template"] == "assessment_a1"
    assert form["form_id"]
    assert isinstance(form.get("fields"), list) and len(form["fields"]) > 0


def test_validate_form_submission_assessment_a1_valid():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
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
        "assessment",
    )
    assert res["ok"] is True
    assert res["errors"] == []
    assert res["normalized_values"]["fitness_level"] == "beginner"
    assert res["normalized_values"]["safety_has_red_flags"] is False
    assert res["normalized_values"]["safety_acknowledged"] is True


def test_validate_form_submission_assessment_a1_invalid():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission("assessment_a1", {"age": 10}, "assessment")
    assert res["ok"] is False
    assert res["errors"]


def test_validate_form_submission_assessment_requires_ack():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
            "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3,
            "safety_has_red_flags": "no", "safety_acknowledged": False, "safety_notes": None,
        },
        "assessment",
    )
    assert res["ok"] is False
    assert any("acknowledgement" in e.lower() for e in res["errors"])


def test_validate_form_submission_assessment_red_flags_allowed_with_ack():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
            "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3,
            "safety_has_red_flags": "yes", "safety_acknowledged": True, "safety_notes": "chest pain history",
        },
        "assessment",
    )
    assert res["ok"] is True
    assert res["normalized_values"]["safety_has_red_flags"] is True
    assert res["normalized_values"]["safety_acknowledged"] is True


def test_validate_form_submission_goal_minimal_valid():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "goal_minimal",
        {"goal_type": "consistency", "target_value": 3, "target_workouts_per_week": 3},
        "goal",
    )
    assert res["ok"] is True
    assert res["errors"] == []


def test_validate_form_submission_plan_intake_c1_normalizes_keys():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "plan_intake_c1",
        {"focus": "strength", "extra": "ignored", "session_length": "45-60"},
        "plan_intake",
    )
    assert res["ok"] is True
    assert res["normalized_values"]["focus"] == "strength"
    assert res["normalized_values"]["session_length"] == "45-60"
    assert "extra" not in res["normalized_values"]


@pytest.mark.asyncio
async def test_tool_get_form_submissions(db, user):
    from datetime import datetime, timezone
    from app.models.chat import ChatMessage

    msg = ChatMessage(
        user_id=user.id,
        role="user",
        content="Submitted assessment_a1 form",
        form_submission={
            "form_id": "f-a1",
            "context": "assessment",
            "template": "assessment_a1",
            "values": {"age": 30, "weight_kg": 80, "height_cm": 180, "fitness_level": "beginner", "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3, "safety_has_red_flags": False, "safety_acknowledged": True},
            "submitted_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    db.add(msg)
    await db.commit()

    res = await read_tools.get_form_submissions(db, user.id, limit=10)
    assert isinstance(res, list)
    assert len(res) >= 1
    assert res[0]["template"] == "assessment_a1"
    assert res[0]["values"]["age"] == 30

    filtered = await read_tools.get_form_submissions(db, user.id, limit=10, template="goal_minimal")
    assert filtered == []


def test_validate_form_submission_rejects_invalid_enum_select():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
            "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "superhuman",
            "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3,
            "safety_has_red_flags": "no", "safety_acknowledged": True,
        },
        "assessment",
    )
    assert res["ok"] is False
    assert any("fitness_level" in e.lower() or "invalid" in e.lower() for e in res["errors"])


def test_validate_form_submission_rejects_invalid_multiselect():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
            "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["spaceship"], "workout_style": ["gym"], "days_per_week": 3,
            "safety_has_red_flags": "no", "safety_acknowledged": True,
        },
        "assessment",
    )
    assert res["ok"] is False
    assert any("equipment" in e.lower() or "invalid" in e.lower() for e in res["errors"])


def test_validate_form_submission_rejects_non_numeric():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission(
        "assessment_a1",
        {
            "age": "twenty", "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
            "equipment": ["none"], "workout_style": ["gym"], "days_per_week": 3,
            "safety_has_red_flags": "no", "safety_acknowledged": True,
        },
        "assessment",
    )
    assert res["ok"] is False
    assert any("age" in e.lower() or "number" in e.lower() for e in res["errors"])


def test_validate_form_submission_rejects_unknown_template_without_fields():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission("totally_unknown", {"foo": "bar"}, "custom")
    assert res["ok"] is False
    assert res["errors"]


def test_validate_form_submission_all_known_templates_smoke():
    from app.agent.questionnaire_templates import validate_form_submission

    a1 = validate_form_submission("assessment_a1", {
        "age": 25, "weight_kg": 70, "height_cm": 175, "fitness_level": "beginner",
        "equipment": ["none"], "workout_style": ["gym"], "injuries": None, "days_per_week": 3,
        "safety_has_red_flags": "no", "safety_acknowledged": True, "safety_notes": None,
    }, "assessment")
    assert a1["ok"] is True

    goal = validate_form_submission("goal_minimal", {"goal_type": "consistency", "target_value": 3, "target_workouts_per_week": 3}, "goal")
    assert goal["ok"] is True

    c1 = validate_form_submission("plan_intake_c1", {"focus": "strength", "session_length": "45-60"}, "plan_intake")
    assert c1["ok"] is True

    reassess = validate_form_submission("reassessment_d", {
        "age": 26, "weight_kg": 71, "height_cm": 175, "fitness_level": "intermediate",
        "equipment": ["dumbbells"], "workout_style": ["gym"], "injuries": "none", "days_per_week": 4,
        "safety_has_red_flags": "no", "safety_acknowledged": True, "safety_notes": None,
    }, "reassessment")
    assert reassess["ok"] is True


@pytest.mark.asyncio
async def test_tool_present_questionnaire_form_rejects_safety_a2(db, user):
    res = await write_tools.present_questionnaire_form(template="safety_a2")
    assert "error" in res
    assert "safety_a2" in res["error"].lower() or "removed" in res["error"].lower()


@pytest.mark.asyncio
async def test_tool_present_questionnaire_form_custom_requires_typed_fields(db, user):
    res = await write_tools.present_questionnaire_form(template="custom", context="custom", title="Follow up")
    assert "error" in res
    res2 = await write_tools.present_questionnaire_form(
        template="custom",
        context="custom",
        title="Follow up",
        fields=[{"name": "days", "label": "Days", "field_type": "number", "required": True, "min": 1, "max": 7}],
    )
    assert res2.get("ok") is True
    assert res2["form"]["template"] == "custom"
    assert res2["form"]["fields"][0]["field_type"] == "number"


def test_known_template_typed_controls():
    from app.agent.questionnaire_templates import build_form_payload

    a1 = build_form_payload("assessment_a1")
    by_name = {f["name"]: f for f in a1["fields"]}
    assert by_name["age"]["field_type"] == "number"
    assert by_name["fitness_level"]["field_type"] == "select"
    assert by_name["equipment"]["field_type"] == "multiselect"
    assert by_name["safety_has_red_flags"]["field_type"] == "radio"
    assert by_name["safety_acknowledged"]["field_type"] == "checkbox"


def test_validate_form_submission_rejects_safety_a2_template():
    from app.agent.questionnaire_templates import validate_form_submission

    res = validate_form_submission("safety_a2", {"has_red_flags": "no", "acknowledgement": True}, "assessment")
    assert res["ok"] is False
    assert any("safety_a2" in e.lower() or "removed" in e.lower() for e in res["errors"])


@pytest.mark.asyncio
async def test_build_user_context_uses_assessment_safety_state(db, user):
    from app.agent.context import build_user_context
    from app.agent.tools import write_tools

    await write_tools.create_assessment(
        db, user.id, 25, 70.0, 175.0, "beginner", ["none"], ["gym"], None, 3, True, True, "knee pain"
    )
    ctx = await build_user_context(db, user)
    assert ctx["safety_acknowledged"] is True
    assert ctx["safety_has_red_flags"] is True
    assert ctx["safety_notes"] == "knee pain"
    assert "a2_satisfied_in_chat" not in ctx
    assert "safety_a2" not in ctx.get("missing_onboarding_steps", [])


def test_goal_minimal_template_has_visible_if():
    from app.agent.questionnaire_templates import GOAL_MINIMAL_TEMPLATE
    by_name = {f["name"]: f for f in GOAL_MINIMAL_TEMPLATE["fields"]}
    assert by_name["exercise_name"].get("visible_if") == {"field": "goal_type", "equals": "strength"}
    assert by_name["target_reps"].get("visible_if") == {"field": "goal_type", "equals": "strength"}
    assert by_name["body_part"].get("visible_if") == {"field": "goal_type", "equals": "body_measure"}
    assert by_name["target_workouts_per_week"].get("visible_if") == {"field": "goal_type", "equals": "consistency"}
    assert by_name["protein_target_g"].get("visible_if") == {"field": "goal_type", "equals": "nutrition"}


def test_validate_form_submission_goal_dynamic_fields_hidden_ignored():
    from app.agent.questionnaire_templates import validate_form_submission

    # strength payload should pass without nutrition/body_measure/consistency fields
    res = validate_form_submission("goal_minimal", {
        "goal_type": "strength",
        "target_value": 100,
        "exercise_name": "Bench Press",
        "target_reps": 5,
    }, "goal")
    assert res["ok"] is True, res
    norm = res["normalized_values"]
    assert norm["protein_target_g"] is None
    assert norm["target_workouts_per_week"] is None
    assert norm["body_part"] is None

    # missing required strength semantic fields should fail
    bad = validate_form_submission("goal_minimal", {
        "goal_type": "strength",
        "target_value": 100,
    }, "goal")
    assert bad["ok"] is False

    # hidden irrelevant fields should not cause required errors
    ok = validate_form_submission("goal_minimal", {
        "goal_type": "consistency",
        "target_value": 3,
        "target_workouts_per_week": 3,
        "exercise_name": "",  # hidden for consistency
        "protein_target_g": None,
    }, "goal")
    assert ok["ok"] is True, ok
