import json
import logging
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.tools import read_tools, write_tools
from app.agent.tools.registry import ALLOWED_TOOLS, WRITE_TOOLS
from app.models.chat import AgentToolLog

logger = logging.getLogger(__name__)


def _preview(value, limit=400):
    try:
        text = json.dumps(value, default=str, ensure_ascii=False) if not isinstance(value, str) else value
    except Exception:
        text = repr(value)
    text = text.replace("\n", "\\n")
    return text if len(text) <= limit else text[:limit] + f"...(len={len(text)})"


async def execute_tool(db: AsyncSession, user_id: UUID, tool_name: str, arguments: dict) -> dict:
    logger.debug("agent.tool.dispatch user_id=%s tool=%s args=%s", user_id, tool_name, _preview(arguments or {}))
    if tool_name not in ALLOWED_TOOLS:
        result = {"error": "Unknown tool"}
        logger.warning("agent.tool.unknown user_id=%s tool=%s", user_id, tool_name)
        await _log(db, user_id, tool_name, arguments, result, False)
        return result
    try:
        result = await _dispatch(db, user_id, tool_name, arguments or {})
        success = not (isinstance(result, dict) and "error" in result)
    except Exception as e:
        logger.exception("agent.tool.dispatch_error user_id=%s tool=%s err=%s", user_id, tool_name, e)
        result = {"error": f"Invalid arguments: {e}"}
        success = False
    logger.debug(
        "agent.tool.completed user_id=%s tool=%s success=%s result=%s",
        user_id,
        tool_name,
        success,
        _preview(result),
    )
    await _log(db, user_id, tool_name, arguments or {}, result, success)
    return result


async def _log(db: AsyncSession, user_id, tool_name, arguments, result, success: bool):
    db.add(AgentToolLog(user_id=user_id, tool_name=tool_name, arguments=arguments, result=result if isinstance(result, dict) else {"value": result}, success=success))
    await db.commit()


async def _dispatch(db: AsyncSession, user_id, tool_name: str, args: dict):
    # reads
    if tool_name == "search_exercises":
        return await read_tools.search_exercises(db, user_id, args.get("query"), args.get("muscle_group"), args.get("equipment"), args.get("exercise_type"))
    if tool_name == "get_workout_plan":
        return await read_tools.get_workout_plan(db, user_id, args["code"])
    if tool_name == "get_workout_history":
        return await read_tools.get_workout_history(db, user_id, int(args.get("limit", 10)))
    if tool_name == "get_nutrition_logs":
        return await read_tools.get_nutrition_logs(db, user_id, args.get("start_date"), args.get("end_date"))
    if tool_name == "get_body_measurements":
        return await read_tools.get_body_measurements(db, user_id, args.get("metric"), int(args.get("limit", 10)))
    if tool_name == "get_assessment_history":
        return await read_tools.get_assessment_history(db, user_id)
    if tool_name == "get_form_submissions":
        return await read_tools.get_form_submissions(db, user_id, int(args.get("limit", 10)), args.get("template"), args.get("context"))
    if tool_name == "get_goal_progress":
        return await read_tools.get_goal_progress(db, user_id, args["goal_id"])
    # writes
    if tool_name == "create_assessment":
        return await write_tools.create_assessment(
            db,
            user_id,
            args["age"],
            args["weight_kg"],
            args["height_cm"],
            args["fitness_level"],
            args.get("equipment", []),
            args.get("workout_style", []),
            args.get("injuries"),
            args["days_per_week"],
            args.get("safety_has_red_flags"),
            args.get("safety_acknowledged"),
            args.get("safety_notes"),
        )
    if tool_name == "present_questionnaire_form":
        return await write_tools.present_questionnaire_form(
            template=args.get("template"),
            context=args.get("context"),
            title=args.get("title"),
            description=args.get("description"),
            prefill=args.get("prefill"),
            fields=args.get("fields"),
            submit_label=args.get("submit_label"),
        )
    if tool_name == "create_workout_plan_draft":
        return await write_tools.create_workout_plan_draft(db, user_id, args["name"], args.get("description"))
    if tool_name == "clone_workout_plan":
        return await write_tools.clone_workout_plan(db, user_id, args["source_code"])
    if tool_name == "create_routine":
        return await write_tools.create_routine(db, user_id, args["name"])
    if tool_name == "add_exercise_to_routine":
        return await write_tools.add_exercise_to_routine(db, user_id, args["routine_id"], args["exercise_id"], args["sets"], args.get("target_reps"), args.get("target_duration_seconds"), args.get("rest_time_seconds", 60), args.get("order"))
    if tool_name == "update_exercise_in_routine":
        return await write_tools.update_exercise_in_routine(db, user_id, args["routine_id"], args["exercise_id"], args.get("sets"), args.get("target_reps"), args.get("target_duration_seconds"), args.get("rest_time_seconds"))
    if tool_name == "remove_exercise_from_routine":
        return await write_tools.remove_exercise_from_routine(db, user_id, args["routine_id"], args["exercise_id"])
    if tool_name == "reorder_exercises_in_routine":
        return await write_tools.reorder_exercises_in_routine(db, user_id, args["routine_id"], args["ordered_exercise_ids"])
    if tool_name == "assign_routine_to_plan_day":
        return await write_tools.assign_routine_to_plan_day(db, user_id, args["plan_code"], args["day_number"], args["label"], args["routine_id"])
    if tool_name == "remove_plan_day":
        return await write_tools.remove_plan_day(db, user_id, args["plan_code"], args["day_number"])
    if tool_name == "log_meal":
        return await write_tools.log_meal(db, user_id, args["meal_name"], args["meal_type"], args["calories"], args["protein_g"], args["carbs_g"], args["fats_g"], args["is_estimated"], args.get("notes"))
    if tool_name == "create_goal":
        return await write_tools.create_goal(db, user_id, args["goal_type"], args["target_value"], args.get("deadline"), args.get("exercise_name"), args.get("target_reps"), args.get("body_part"), args.get("target_workouts_per_week"), args.get("protein_target_g"), args.get("notes"))
    if tool_name == "update_goal":
        return await write_tools.update_goal(db, user_id, args["goal_id"], args.get("status"), args.get("target_value"), args.get("deadline"), args.get("notes"))
    if tool_name == "create_exercise":
        return await write_tools.create_exercise(db, user_id, args["name"], args.get("muscle_groups", []), args.get("equipment_required", []), args["exercise_type"], args.get("notes"))
    return {"error": "Unknown tool"}
