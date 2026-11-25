from app.core.domain_validation import CANONICAL_MUSCLE_GROUPS, GOAL_BODY_PARTS, MEASUREMENT_METRICS_V3
from app.schemas.assessment import Equipment, FitnessLevel, WorkoutStyle
from app.schemas.exercise import ExerciseType
from app.schemas.goal import GoalStatus, GoalType
from app.schemas.nutrition import MealType


def _enum_values(enum_cls):
    return [item.value for item in enum_cls]


EQUIPMENT_VALUES = _enum_values(Equipment)
FITNESS_LEVEL_VALUES = _enum_values(FitnessLevel)
WORKOUT_STYLE_VALUES = _enum_values(WorkoutStyle)
MEASUREMENT_METRIC_VALUES = sorted(MEASUREMENT_METRICS_V3)
MEAL_TYPE_VALUES = _enum_values(MealType)
GOAL_TYPE_VALUES = _enum_values(GoalType)
GOAL_STATUS_VALUES = _enum_values(GoalStatus)
EXERCISE_TYPE_VALUES = _enum_values(ExerciseType)
MUSCLE_GROUP_VALUES = sorted(CANONICAL_MUSCLE_GROUPS)
GOAL_BODY_PART_VALUES = sorted(GOAL_BODY_PARTS)


def _schema(name, description, parameters):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": parameters,
        },
    }


TOOLS = [
    _schema(
        "search_exercises",
        "Find exercises by muscle group, equipment, or type",
        {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "muscle_group": {"type": "string"},
                "equipment": {"type": "string", "enum": EQUIPMENT_VALUES},
                "exercise_type": {"type": "string", "enum": EXERCISE_TYPE_VALUES},
            },
            "required": [],
        },
    ),
    _schema(
        "get_workout_plan",
        "Get a full plan by code",
        {"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]},
    ),
    _schema(
        "get_workout_history",
        "Recent workout sessions",
        {"type": "object", "properties": {"limit": {"type": "integer", "default": 10}}, "required": []},
    ),
    _schema(
        "get_nutrition_logs",
        "Meals over a date range",
        {
            "type": "object",
            "properties": {"start_date": {"type": "string"}, "end_date": {"type": "string"}},
            "required": [],
        },
    ),
    _schema(
        "get_body_measurements",
        "Measurement history",
        {
            "type": "object",
            "properties": {
                "metric": {"type": "string", "enum": MEASUREMENT_METRIC_VALUES},
                "limit": {"type": "integer", "default": 10},
            },
            "required": [],
        },
    ),
    _schema("get_assessment_history", "All past assessments", {"type": "object", "properties": {}, "required": []}),
    _schema(
        "get_form_submissions",
        "Get recent filled questionnaire/form submissions from chat history (chat-scoped). Use this to look up what the user submitted in onboarding/assessment/goal/plan intake/reassessment/custom forms.",
        {
            "type": "object",
            "properties": {
                "limit": {"type": "integer", "default": 10},
                "template": {"type": "string"},
                "context": {"type": "string"},
            },
            "required": [],
        },
    ),
    _schema(
        "get_goal_progress",
        "Progress toward a specific goal",
        {"type": "object", "properties": {"goal_id": {"type": "string"}}, "required": ["goal_id"]},
    ),
    _schema(
        "create_assessment",
        "Create a NEW immutable assessment row (onboarding/reassessment). Includes safety screening and required acknowledgement. Do not use to edit past assessments.",
        {
            "type": "object",
            "properties": {
                "age": {"type": "integer"},
                "weight_kg": {"type": "number"},
                "height_cm": {"type": "number"},
                "fitness_level": {"type": "string", "enum": FITNESS_LEVEL_VALUES},
                "equipment": {"type": "array", "items": {"type": "string", "enum": EQUIPMENT_VALUES}},
                "workout_style": {"type": "array", "items": {"type": "string", "enum": WORKOUT_STYLE_VALUES}},
                "injuries": {"type": ["string", "null"]},
                "days_per_week": {"type": "integer"},
                "safety_has_red_flags": {"type": "boolean"},
                "safety_acknowledged": {"type": "boolean"},
                "safety_notes": {"type": ["string", "null"]},
            },
            "required": ["age", "weight_kg", "height_cm", "fitness_level", "equipment", "workout_style", "days_per_week", "safety_has_red_flags", "safety_acknowledged"],
        },
    ),
    _schema(
        "present_questionnaire_form",
        "Show a questionnaire/form card in chat UI for the user to fill and submit. No DB write. "
        "Use canonical pre-made templates as-is (no field overrides): assessment_a1, goal_minimal, plan_intake_c1, reassessment_d. "
        "For known templates, pass only template and optional prefill. "
        "Custom follow-up forms are allowed only for missing/invalid/clarifying fields: use template='custom' with explicit typed fields. "
        "Never invent text fields for yes/no, acknowledgement, enums, or numeric ranges.",
        {
            "type": "object",
            "properties": {
                "template": {
                    "type": "string",
                    "enum": ["assessment_a1", "goal_minimal", "plan_intake_c1", "reassessment_d", "custom"],
                    "description": "Canonical template ID. Use known templates as-is; use 'custom' only for follow-up/clarifying forms.",
                },
                "context": {"type": "string", "description": "Optional context; for known templates this must match the template context."},
                "title": {"type": "string", "description": "Custom form title (custom forms only; ignored for known templates)."},
                "description": {"type": "string", "description": "Custom form description (custom forms only; ignored for known templates)."},
                "prefill": {"type": "object", "description": "Optional prefill values for known or custom forms."},
                "fields": {
                    "type": "array",
                    "items": {"type": "object"},
                    "description": "CUSTOM FORMS ONLY. Rejected for known templates. Each field must have name,label,field_type,required and typed options/min/max/step as applicable.",
                },
                "submit_label": {"type": "string", "description": "Custom submit label (custom forms only; ignored for known templates)."},
            },
            "required": ["template"],
        },
    ),
    _schema(
        "create_workout_plan_draft",
        "Start a new empty plan draft",
        {
            "type": "object",
            "properties": {"name": {"type": "string"}, "description": {"type": "string"}},
            "required": ["name"],
        },
    ),
    _schema(
        "clone_workout_plan",
        "Deep-copy an existing plan as a new draft",
        {"type": "object", "properties": {"source_code": {"type": "string"}}, "required": ["source_code"]},
    ),
    _schema(
        "create_routine",
        "Create a new empty routine",
        {"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]},
    ),
    _schema(
        "add_exercise_to_routine",
        "Add one exercise to a routine",
        {
            "type": "object",
            "properties": {
                "routine_id": {"type": "string"},
                "exercise_id": {"type": "string"},
                "sets": {"type": "integer"},
                "target_reps": {"type": ["integer", "null"]},
                "target_duration_seconds": {"type": ["integer", "null"]},
                "rest_time_seconds": {"type": "integer"},
                "order": {"type": ["integer", "null"]},
            },
            "required": ["routine_id", "exercise_id", "sets", "rest_time_seconds"],
        },
    ),
    _schema(
        "update_exercise_in_routine",
        "Change sets, reps, rest for one exercise",
        {
            "type": "object",
            "properties": {
                "routine_id": {"type": "string"},
                "exercise_id": {"type": "string"},
                "sets": {"type": "integer"},
                "target_reps": {"type": ["integer", "null"]},
                "target_duration_seconds": {"type": ["integer", "null"]},
                "rest_time_seconds": {"type": "integer"},
            },
            "required": ["routine_id", "exercise_id"],
        },
    ),
    _schema(
        "remove_exercise_from_routine",
        "Remove one exercise from a routine",
        {
            "type": "object",
            "properties": {"routine_id": {"type": "string"}, "exercise_id": {"type": "string"}},
            "required": ["routine_id", "exercise_id"],
        },
    ),
    _schema(
        "reorder_exercises_in_routine",
        "Set a new exercise order",
        {
            "type": "object",
            "properties": {
                "routine_id": {"type": "string"},
                "ordered_exercise_ids": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["routine_id", "ordered_exercise_ids"],
        },
    ),
    _schema(
        "assign_routine_to_plan_day",
        "Assign a routine to a plan day",
        {
            "type": "object",
            "properties": {
                "plan_code": {"type": "string"},
                "day_number": {"type": "integer"},
                "label": {"type": "string"},
                "routine_id": {"type": "string"},
            },
            "required": ["plan_code", "day_number", "label", "routine_id"],
        },
    ),
    _schema(
        "remove_plan_day",
        "Remove a day from a plan",
        {
            "type": "object",
            "properties": {"plan_code": {"type": "string"}, "day_number": {"type": "integer"}},
            "required": ["plan_code", "day_number"],
        },
    ),
    _schema(
        "log_meal",
        "Log a meal with estimated or exact macros",
        {
            "type": "object",
            "properties": {
                "meal_name": {"type": "string"},
                "meal_type": {"type": "string", "enum": MEAL_TYPE_VALUES},
                "calories": {"type": "number"},
                "protein_g": {"type": "number"},
                "carbs_g": {"type": "number"},
                "fats_g": {"type": "number"},
                "is_estimated": {"type": "boolean"},
                "notes": {"type": "string"},
            },
            "required": ["meal_name", "meal_type", "calories", "protein_g", "carbs_g", "fats_g", "is_estimated"],
        },
    ),
    _schema(
        "create_goal",
        "Create a new goal",
        {
            "type": "object",
            "properties": {
                "goal_type": {"type": "string", "enum": GOAL_TYPE_VALUES},
                "target_value": {"type": "number"},
                "deadline": {"type": "string"},
                "exercise_name": {"type": "string"},
                "target_reps": {"type": "integer"},
                "body_part": {"type": "string", "enum": GOAL_BODY_PART_VALUES},
                "target_workouts_per_week": {"type": "integer"},
                "protein_target_g": {"type": "number"},
                "notes": {"type": "string"},
            },
            "required": ["goal_type", "target_value"],
        },
    ),
    _schema(
        "update_goal",
        "Update an existing goal",
        {
            "type": "object",
            "properties": {
                "goal_id": {"type": "string"},
                "status": {"type": "string", "enum": GOAL_STATUS_VALUES},
                "target_value": {"type": "number"},
                "deadline": {"type": "string"},
                "notes": {"type": "string"},
            },
            "required": ["goal_id"],
        },
    ),
    _schema(
        "create_exercise",
        "Create a new personal exercise in the user's library",
        {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "muscle_groups": {"type": "array", "items": {"type": "string", "enum": MUSCLE_GROUP_VALUES}},
                "equipment_required": {"type": "array", "items": {"type": "string", "enum": EQUIPMENT_VALUES}},
                "exercise_type": {"type": "string", "enum": EXERCISE_TYPE_VALUES},
                "notes": {"type": "string"},
            },
            "required": ["name", "muscle_groups", "equipment_required", "exercise_type"],
        },
    ),
]

ALLOWED_TOOLS = {t["function"]["name"] for t in TOOLS}
WRITE_TOOLS = {
    "create_assessment",
    "create_workout_plan_draft",
    "clone_workout_plan",
    "create_routine",
    "add_exercise_to_routine",
    "update_exercise_in_routine",
    "remove_exercise_from_routine",
    "reorder_exercises_in_routine",
    "assign_routine_to_plan_day",
    "remove_plan_day",
    "log_meal",
    "create_goal",
    "update_goal",
    "create_exercise",
}