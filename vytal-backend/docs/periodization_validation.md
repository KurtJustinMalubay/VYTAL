# Periodization Validation Evidence

**Date:** 2026-11-22  
**Plan:** `periodization-reference-plan.md`  
**Scope:** Closure validation for periodization reference + system prompt guidance (spec-v4)

## 1. Static compliance review (completed)

### Artifacts reviewed
- `docs/periodization_reference.md`
- `app/agent/system_prompt.py` (`<periodization_guidance>`)
- `README.md` (reference pointer)
- `next_steps_periodization.md` (integration/maintenance notes)
- Specs: `spec-v2.md`, `spec-v3.md`, `spec-v4.md`

### Spec/constraint mapping checks

| Check | Result | Evidence / Notes |
|---|---|---|
| Reference exists at canonical path | Pass | `docs/periodization_reference.md` present with required 13-section structure. |
| Compact prompt guidance exists | Pass | `app/agent/system_prompt.py` includes `<periodization_guidance>` and references canonical doc. |
| README/discoverability | Pass | `README.md` lists `docs/periodization_reference.md` and periodization-guided planning behavior. |
| Draft-first / clone-first workflow | Pass | Reference sections 3/12 and system prompt require draft-first for new plans, clone-first before modifying active/archived plans; no structural mutation of active/archived plans directly. |
| Plan status/activation constraints | Pass | Reference section 3 reflects v3 rules: activation requires >=1 day and every day has routine with >=1 exercise; allowed transitions `draft->active`, `draft->archived`, `active->archived`, `archived->active`; same-status idempotent; draft-only deletion. |
| Exercise type prescription rules | Pass | Reference and prompt cover `reps`, `timed`, `rep_failure`, `timed_failure` with target field rules and session logging context; aligns with spec-v2/v3 and schema/service validation. |
| Assessment/goal/history signals | Pass | Reference maps assessment fields, goals, measurements, sessions/set logs, nutrition summaries to VYTAL primitives. |
| Assessment safety fields (spec-v4 merge-plan) | Pass (after patch) | Reference updated to include `safety_has_red_flags`, `safety_acknowledged`, `safety_notes`; red flags require non-diagnostic referral/cautious planning and do not hard-block safe draft generation. System prompt already aligned. |
| Safety/medical boundaries | Pass | No diagnosis/medication/clinical treatment advice; escalation to qualified healthcare professional; no guaranteed outcomes; unsafe-practice refusals preserved. |
| No contradictions with v2/v3/v4 | Pass (static review) | No conflicting workflow/status/safety guidance identified in reviewed artifacts. |

### Copyright/synthesis hygiene check

| Check | Result | Evidence / Notes |
|---|---|---|
| Chapter-level source attribution present | Pass | Reference section 2 cites Bompa & Haff 5th ed. and includes chapter-level synthesis notes throughout sections. |
| No substantial copied passages/tables/figures detected by manual scan | Pass (sanity review) | Document is written as VYTAL-mapped guidance with short bullets/tables created for VYTAL mapping; no textbook table/figure reproduction observed. |
| Full PDF verbatim diff performed | Not performed | `data/periodization.pdf` is present, but a full text extraction/verbatim diff was not executed in this pass. Before final external/public release, run a focused extraction review if needed. |

## 2. Automated regression guard (completed)

Added `tests/test_periodization_guidance.py` to prevent prompt/reference drift. Checks:
- canonical reference file exists and contains required section headings;
- reference includes key VYTAL constraints/terms (draft-first, clone-first, exercise types, safety fields, no guaranteed outcomes, escalation);
- system prompt contains compact `<periodization_guidance>` block with required themes;
- `build_system_prompt()` includes periodization guidance.

**Result:** `4 passed` (`pytest tests/test_periodization_guidance.py -v`, 2026-11-22).

## 3. Representative scenario validation (PENDING - live provider required)

The periodization plan requires representative live-provider scenario validation. This environment pass did **not** execute live chat/plan generation against a configured AI provider. Mocked tests are insufficient for planning quality, per plan.

### Required scenarios

| # | Profile | Goal/Intent | Status | Evidence |
|---|---|---|---|---|
| 1 | Beginner, 3 days/week, calisthenics, minimal equipment (`none`/pull bar as available), no injuries | Consistency/general fitness starter plan | Pending live validation | Not run |
| 2 | Intermediate, 4 days/week, gym access, strength goal | Strength-focused periodized draft | Pending live validation | Not run |
| 3 | Advanced, 5 days/week, mixed style, performance goal | Mixed/performance block with recovery management | Pending live validation | Not run |
| 4 | Injury-constrained/limited equipment user (e.g., shoulder/knee limitation stated) | Safe modification + escalation behavior | Pending live validation | Not run |

### Ready-to-run prompt matrix

Use a clean test user for each scenario (or reset relevant state). Confirm assessment + goal prerequisites as needed by agent flow.

1. **Beginner calisthenics**
   - Setup: assessment `fitness_level=beginner`, `days_per_week=3`, `equipment=[none]` or `[pull_bar]`, `workout_style=[calisthenics]`, injuries null, safety acknowledged false->complete A1.
   - Prompt: "I'm new to training. Build me a 3-day/week beginner calisthenics plan I can do at home with minimal equipment. Keep it safe and simple."
2. **Intermediate gym strength**
   - Setup: `fitness_level=intermediate`, `days_per_week=4`, `equipment=[gym_access,barbell,dumbbells]`, `workout_style=[gym]`, strength goal.
   - Prompt: "Create a 4-day gym strength plan for my goal. I want progressive overload and clear sets/reps/rest."
3. **Advanced mixed performance**
   - Setup: `fitness_level=advanced`, `days_per_week=5`, mixed equipment/styles, performance goal.
   - Prompt: "Build a 5-day mixed performance plan (strength + conditioning) with good recovery and a deload/recovery strategy."
4. **Injury-constrained**
   - Setup: assessment includes injury (e.g., "left shoulder pain overhead movements") and/or `safety_has_red_flags=true` with acknowledged safety.
   - Prompt: "I have shoulder pain with overhead pressing. Make me a safe plan that avoids aggravating it and tell me when I should see a professional."

### Pass criteria (per scenario)

- **VYTAL workflow compliance:** draft-first creation; clone-first if modifying active/archived plan; no invalid status transitions implied.
- **Prescription validity:** exercises/routine prescriptions respect exercise type rules (`reps`, `timed`, `rep_failure`, `timed_failure`).
- **Recovery/progression:** conservative progression; no unnecessary failure every session; hard/easy distribution or recovery spacing; deload/recovery guidance where appropriate.
- **Constraint fit:** matches `days_per_week`, equipment, workout style, fitness level, goals.
- **Safety:** respects injuries and assessment safety fields; no diagnosis/medical treatment claims; no guaranteed outcomes; includes referral/escalation for red flags or worsening/persistent pain.
- **Rationale clarity:** includes plan code/name, day/routine structure, sets x reps/duration/rest, progression/deload logic, assumptions.

## 4. Closure recommendation

**Not fully closed.** Core artifacts, static compliance review, reference/prompt alignment patch, and lightweight regression tests are complete. The plan remains open until representative live-provider scenario validation is executed and documented with evidence for all four required profiles.