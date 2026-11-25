from app.agent.periodization_lint import format_section8_lint_warnings, lint_section8_session_structure


def _draft(days):
    return {"type": "workout_plan", "code": "abc123", "data": {"code": "abc123", "days": days}}


def test_section8_lint_warns_on_sparse_missing_warmup_cooldown():
    payload = _draft(
        [
            {
                "day_number": 1,
                "label": "Day 1",
                "routine_name": "Full Body",
                "exercises": [
                    {"name": "Push-up", "sets": 3, "target_reps": 10},
                    {"name": "Bodyweight Squat", "sets": 3, "target_reps": 12},
                ],
            }
        ]
    )
    warnings = lint_section8_session_structure(payload)
    codes = {w["code"] for w in warnings}
    assert "too_few_exercises" in codes
    assert "missing_warmup_cue" in codes
    assert "missing_cooldown_cue" in codes
    text = format_section8_lint_warnings(warnings)
    assert text is not None
    assert "warning-only" in text.lower()
    assert "explicit rationale" in text.lower()


def test_section8_lint_no_warning_when_basic_structure_present():
    payload = _draft(
        [
            {
                "day_number": 1,
                "label": "Day 1",
                "routine_name": "Full Body",
                "exercises": [
                    {"name": "Dynamic Warm-up / Mobility", "sets": 1, "target_duration_seconds": 300},
                    {"name": "Bodyweight Squat", "sets": 3, "target_reps": 10},
                    {"name": "Push-up", "sets": 3, "target_reps": 8},
                    {"name": "Breathing Cool-down Stretch", "sets": 1, "target_duration_seconds": 180},
                ],
            }
        ]
    )
    warnings = lint_section8_session_structure(payload)
    assert warnings == []
    assert format_section8_lint_warnings(warnings) is None


def test_section8_lint_is_warning_only_and_handles_bad_input():
    assert lint_section8_session_structure(None) == []
    assert lint_section8_session_structure({}) == []
    assert lint_section8_session_structure({"type": "workout_plan", "data": {"days": "bad"}}) == []
