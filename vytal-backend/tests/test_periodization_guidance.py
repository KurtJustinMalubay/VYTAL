"""Lightweight regression guards for periodization guidance (spec-v4 / periodization-reference-plan.md).

These tests prevent drift between the canonical reference, system prompt, and key VYTAL constraints.
They do not replace representative live-provider scenario validation.
"""

from pathlib import Path

from app.agent.system_prompt import SYSTEM_PROMPT_TEMPLATE, build_system_prompt


REPO_ROOT = Path(__file__).resolve().parents[1]
REFERENCE_PATH = REPO_ROOT / "docs" / "periodization_reference.md"


def test_periodization_reference_doc_exists_and_has_core_sections():
    assert REFERENCE_PATH.exists(), "docs/periodization_reference.md is missing"
    text = REFERENCE_PATH.read_text(encoding="utf-8")

    required_sections = [
        "# VYTAL Periodization Reference",
        "## 1. Purpose & Scope",
        "## 2. Source & Synthesis Note",
        "## 3. VYTAL Planning Constraints",
        "## 4. Core Principles (VYTAL-adapted)",
        "## 5. Planning Horizons Mapped to VYTAL",
        "## 6. Phase Templates by Training Age & Goal",
        "## 7. Load & Progression Rules",
        "## 8. Session Design & Exercise Prescription",
        "## 9. Modality Guidance",
        "## 10. Goal-Based Periodization",
        "## 11. Safety, Pain/Injury, and Escalation",
        "## 12. Agent Implementation Checklist",
        "## 13. Glossary (VYTAL-aligned)",
    ]
    for section in required_sections:
        assert section in text, f"Missing section: {section}"

    # Source/citation hygiene: chapter-level attribution present, no obvious copy-paste markers.
    assert "Bompa & Haff" in text
    assert "5th ed." in text
    assert "Chapter-level" not in text or "Ch." in text  # allow either style, but citations must exist
    assert "Ch." in text


def test_periodization_reference_maps_vytal_constraints():
    text = REFERENCE_PATH.read_text(encoding="utf-8")
    required_terms = [
        "draft-first",
        "clone-first",
        "active/archived",
        "reps",
        "timed",
        "rep_failure",
        "timed_failure",
        "target_reps",
        "target_duration_seconds",
        "days_per_week",
        "safety_has_red_flags",
        "safety_acknowledged",
        "no guaranteed outcomes",
        "qualified healthcare professional",
    ]
    lower = text.lower()
    for term in required_terms:
        assert term.lower() in lower, f"Reference missing VYTAL constraint/term: {term}"


def test_system_prompt_has_compact_periodization_guidance_block():
    assert "<periodization_guidance>" in SYSTEM_PROMPT_TEMPLATE
    assert "</periodization_guidance>" in SYSTEM_PROMPT_TEMPLATE
    assert "docs/periodization_reference.md" in SYSTEM_PROMPT_TEMPLATE

    required_themes = [
        "draft-first",
        "clone-first",
        "active/archived",
        "reps",
        "timed",
        "rep_failure",
        "timed_failure",
        "conservative",
        "deload/recovery",
        "injury-aware",
        "qualified healthcare professional",
        "no guaranteed outcomes",
        "safety_has_red_flags",
    ]
    lower = SYSTEM_PROMPT_TEMPLATE.lower()
    for theme in required_themes:
        assert theme.lower() in lower, f"System prompt missing periodization theme: {theme}"


def test_build_system_prompt_includes_periodization_guidance():
    prompt = build_system_prompt({"name": "Test", "assessment": None})
    assert "<periodization_guidance>" in prompt
    assert "draft-first" in prompt.lower()
    assert "clone-first" in prompt.lower()


def test_system_prompt_has_mandatory_periodization_checklist_near_tool_rules():
    # Compact high-salience checklist should be inside/near tool rules, before full reference is the only place.
    tool_rules_idx = SYSTEM_PROMPT_TEMPLATE.index("<tool_use_rules>")
    guidance_idx = SYSTEM_PROMPT_TEMPLATE.index("<periodization_guidance>")
    checklist_idx = SYSTEM_PROMPT_TEMPLATE.index("<periodization_must_follow>")
    assert tool_rules_idx < checklist_idx < guidance_idx or tool_rules_idx <= checklist_idx < SYSTEM_PROMPT_TEMPLATE.index("</tool_use_rules>")
    # Checklist must be near tool rules (inside tool_use_rules block in our implementation)
    tool_rules_end = SYSTEM_PROMPT_TEMPLATE.index("</tool_use_rules>")
    assert tool_rules_idx < checklist_idx < tool_rules_end

    lower = SYSTEM_PROMPT_TEMPLATE.lower()
    for phrase in [
        "mandatory periodization checklist",
        "before drafting or revising any workout plan",
        "block focus/horizon",
        "conservative progression rule",
        "hard/easy distribution",
        "deload/unloading plan",
        "recoverable prescriptions",
        "no outcome guarantees",
    ]:
        assert phrase in lower, f"Missing checklist phrase: {phrase}"

    # Plan creation and modification rules must explicitly require checklist/rationale
    assert "apply the mandatory periodization checklist before drafting" in lower
    assert "apply the mandatory periodization checklist before finalizing edits" in lower
    assert "description must include periodization intent" in lower
    assert "briefly include periodization rationale" in lower


def test_system_prompt_has_section8_session_design_requirements():
    lower = SYSTEM_PROMPT_TEMPLATE.lower()
    for phrase in [
        "section 8",
        "warm-up/prep",
        "cool-down/downshift",
        "session ordering",
        "explicitly justify",
    ]:
        assert phrase in lower, f"Missing Section 8 prompt phrase: {phrase}"

    # Creation/modification/response format must reflect phase-aware session structure
    assert "session structure/ordering note" in lower
    assert "phase-aware summary" in lower
    assert "not only flat main exercises" in lower
    assert "preserve or improve section 8 session structure" in lower
    assert "do not remove warm-up/prep or cool-down/downshift without explicit rationale" in lower
    assert "warm-up/prep: ..." in lower or "warm-up/prep:" in lower
    assert "cool-down/downshift: ..." in lower or "cool-down/downshift:" in lower
