"""Warning-only Section 8 (session design) lint for workout plan drafts.

Heuristics are conservative and never block plan creation. They help the agent
self-correct obvious session-structure omissions before final response.
"""

from __future__ import annotations

from typing import Any

WARMUP_KEYWORDS = (
    "warm up",
    "warm-up",
    "warmup",
    "mobility",
    "prep",
    "ramp",
    "activation",
    "dynamic",
)

COOLDOWN_KEYWORDS = (
    "cool down",
    "cool-down",
    "cooldown",
    "stretch",
    "mobility",
    "breathing",
    "downshift",
    "recovery",
)

MAIN_WORK_KEYWORDS = (
    "squat",
    "deadlift",
    "press",
    "row",
    "pull",
    "push",
    "lunge",
    "hinge",
    "carry",
    "plank",
    "run",
    "bike",
    "jump",
    "swing",
    "clean",
    "snatch",
    "curl",
    "extension",
    "raise",
    "dip",
    "step",
    "walk",
    "jog",
    "interval",
    "circuit",
    "hold",
)


def _name(ex: dict[str, Any]) -> str:
    return str(ex.get("name") or "").lower().strip()


def _has_any_keyword(name: str, keywords: tuple[str, ...]) -> bool:
    return any(k in name for k in keywords)


def lint_section8_session_structure(draft_payload: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Return warning-only findings for obvious Section 8 structure misses."""
    if not isinstance(draft_payload, dict):
        return []
    data = draft_payload.get("data")
    if not isinstance(data, dict):
        return []
    days = data.get("days")
    if not isinstance(days, list):
        return []

    warnings: list[dict[str, Any]] = []
    for day in days:
        if not isinstance(day, dict):
            continue
        label = str(day.get("label") or f"Day {day.get('day_number', '?')}")
        routine = str(day.get("routine_name") or "Routine")
        exercises = day.get("exercises")
        if not isinstance(exercises, list):
            exercises = []
        names = [_name(ex) for ex in exercises if isinstance(ex, dict)]
        total = len(names)

        if total < 3:
            warnings.append(
                {
                    "day": label,
                    "routine": routine,
                    "code": "too_few_exercises",
                    "message": (
                        f"{label} / {routine}: only {total} exercise item(s). "
                        "A full session should usually include warm-up/prep, main work, and cool-down/downshift "
                        "(or explicitly justify omissions)."
                    ),
                }
            )

        has_warmup = any(_has_any_keyword(n, WARMUP_KEYWORDS) for n in names)
        has_cooldown = any(_has_any_keyword(n, COOLDOWN_KEYWORDS) for n in names)
        has_main = any(_has_any_keyword(n, MAIN_WORK_KEYWORDS) for n in names)

        # Conservative fallback: if there are exercises and neither warmup/cooldown cues found,
        # treat middle/unspecified items as possible main work, but still warn on missing phase cues.
        if total > 0 and not has_main:
            # If exercises exist but none match main keywords, avoid false confidence; warn softly.
            warnings.append(
                {
                    "day": label,
                    "routine": routine,
                    "code": "main_work_unclear",
                    "message": (
                        f"{label} / {routine}: main/primary work cues are unclear. "
                        "Ensure Section 8 ordering includes a clear primary/main task when applicable."
                    ),
                }
            )

        if total > 0 and not has_warmup:
            warnings.append(
                {
                    "day": label,
                    "routine": routine,
                    "code": "missing_warmup_cue",
                    "message": (
                        f"{label} / {routine}: no obvious warm-up/prep cue found. "
                        "Include warm-up/prep by default or explicitly justify omission."
                    ),
                }
            )

        if total > 0 and not has_cooldown:
            warnings.append(
                {
                    "day": label,
                    "routine": routine,
                    "code": "missing_cooldown_cue",
                    "message": (
                        f"{label} / {routine}: no obvious cool-down/downshift cue found. "
                        "Include cool-down/downshift by default or explicitly justify omission."
                    ),
                }
            )

    return warnings


def format_section8_lint_warnings(warnings: list[dict[str, Any]]) -> str | None:
    if not warnings:
        return None
    lines = [
        "INTERNAL Section 8 session-structure lint warnings (warning-only, do not block):",
        "Review the draft and self-correct before final response when feasible. "
        "If an omission is intentional, state explicit rationale in plan description and user summary.",
    ]
    for w in warnings:
        lines.append(f"- {w.get('message')}")
    return "\n".join(lines)
