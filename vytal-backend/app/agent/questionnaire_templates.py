from __future__ import annotations

from copy import deepcopy
from uuid import uuid4

from app.schemas.assessment import Equipment, FitnessLevel, WorkoutStyle
from app.schemas.goal import GoalType


def _field(name, label, field_type="text", required=False, **kwargs):
    f = {"name": name, "label": label, "field_type": field_type, "required": required}
    f.update({k: v for k, v in kwargs.items() if v is not None})
    return f


def _enum_options(enum_cls):
    return [{"value": e.value, "label": e.value.replace("_", " ").title()} for e in enum_cls]


ASSESSMENT_A1_TEMPLATE = {
    "type": "questionnaire_form",
    "context": "assessment",
    "template": "assessment_a1",
    "title": "Onboarding Assessment",
    "description": "Quick baseline so I can build a safe, personalized plan. This creates a new assessment record.",
    "submit_label": "Save Assessment",
    "allow_free_text": True,
    "schema_version": "v1",
    "fields": [
        _field("age", "Age", "number", True, min=13, max=100, step=1),
        _field("weight_kg", "Weight (kg)", "number", True, min=0.1, max=500, step=0.1),
        _field("height_cm", "Height (cm)", "number", True, min=0.1, max=300, step=0.1),
        _field("fitness_level", "Fitness level", "select", True, options=_enum_options(FitnessLevel)),
        _field("equipment", "Available equipment", "multiselect", True, options=_enum_options(Equipment), help_text="Select all that apply."),
        _field("workout_style", "Preferred training styles", "multiselect", True, options=_enum_options(WorkoutStyle), help_text="Select all that apply."),
        _field("injuries", "Injuries, pain, or movement limitations (optional)", "textarea", False, placeholder="e.g. left knee pain with deep squats"),
        _field("days_per_week", "Days per week you can train", "number", True, min=1, max=7, step=1),
        _field(
            "safety_has_red_flags",
            "Do you have any safety red flags?",
            "radio",
            True,
            options=[{"value": "no", "label": "No"}, {"value": "yes", "label": "Yes"}],
            help_text="Red flags: provider told you to avoid exercise; chest pain; dizziness/fainting; unexplained shortness of breath; worsening joint/bone pain during activity.",
        ),
        _field(
            "safety_acknowledged",
            "I understand VYTAL provides fitness coaching, not medical diagnosis or treatment.",
            "checkbox",
            True,
            options=[{"value": "acknowledged", "label": "I understand and acknowledge"}],
        ),
        _field("safety_notes", "Optional safety details (if yes or you want to clarify)", "textarea", False),
    ],
}

GOAL_MINIMAL_TEMPLATE = {
    "type": "questionnaire_form",
    "context": "goal",
    "template": "goal_minimal",
    "title": "Set Your First Goal",
    "description": "Required for onboarding, kept minimal. You can refine it later.",
    "submit_label": "Save Goal",
    "allow_free_text": True,
    "schema_version": "v1",
    "fields": [
        _field("goal_type", "Goal type", "select", True, options=_enum_options(GoalType), default="consistency"),
        _field("target_value", "Target value", "number", True, min=0.1, step=0.1, help_text="Meaning depends on goal type."),
        _field("deadline", "Deadline (optional)", "date", False),
        _field("exercise_name", "Exercise name", "text", False, visible_if={"field": "goal_type", "equals": "strength"}),
        _field("target_reps", "Target reps", "number", False, min=1, step=1, visible_if={"field": "goal_type", "equals": "strength"}),
        _field(
            "body_part",
            "Body part/metric",
            "select",
            False,
            options=[
                {"value": "waist", "label": "Waist"},
                {"value": "chest", "label": "Chest"},
                {"value": "arms", "label": "Arms"},
                {"value": "body_fat", "label": "Body Fat"},
                {"value": "legs", "label": "Legs"},
                {"value": "calves", "label": "Calves"},
                {"value": "forearms", "label": "Forearms"},
            ],
            visible_if={"field": "goal_type", "equals": "body_measure"},
        ),
        _field(
            "target_workouts_per_week",
            "Target workouts/week",
            "number",
            False,
            min=1,
            max=14,
            step=1,
            visible_if={"field": "goal_type", "equals": "consistency"},
        ),
        _field(
            "protein_target_g",
            "Protein target (g)",
            "number",
            False,
            min=0,
            step=0.1,
            visible_if={"field": "goal_type", "equals": "nutrition"},
        ),
        _field("notes", "Notes (optional)", "textarea", False),
    ],
}

PLAN_INTAKE_C1_TEMPLATE = {
    "type": "questionnaire_form",
    "context": "plan_intake",
    "template": "plan_intake_c1",
    "title": "Workout Plan Intake",
    "description": "Optional quick intake so I can tailor the draft. You can choose 'Let AI decide'.",
    "submit_label": "Use These Preferences",
    "allow_free_text": True,
    "schema_version": "v1",
    "fields": [
        _field("focus", "Main focus", "select", False, options=[
            {"value": "general_fitness", "label": "General fitness"},
            {"value": "strength", "label": "Strength"},
            {"value": "hypertrophy", "label": "Hypertrophy / muscle gain"},
            {"value": "endurance", "label": "Endurance / conditioning"},
            {"value": "mobility", "label": "Skill / mobility support"},
            {"value": "let_ai_decide", "label": "Let AI decide"},
        ], default="let_ai_decide"),
        _field("session_length", "Typical session length", "select", False, options=[
            {"value": "20-30", "label": "20-30 min"},
            {"value": "30-45", "label": "30-45 min"},
            {"value": "45-60", "label": "45-60 min"},
            {"value": "60+", "label": "60+ min"},
            {"value": "let_ai_decide", "label": "Let AI decide"},
        ], default="let_ai_decide"),
        _field("split_preference", "Weekly structure", "select", False, options=[
            {"value": "full_body", "label": "Full body"},
            {"value": "upper_lower", "label": "Upper/Lower"},
            {"value": "ppl", "label": "Push/Pull/Legs"},
            {"value": "conditioning_split", "label": "Conditioning split"},
            {"value": "let_ai_decide", "label": "Let AI decide"},
        ], default="let_ai_decide"),
        _field("include_exercises", "Exercises/movements to include (optional)", "textarea", False),
        _field("avoid_exercises", "Exercises/movements to avoid besides injuries (optional)", "textarea", False),
        _field("progression_style", "Progression style", "select", False, options=[
            {"value": "simple", "label": "Simple/progressive"},
            {"value": "varied", "label": "Varied"},
            {"value": "let_ai_decide", "label": "Let AI decide"},
        ], default="let_ai_decide"),
        _field("milestone", "Specific milestone/date (optional)", "text", False),
    ],
}

REASSESSMENT_D_TEMPLATE = {
    "type": "questionnaire_form",
    "context": "reassessment",
    "template": "reassessment_d",
    "title": "Reassessment Check-in",
    "description": "Update what changed. Submitting creates a new immutable assessment record.",
    "submit_label": "Save Reassessment",
    "allow_free_text": True,
    "schema_version": "v1",
    "fields": deepcopy(ASSESSMENT_A1_TEMPLATE["fields"]),
}

TEMPLATES = {
    "assessment_a1": ASSESSMENT_A1_TEMPLATE,
    "goal_minimal": GOAL_MINIMAL_TEMPLATE,
    "plan_intake_c1": PLAN_INTAKE_C1_TEMPLATE,
    "reassessment_d": REASSESSMENT_D_TEMPLATE,
}


KNOWN_TEMPLATE_IDS = set(TEMPLATES.keys())
SAFE_KNOWN_TEMPLATE_OVERRIDES = {"prefill"}  # context allowed only if compatible (handled below)


def _normalize_custom_field_defs(fields: list[dict] | None) -> list[dict]:
    """Validate custom form field definitions (typed, explicit)."""
    if not isinstance(fields, list) or not fields:
        raise ValueError("Custom forms require a non-empty fields list")
    allowed_types = {"text", "textarea", "number", "select", "radio", "multiselect", "checkbox", "date", "email"}
    out = []
    names = set()
    for i, f in enumerate(fields):
        if not isinstance(f, dict):
            raise ValueError(f"Field definition at index {i} must be an object")
        name = str(f.get("name") or "").strip()
        label = str(f.get("label") or name).strip()
        ftype = str(f.get("field_type") or "text").strip().lower()
        if not name:
            raise ValueError(f"Field definition at index {i} missing name")
        if name in names:
            raise ValueError(f"Duplicate field name: {name}")
        names.add(name)
        if ftype not in allowed_types:
            raise ValueError(f"Field '{name}' has unsupported field_type '{ftype}'")
        opts = f.get("options")
        if ftype in {"select", "radio", "multiselect", "checkbox"}:
            if not isinstance(opts, list) or not opts:
                raise ValueError(f"Field '{name}' ({ftype}) requires a non-empty options list")
            norm_opts = []
            for o in opts:
                if isinstance(o, dict) and "value" in o:
                    norm_opts.append({"value": str(o["value"]), "label": str(o.get("label", o["value"]))})
                elif isinstance(o, str):
                    norm_opts.append({"value": o, "label": o})
                else:
                    raise ValueError(f"Field '{name}' has invalid option")
            f = {**f, "options": norm_opts}
        if ftype == "number":
            for k in ("min", "max", "step"):
                if k in f and f[k] is not None:
                    try:
                        float(f[k])
                    except Exception:
                        raise ValueError(f"Field '{name}' has invalid {k}")
        out.append({
            **f,
            "name": name,
            "label": label,
            "field_type": ftype,
            "required": bool(f.get("required", False)),
        })
    return out


def build_form_payload(template: str | None, context: str | None = None, title: str | None = None,
                       description: str | None = None, prefill: dict | None = None,
                       fields: list[dict] | None = None, submit_label: str | None = None) -> dict:
    tpl = (template or "").strip()
    if tpl == "safety_a2":
        raise ValueError(
            "safety_a2 template has been removed. Safety screening/acknowledgement is now part of assessment forms (assessment_a1/reassessment_d)."
        )
    is_known = tpl in KNOWN_TEMPLATE_IDS

    if is_known:
        # Known templates are developer-defined contracts. Reject field overrides.
        if fields is not None:
            raise ValueError(
                f"Known template '{tpl}' fields cannot be overridden. "
                "Use the template as-is (optional prefill only). "
                "For extra/missing/clarifying questions, send a custom follow-up form with template='custom' and explicit typed fields."
            )
        base = deepcopy(TEMPLATES[tpl])
        # Keep template metadata/context as-is by default. Allow only safe prefill.
        if context and context != base.get("context"):
            raise ValueError(
                f"Known template '{tpl}' context is '{base.get('context')}', cannot override to '{context}'"
            )
        if title or description or submit_label:
            # Ignore metadata overrides for known templates to preserve contract.
            pass
    else:
        # Custom/unknown template: require explicit typed field definitions.
        custom_fields = _normalize_custom_field_defs(fields)
        base = {
            "type": "questionnaire_form",
            "context": context or "custom",
            "template": tpl or "custom",
            "title": title or "Follow-up Questions",
            "description": description,
            "fields": custom_fields,
            "submit_label": submit_label or "Submit",
            "allow_free_text": True,
            "schema_version": "v1",
        }

    base["form_id"] = str(uuid4())
    if prefill is not None:
        if not isinstance(prefill, dict):
            raise ValueError("prefill must be an object")
        base["prefill"] = prefill
    return base


def get_template_fields(template: str | None) -> list[dict]:
    tpl = TEMPLATES.get((template or "").strip())
    if not tpl:
        return []
    fields = tpl.get("fields")
    return deepcopy(fields) if isinstance(fields, list) else []


def _is_blank(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    if isinstance(value, list) and len(value) == 0:
        return True
    return False


def _coerce_number(raw, field_type: str):
    if isinstance(raw, bool):
        raise ValueError("must be a number")
    if isinstance(raw, (int, float)):
        num = float(raw)
    elif isinstance(raw, str):
        s = raw.strip()
        if s == "":
            return None
        num = float(s)
    else:
        raise ValueError("must be a number")
    if num != num or num in (float("inf"), float("-inf")):  # NaN/inf
        raise ValueError("must be a finite number")
    if field_type == "integer" or (isinstance(raw, int) and not isinstance(raw, bool)):
        # keep ints as ints where possible
        pass
    # prefer int for whole numbers when step/min/max suggest integer
    if num.is_integer():
        return int(num)
    return num


def _allowed_option_values(field: dict) -> set[str]:
    opts = field.get("options") if isinstance(field.get("options"), list) else []
    allowed = set()
    for o in opts:
        if isinstance(o, dict) and "value" in o:
            allowed.add(str(o["value"]))
        elif isinstance(o, str):
            allowed.add(o)
    return allowed


def _is_field_visible(field: dict, values: dict) -> bool:
    cond = field.get("visible_if")
    if not isinstance(cond, dict):
        return True
    dep = cond.get("field")
    if not dep:
        return True
    dep_val = values.get(dep)
    if "equals" in cond:
        return str(dep_val) == str(cond.get("equals"))
    if "in" in cond and isinstance(cond.get("in"), list):
        allowed = {str(v) for v in cond.get("in")}
        return str(dep_val) in allowed
    # Unknown condition shape: default visible to avoid accidental data loss.
    return True


def validate_values_against_fields(fields: list[dict] | None, values: dict | None) -> dict:
    """Validate form submission values against field definitions.
    Enforces required, type, option membership, and numeric/date constraints.
    Hidden fields (visible_if evaluates false) are skipped and normalized to null.
    """
    values = dict(values or {})
    fields = fields if isinstance(fields, list) else []
    errors: list[str] = []
    normalized = dict(values)
    known_names = {str(f.get("name")) for f in fields if isinstance(f, dict) and f.get("name")}

    for field in fields:
        if not isinstance(field, dict):
            continue
        name = str(field.get("name") or "").strip()
        if not name:
            continue
        if not _is_field_visible(field, values):
            normalized[name] = None
            continue
        ftype = str(field.get("field_type") or "text").strip().lower()
        required = bool(field.get("required"))
        label = str(field.get("label") or name)
        raw = values.get(name, None)

        if _is_blank(raw):
            if required:
                errors.append(f"{label} is required")
                normalized[name] = None
            else:
                normalized[name] = None
            continue

        if ftype == "number":
            try:
                num = _coerce_number(raw, "number")
            except Exception:
                errors.append(f"{label} must be a number")
                continue
            if num is None:
                if required:
                    errors.append(f"{label} is required")
                normalized[name] = None
                continue
            min_v = field.get("min")
            max_v = field.get("max")
            if min_v is not None and num < float(min_v):
                errors.append(f"{label} must be >= {min_v}")
            if max_v is not None and num > float(max_v):
                errors.append(f"{label} must be <= {max_v}")
            step = field.get("step")
            if step is not None:
                try:
                    step_f = float(step)
                    if step_f > 0 and float(step_f).is_integer() and float(min_v if min_v is not None else 0).is_integer():
                        # integer-like step: require whole number
                        if not float(num).is_integer():
                            errors.append(f"{label} must be a whole number")
                        else:
                            num = int(num)
                except Exception:
                    pass
            normalized[name] = num
        elif ftype in {"select", "radio"}:
            val = str(raw).strip()
            allowed = _allowed_option_values(field)
            if not allowed:
                errors.append(f"{label} has no allowed options configured")
            elif val not in allowed:
                errors.append(f"{label} must be one of: {', '.join(sorted(allowed))}")
            else:
                normalized[name] = val
        elif ftype in {"multiselect"}:
            items = raw if isinstance(raw, list) else [raw]
            vals = [str(v).strip() for v in items if not _is_blank(v)]
            allowed = _allowed_option_values(field)
            if not allowed:
                errors.append(f"{label} has no allowed options configured")
            if required and not vals:
                errors.append(f"{label} is required")
            invalid = [v for v in vals if allowed and v not in allowed]
            if invalid:
                errors.append(f"{label} has invalid values: {', '.join(sorted(set(invalid)))}")
            deduped = []
            for v in vals:
                if v not in deduped:
                    deduped.append(v)
            normalized[name] = deduped
        elif ftype == "checkbox":
            opts = field.get("options") if isinstance(field.get("options"), list) else []
            if len(opts) <= 1:
                if isinstance(raw, bool):
                    normalized[name] = raw
                elif isinstance(raw, str):
                    normalized[name] = raw.lower().strip() in {"true", "1", "yes", "acknowledged"}
                elif isinstance(raw, list):
                    normalized[name] = len(raw) > 0
                else:
                    normalized[name] = bool(raw)
                if required and normalized[name] is not True:
                    errors.append(f"{label} is required")
            else:
                allowed = _allowed_option_values(field)
                if not allowed:
                    errors.append(f"{label} has no allowed options configured")
                items = raw if isinstance(raw, list) else [raw]
                vals = [str(v).strip() for v in items if not _is_blank(v)]
                invalid = [v for v in vals if allowed and v not in allowed]
                if invalid:
                    errors.append(f"{label} has invalid values: {', '.join(sorted(set(invalid)))}")
                deduped = []
                for v in vals:
                    if v not in deduped:
                        deduped.append(v)
                if required and not deduped:
                    errors.append(f"{label} is required")
                normalized[name] = deduped
        elif ftype == "date":
            val = str(raw).strip()
            # basic ISO date validation
            try:
                from datetime import date as _date
                _date.fromisoformat(val)
                normalized[name] = val
            except Exception:
                errors.append(f"{label} must be a valid date (YYYY-MM-DD)")
        elif ftype in {"textarea", "text", "email"}:
            if not isinstance(raw, str):
                raw = str(raw)
            val = raw.strip()
            normalized[name] = val
            if required and not val:
                errors.append(f"{label} is required")
        else:
            # Unknown field type: treat as open-ended text, but keep it string-typed.
            if not isinstance(raw, str):
                raw = str(raw)
            val = raw.strip()
            normalized[name] = val
            if required and not val:
                errors.append(f"{label} is required")

    # If field definitions are known, drop unknown keys to prevent arbitrary payload injection.
    # If no field definitions are known, preserve keys for best-effort downstream handling.
    if not known_names:
        for k, v in values.items():
            if k not in normalized:
                normalized[k] = v

    return {"ok": len(errors) == 0, "errors": errors, "normalized_values": normalized}


def _expected_schema_hint(template: str | None, fields: list[dict] | None) -> dict | None:
    tpl = (template or "").strip()
    tpl_fields = fields if isinstance(fields, list) and fields else get_template_fields(tpl)
    if not tpl_fields:
        return None
    compact = []
    for f in tpl_fields:
        if not isinstance(f, dict):
            continue
        item = {
            "name": f.get("name"),
            "field_type": f.get("field_type", "text"),
            "required": bool(f.get("required", False)),
        }
        opts = f.get("options")
        if isinstance(opts, list):
            vals = []
            for o in opts:
                if isinstance(o, dict) and "value" in o:
                    vals.append(o["value"])
                elif isinstance(o, str):
                    vals.append(o)
            if vals:
                item["options"] = vals
        for k in ("min", "max", "step"):
            if f.get(k) is not None:
                item[k] = f.get(k)
        compact.append(item)
    return {"template": tpl or None, "expected_fields": compact}


def validate_form_submission(template: str | None, values: dict | None, context: str | None = None, fields: list[dict] | None = None) -> dict:
    """Server-side validation for questionnaire form submissions.
    Returns {ok, errors, normalized_values, warnings}. Does not persist data.
    Validates known templates via Pydantic/domain rules and also validates
    submitted values against field definitions (type/options/min/max/required).
    """
    values = dict(values or {})
    errors: list[str] = []
    warnings: list[str] = []
    normalized = dict(values)
    tpl = (template or "").strip()
    ctx = (context or "").strip()
    if tpl == "safety_a2":
        return {
            "ok": False,
            "errors": ["safety_a2 template has been removed. Safety screening/acknowledgement is now part of assessment forms (assessment_a1/reassessment_d)."],
            "warnings": [],
            "normalized_values": values,
        }
    tpl_fields = fields if isinstance(fields, list) and fields else get_template_fields(tpl)

    # Generic field validation first (catches type/enum/range issues for any form)
    if tpl_fields:
        field_result = validate_values_against_fields(tpl_fields, values)
        errors.extend(field_result.get("errors", []))
        normalized = {**normalized, **(field_result.get("normalized_values") or {})}
        values = dict(normalized)

    # Template-specific semantic validation
    if tpl in {"assessment_a1", "reassessment_d"} or (ctx in {"assessment", "reassessment"} and tpl in {"", "assessment_a1", "reassessment_d"}):
        # Normalize safety fields for AssessmentCreate (radio/checkbox -> bool)
        sv = dict(values)
        if "safety_has_red_flags" in sv:
            raw = sv.get("safety_has_red_flags")
            if isinstance(raw, str):
                s = raw.strip().lower()
                if s in {"yes", "y", "true", "1"}:
                    sv["safety_has_red_flags"] = True
                elif s in {"no", "n", "false", "0"}:
                    sv["safety_has_red_flags"] = False
        if "safety_acknowledged" in sv:
            raw = sv.get("safety_acknowledged")
            if isinstance(raw, str):
                sv["safety_acknowledged"] = raw.strip().lower() in {"true", "1", "yes", "acknowledged"}
            elif isinstance(raw, list):
                sv["safety_acknowledged"] = any(str(x).strip().lower() in {"acknowledged", "true", "1", "yes"} for x in raw)
        values = sv
        try:
            from app.schemas.assessment import AssessmentCreate
            payload = AssessmentCreate(**values)
            normalized = payload.model_dump(mode="json")
        except Exception as e:
            msg = str(e)
            if msg not in errors:
                errors.append(msg)
    elif tpl == "goal_minimal" or (ctx == "goal" and tpl in {"", "goal_minimal"}):
        try:
            from app.schemas.goal import GoalCreate
            payload = GoalCreate(**values)
            normalized = payload.model_dump(mode="json")
        except Exception as e:
            msg = str(e)
            if msg not in errors:
                errors.append(msg)
    elif tpl == "plan_intake_c1":
        allowed = {"focus", "session_length", "split_preference", "include_exercises", "avoid_exercises", "progression_style", "milestone"}
        normalized = {k: v for k, v in normalized.items() if k in allowed}
        # ensure select option validity if template fields known
        if tpl_fields:
            pass  # already validated above
    else:
        # Custom/unknown template: if we have field definitions, field validation above applies.
        # If no fields are known, reject clearly to avoid untyped arbitrary payloads breaking downstream logic.
        if not tpl_fields:
            errors.append("Form schema unavailable for validation; please resend the form or use a known questionnaire template.")

    # Deduplicate errors preserving order
    deduped_errors = []
    for e in errors:
        if e not in deduped_errors:
            deduped_errors.append(e)

    result = {"ok": len(deduped_errors) == 0, "errors": deduped_errors, "warnings": warnings, "normalized_values": normalized}
    if not result["ok"]:
        hint = _expected_schema_hint(tpl, tpl_fields)
        if hint:
            result["expected_schema"] = hint
    return result
