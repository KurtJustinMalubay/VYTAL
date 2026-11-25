"""Domain normalization and validation helpers for spec-v3."""

from __future__ import annotations

from typing import Iterable


CANONICAL_MUSCLE_GROUPS = {
    "chest", "back", "shoulders", "biceps", "triceps", "forearms", "core",
    "glutes", "quads", "hamstrings", "calves", "full_body", "cardio", "neck",
}

_MUSCLE_GROUP_ALIASES = {
    "abs": "core",
    "abdominals": "core",
    "ab": "core",
    "core_abs": "core",
    "core/abs": "core",
    "quadriceps": "quads",
    "quad": "quads",
    "hamstring": "hamstrings",
    "calf": "calves",
    "glute": "glutes",
    "fullbody": "full_body",
    "full-body": "full_body",
    "full body": "full_body",
}

MEASUREMENT_METRICS_V3 = {
    "weight", "waist", "chest", "arms", "body_fat", "legs", "calves", "forearms",
}
_MEASUREMENT_METRIC_ALIASES = {"calf": "calves"}

MEASUREMENT_UNITS_BY_METRIC = {
    "weight": {"kg"},
    "body_fat": {"%"},
    "waist": {"cm"},
    "chest": {"cm"},
    "arms": {"cm"},
    "legs": {"cm"},
    "calves": {"cm"},
    "forearms": {"cm"},
}

BODY_MEASURE_GOAL_BODY_PARTS = {"waist", "chest", "arms", "body_fat", "legs", "calves", "forearms"}
GOAL_BODY_PARTS = {"waist", "chest", "arms", "weight", "body_fat", "legs", "calves", "forearms"}

GOAL_TYPES = {"weight", "strength", "consistency", "body_measure", "nutrition"}


class ValidationError(ValueError):
    """Internal validation error converted by callers to API/tool errors."""


def _normalize_token(value: str) -> str:
    v = value.strip().lower()
    v = v.replace("-", "_").replace("/", "_").replace(" ", "_")
    while "__" in v:
        v = v.replace("__", "_")
    return v


def normalize_muscle_group(value: str) -> str:
    token = _normalize_token(value)
    token = _MUSCLE_GROUP_ALIASES.get(token, token)
    token = _MUSCLE_GROUP_ALIASES.get(value.strip().lower(), token)
    token = _MUSCLE_GROUP_ALIASES.get(value.strip().lower().replace("-", "_").replace(" ", "_"), token)
    if token not in CANONICAL_MUSCLE_GROUPS:
        raise ValidationError(f"Invalid muscle_group '{value}'.")
    return token


def normalize_muscle_groups(values: Iterable[str]) -> list[str]:
    if values is None:
        raise ValidationError("muscle_groups must be a non-empty list.")
    vals = list(values)
    if not vals:
        raise ValidationError("muscle_groups must be a non-empty list.")
    out: list[str] = []
    seen = set()
    for raw in vals:
        if not isinstance(raw, str):
            raise ValidationError("muscle_groups must contain strings.")
        norm = normalize_muscle_group(raw)
        if norm not in seen:
            seen.add(norm)
            out.append(norm)
    return out


def normalize_measurement_metric(value: str) -> str:
    token = _normalize_token(value)
    token = _MEASUREMENT_METRIC_ALIASES.get(value.strip().lower(), token)
    token = _MEASUREMENT_METRIC_ALIASES.get(token, token)
    if token not in MEASUREMENT_METRICS_V3:
        raise ValidationError(f"Invalid measurement metric '{value}'.")
    return token


def normalize_goal_body_part(value: str | None, *, for_goal_type: str | None = None) -> str | None:
    if value is None:
        return None
    token = _normalize_token(value)
    token = _MEASUREMENT_METRIC_ALIASES.get(value.strip().lower(), token)
    token = _MEASUREMENT_METRIC_ALIASES.get(token, token)
    if token not in GOAL_BODY_PARTS:
        raise ValidationError(f"Invalid body_part '{value}'.")
    if for_goal_type == "body_measure" and token not in BODY_MEASURE_GOAL_BODY_PARTS:
        raise ValidationError("body_part 'weight' is not valid for body_measure goals.")
    return token


def validate_measurement_unit(metric: str, unit: str) -> str:
    metric_n = normalize_measurement_metric(metric)
    unit_n = unit.strip()
    if unit_n.lower() == "kg":
        unit_n = "kg"
    elif unit_n == "%":
        unit_n = "%"
    elif unit_n.lower() == "cm":
        unit_n = "cm"
    allowed = MEASUREMENT_UNITS_BY_METRIC[metric_n]
    if unit_n not in allowed:
        raise ValidationError(f"Invalid unit '{unit}' for metric '{metric_n}'.")
    return unit_n


def validate_goal_payload(data: dict, *, partial: bool = False, existing_goal_type: str | None = None):
    """Validate strict goal payload rules. `data` should be normalized primitive values."""
    goal_type = data.get("goal_type") or existing_goal_type
    if not partial and not goal_type:
        raise ValidationError("goal_type is required.")
    if hasattr(goal_type, "value"):
        goal_type = goal_type.value

    def present(name: str):
        return name in data and data[name] is not None

    if present("body_part"):
        data["body_part"] = normalize_goal_body_part(data["body_part"], for_goal_type=goal_type)

    if not partial:
        if data.get("target_value") is None or float(data["target_value"]) <= 0:
            raise ValidationError("target_value must be > 0.")
        gt = goal_type
        if gt == "weight":
            for f in ["body_part", "exercise_name", "target_reps", "target_workouts_per_week", "protein_target_g"]:
                if present(f):
                    raise ValidationError(f"Field '{f}' is not allowed for weight goals.")
        elif gt == "strength":
            if not data.get("exercise_name"):
                raise ValidationError("exercise_name is required for strength goals.")
            if data.get("target_reps") is None or int(data["target_reps"]) < 1:
                raise ValidationError("target_reps must be >= 1 for strength goals.")
            for f in ["body_part", "target_workouts_per_week", "protein_target_g"]:
                if present(f):
                    raise ValidationError(f"Field '{f}' is not allowed for strength goals.")
        elif gt == "consistency":
            tw = data.get("target_workouts_per_week")
            if tw is None or int(tw) < 1 or int(tw) > 14:
                raise ValidationError("target_workouts_per_week must be between 1 and 14 for consistency goals.")
            for f in ["body_part", "exercise_name", "target_reps", "protein_target_g"]:
                if present(f):
                    raise ValidationError(f"Field '{f}' is not allowed for consistency goals.")
        elif gt == "body_measure":
            bp = data.get("body_part")
            if not bp:
                raise ValidationError("body_part is required for body_measure goals.")
            bp = normalize_goal_body_part(bp, for_goal_type=gt)
            data["body_part"] = bp
            if bp not in BODY_MEASURE_GOAL_BODY_PARTS:
                raise ValidationError("Invalid body_part for body_measure goals.")
            for f in ["exercise_name", "target_reps", "target_workouts_per_week", "protein_target_g"]:
                if present(f):
                    raise ValidationError(f"Field '{f}' is not allowed for body_measure goals.")
        elif gt == "nutrition":
            ptg = data.get("protein_target_g")
            if ptg is None or float(ptg) < 0:
                raise ValidationError("protein_target_g is required and must be >= 0 for nutrition goals.")
            for f in ["body_part", "exercise_name", "target_reps", "target_workouts_per_week"]:
                if present(f):
                    raise ValidationError(f"Field '{f}' is not allowed for nutrition goals.")
        else:
            raise ValidationError(f"Invalid goal_type '{goal_type}'.")
    else:
        allowed = {"status", "target_value", "deadline", "notes"}
        for k in list(data.keys()):
            if k not in allowed:
                raise ValidationError(f"Field '{k}' cannot be updated for goals.")
        if present("target_value") and float(data["target_value"]) <= 0:
            raise ValidationError("target_value must be > 0.")
    return data
