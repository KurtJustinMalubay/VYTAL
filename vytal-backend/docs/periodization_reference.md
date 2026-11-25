# VYTAL Periodization Reference

## 1. Purpose & Scope

This document synthesizes periodization and training-planning principles for VYTAL’s coaching agent and developers. It translates established training theory into guidance that can be applied using VYTAL’s existing data model, tools, and workflow constraints.

**Use this for**
- Building new workout plan drafts that fit a user’s assessment, goals, equipment, injuries, and recent training history.
- Sequencing routines, exercises, and progression across days/weeks in a way that is coherent and recoverable.
- Explaining plan rationale in concise, user-facing terms.

**This is not**
- Medical advice, diagnosis, rehabilitation prescription, or a substitute for qualified healthcare guidance.
- A reproduction of textbook content; it is an original synthesis adapted to general fitness and VYTAL’s implementation.
- A guarantee of outcomes (no promised timelines for fat loss, strength gain, or body composition changes).

## 2. Source & Synthesis Note

- **Primary source:** Tudor O. Bompa & G. Gregory Haff, *Periodization: Theory and Methodology of Training* (5th ed., Human Kinetics, 2009).
- **Synthesis approach:** Concepts were paraphrased and adapted from the source’s treatment of training principles, load variables, recovery, annual/cycle planning, workout design, and development of strength, endurance, and speed/agility (see chapter-level citations in sections below). No substantial passages, tables, or figures are reproduced.
- **Adaptation note:** The source includes athlete- and competition-focused periodization models. VYTAL guidance adapts these ideas for general fitness users while preserving core principles (individualization, progressive overload, variation, recovery, and specificity). Competition peaking/taper concepts are treated as optional goal-milestone preparation where relevant.

## 3. VYTAL Planning Constraints

All recommendations in this document must be implementable with VYTAL primitives and must respect current workflow/validation rules.

### Assessment inputs (from latest assessment / user context)
- `age`, `weight_kg`, `height_cm`
- `fitness_level`: `beginner` | `intermediate` | `advanced`
- `equipment`: available equipment list (e.g. `dumbbells`, `barbell`, `resistance_bands`, `gym_access`, `pull_bar`, `dip_bar`, `paralletes`, `gymnastic_rings`, `punching_bag`, `bike`, `none`)
- `workout_style`: user preferences/styles (e.g. `calisthenics`, `gym`, `cardio`, `parkour`, `cycling`, `martial_arts`)
- `injuries`: free-text limitations/considerations (nullable)
- `days_per_week`: planned training frequency
- `safety_has_red_flags`, `safety_acknowledged`, `safety_notes`: assessment-backed safety screening fields (use latest assessment; red flags require non-diagnostic referral/cautious planning, not hard-blocked safe draft generation)

### Exercise model
- **Exercise types:** `reps`, `timed`, `rep_failure`, `timed_failure`
- **Prescription fields (routine exercise):** `sets`, `target_reps`, `target_duration_seconds`, `rest_time_seconds`, `order`
- **Type-target rules (must be valid):**
  - `reps`: `target_reps` required (>=1), `target_duration_seconds` must be null
  - `timed`: `target_duration_seconds` required (>=1), `target_reps` must be null
  - `rep_failure`: both targets null (log actual reps; no target shown)
  - `timed_failure`: both targets null (log actual duration; user-adjustable)
- `sets` required (>=1). Keep `rest_time_seconds` reasonable (0–600s in schema; choose values appropriate to goal/intensity).

### Routine and plan model
- **Routine:** named container of ordered routine exercises.
- **Workout plan:** named plan with `code`, `status` (`draft` | `active` | `archived`), and days.
- **Plan day:** `day_number`, `label`, `routine_id`.
- **Workflow constraints:**
  - Create new plans as drafts; structural/content edits to active/archived plans must follow clone-first workflow.
  - Draft-only structural mutations apply to plan days in guarded flows; clone existing plan before modifying an active/archived plan.
  - Activation prerequisites (v3): plan must have >= 1 day and every day must reference a routine with >= 1 exercise.
  - Allowed status transitions (v3): `draft -> active`, `draft -> archived`, `active -> archived`, `archived -> active`; same-status updates are idempotent. Draft-only deletion applies.
- **Agent tool sequence:** create draft plan → create routines → search/add exercises → assign routines to plan days; for modifications, clone first, inspect draft, then edit.

### Feedback signals available in VYTAL
- **Goals:** `weight`, `strength`, `consistency`, `body_measure`, `nutrition` (with type-specific fields and progress semantics).
- **Measurements:** history by metric (e.g. weight, waist, chest, arms, body_fat, legs, calves, forearms) with metric-specific units.
- **Sessions/set logs:** recent workouts, completion/abandonment, actual reps/duration/weight logged by exercise type.
- **Nutrition summaries:** recent daily totals/macros and meal logs (estimated/manual context).

### Safety and coaching boundaries (must preserve)
- Personalize to assessment, injuries, equipment, goals, and history; avoid generic plans when user data is available.
- Do not diagnose conditions, prescribe medication, or provide clinical treatment advice. Refer medical concerns to a qualified professional.
- Respect injuries/limitations: avoid aggravating movements and offer substitutions/modifications.
- No guaranteed outcomes or timelines.
- Refuse unsafe practices: no sustained intake below 1200 kcal/day, no training to failure every session without recovery consideration, no rapid weight loss > 1 kg/week, no PEDs/unregulated supplement recommendations.
- Recalibrate unrealistic goals/timelines using user data and explain reasoning.

## 4. Core Principles (VYTAL-adapted)

*Source synthesis: Bompa & Haff, 5th ed., Ch. 1–2, 4–5.*

- **Individualization:** Plan around training age, fitness level, recovery capacity, schedule, equipment, preferences, and injury constraints—not around generic templates.
- **Specificity with transfer:** Prioritize exercises and progressions that match the user’s goal and movement demands, while maintaining enough general capacity (strength, aerobic base, mobility/stability, skill quality) to support progress.
- **Progressive overload:** Increase training stress gradually (volume, intensity/effort, density, complexity, or duration) so adaptation can occur without excessive fatigue or injury risk.
- **Variation (planned, not random):** Rotate loading emphasis, exercise selection, and session structure over time to sustain adaptation and reduce monotony/staleness.
- **Recovery and adaptation:** Training effects emerge when stress is balanced with recovery (sleep, nutrition, deloads, lighter days). Manage cumulative fatigue; do not equate constant exhaustion with progress.
- **Reversibility and continuity:** Long breaks reduce fitness; use manageable, repeatable plans and transition periods (lighter weeks) rather than abrupt stop-start cycles.
- **Fatigue management:** Alternate harder and easier sessions/days; monitor performance trends, soreness, missed sessions, and perceived strain to adjust load.

## 5. Planning Horizons Mapped to VYTAL

*Source synthesis: Bompa & Haff, 5th ed., Ch. 6, 8.*

VYTAL does not store first-class periodization entities (macrocycle/mesocycle/microcycle). Express planning horizons through plan structure, naming, descriptions, routine progression, and (when needed) cloned draft iterations.

| Horizon | Training concept | VYTAL mapping | Practical use |
|---|---|---|---|
| **Session** | Single workout bout | One routine execution/session (or a day’s routine in the plan) | Define exercise order, sets/targets/rest, and intent (technique, strength, conditioning, recovery) |
| **Microcycle** | Short training cycle (typically ~1 week) | Plan days within a week-like structure; distribution of hard/moderate/easy days | Match `days_per_week`, alternate stressors, include recovery spacing |
| **Mesocycle** | Block of several microcycles with a primary emphasis | A phase expressed in plan name/description and progressive routine prescriptions across a time block (often ~3–6 weeks, adjusted to user) | Focus one main adaptation at a time (base, strength, hypertrophy, endurance, skill) with planned progression and deload |
| **Macrocycle / program horizon** | Longer goal-oriented sequence of mesocycles | A sequence of related plans (or staged plan updates via clone-and-draft) toward a goal/milestone date | Progress from general preparation → more specific work → consolidation/taper-like reduction before a milestone (if applicable) → transition/recovery |

**Notes**
- For general fitness, prioritize simple, sustainable progressions over complex competition periodization.
- Use plan descriptions to state the current block focus, progression rule, and deload timing so future edits remain coherent.

## 6. Phase Templates by Training Age & Goal

*Source synthesis: Bompa & Haff, 5th ed., Ch. 1–2, 6, 10–12.*

Use the latest assessment, active goals, and recent history to choose a template. Keep phases flexible; adjust based on adherence and recovery.

### Beginner / low training age / low consistency
- **Primary aims:** build habit/consistency, learn technique, develop general capacity, tolerate training safely.
- **Structure:** 2–4 days/week (per availability), full-body or simple upper/lower splits; low-to-moderate session stress.
- **Progression:** small, regular increments (e.g. add reps, add a set on key lifts, modest duration increase, or slightly longer intervals) when technique and recovery are stable.
- **Variation/deload:** emphasize exercise consistency for skill learning; include lighter sessions/weeks as needed (especially after missed recovery or soreness accumulation).

### Intermediate
- **Primary aims:** progressive overload with clearer emphasis by block (strength, hypertrophy/muscle endurance, aerobic capacity, or mixed fitness).
- **Structure:** 3–5 days/week depending on goal and recovery; split routines by movement pattern or modality as appropriate.
- **Progression:** planned weekly progression within a mesocycle plus periodic variation in exercise selection/loading emphasis.
- **Deload:** include planned lighter weeks (commonly after several loading weeks) or reduce volume/intensity when fatigue accumulates.

### Advanced
- **Primary aims:** targeted adaptation with careful fatigue management; refine strengths/limiters relevant to goal.
- **Structure:** 4–6 days/week when appropriate; more specific sequencing (e.g. strength/power before conditioning in same session, harder-easier day alternation, block emphasis).
- **Variation:** use block or undulating emphasis (within VYTAL’s routine/plan structure) to manage staleness while preserving specificity.
- **Milestone prep (optional):** for a date-bound goal/event, use a short reduction in volume with maintained movement quality/intensity elements where appropriate (taper-like), followed by transition/recovery.

### General-fitness adaptation of classical phases
- **General preparation:** broaden capacity (movement quality, base strength/endurance, tolerance) with moderate loads and manageable volume.
- **Specific preparation/build:** shift toward goal-specific exercises, intensities, and session structures.
- **Realization/milestone block (optional):** consolidate performance for a specific target/test week; reduce fatigue while keeping key qualities sharp.
- **Transition/recovery:** reduce load/volume, maintain light activity as desired, address minor niggles (within scope), and prepare for the next block.

## 7. Load & Progression Rules

*Source synthesis: Bompa & Haff, 5th ed., Ch. 2, 4–6, 8, 10–12.*

### Volume–intensity relationship
- Volume and intensity are inversely constrained in practice: when intensity/effort or speed demand rises, total volume usually must be managed to preserve quality and recovery.
- Increase one primary variable at a time when possible (e.g. reps or sets or load/duration or density), especially for beginners.

### Progression guidance (conservative, individualized)
- **Strength-focused (`reps`):** progress by improving technique and rep quality first; then add small reps/sets/load over time as tolerated. Keep some reps in reserve most sessions; avoid routine failure training.
- **Endurance/conditioning (`timed`, timed intervals, steady work):** progress duration, total work, or density gradually; increase pace/intensity cautiously.
- **Failure-style prescriptions (`rep_failure`, `timed_failure`):** use sparingly and purposefully (not every exercise/session). Favor submaximal quality work for most users, especially beginners or those with limited recovery.

### Deload and unloading patterns
- Plan lighter sessions/weeks periodically to dissipate fatigue and support adaptation (common planning patterns include reducing volume and/or intensity after several loading weeks; exact timing should fit the user).
- Use unloading after unusually hard blocks, travel/life stress, or signs of accumulated fatigue.

### Recovery spacing and session stress
- Distribute hard sessions with easier or rest days between them when possible.
- Avoid stacking maximal-effort, high-impact, or high-fatigue sessions on consecutive days for most general-fitness users.
- Respect the system rule: do not recommend training to failure every session without recovery consideration.

### Adjustment triggers (reassess and modify the draft/next block)
- Repeated missed sessions or poor adherence (`consistency` issues)
- Persistent soreness, declining performance, or excessive fatigue
- Pain symptoms or injury flare-ups (modify and escalate to professional care when appropriate)
- Plateau in key metrics/sessions despite adequate recovery
- Goal or deadline changes (recalibrate targets/timeline conservatively)

## 8. Session Design & Exercise Prescription

*Source synthesis: Bompa & Haff, 5th ed., Ch. 4, 8–12.*

### Session ordering (general template; adapt to style and goal)
1. **Warm-up / preparation:** easy aerobic movement, joint prep, mobility, and ramp-up sets/drills relevant to the session.
2. **Skill / speed / power (if included):** perform first while fresh; low fatigue, high quality.
3. **Primary strength or main task:** compound or goal-priority work.
4. **Accessory / hypertrophy / stability:** supporting muscle groups, unilateral work, technique reinforcement.
5. **Conditioning / endurance (if included):** intervals or steady work based on goal and recovery budget.
6. **Cool-down / downshift:** light activity and easy mobility/breathing as appropriate.

Not every session needs every component; match the session to the day’s purpose and the user’s time/recovery.

### Prescription guidance by exercise type and goal
- **`reps` (strength/hypertrophy/control):**
  - Choose `target_reps` and `sets` that allow good form; rest longer for heavier/strength emphasis and shorter for endurance/hypertrophy emphasis (within safe, practical ranges).
  - Prefer stable technique and repeatable effort over maximal attempts for most users.
- **`timed` (intervals, holds, cardio, tempo efforts):**
  - Set `target_duration_seconds` appropriate to intensity; use rest to control session density.
  - Progress by duration, rounds/sets, or reduced rest before increasing intensity sharply.
- **`rep_failure` / `timed_failure`:**
  - Use selectively (e.g. occasional benchmark or specific calisthenics/endurance challenges). Leave targets null per VYTAL rules.
  - Avoid prescribing frequent failure work when recovery, technique, or injury risk is a concern.

### Practical defaults (starting points; adjust to individual)
- **Beginner strength emphasis:** ~2–4 sets of ~6–12 controlled reps for primary movements; moderate rest; prioritize technique.
- **Hypertrophy/general strength:** ~2–4 sets of ~8–15 reps for accessories; manage total weekly volume conservatively.
- **Timed conditioning:** short-to-moderate intervals or steady bouts scaled to current capacity; progress gradually.
- Always ensure prescriptions are valid for the selected exercise type and fit the user’s equipment and injury constraints.

### Exercise selection and substitutions
- Match exercises to available equipment and movement preferences (`workout_style`) while covering key patterns over the week (e.g. squat/knee-dominant, hinge/hip-dominant, push, pull, core, locomotion/conditioning as relevant).
- Substitute movements that provoke pain or conflict with stated injuries; reduce load/range/complexity as needed and recommend professional assessment for persistent or worsening symptoms.
- Use `search_exercises` to find compatible exercises before creating custom ones; create personal exercises only when necessary.

## 9. Modality Guidance

*Source synthesis: Bompa & Haff, 5th ed., Ch. 10–12.*

### Strength / hypertrophy
- Emphasize compound movements and progressive overload with adequate recovery.
- Sequence heavier/technical lifts earlier in the session; accessories afterward.
- Use planned variation in rep ranges, exercise selection, or loading emphasis across blocks to avoid stagnation.

### Endurance / conditioning
- Build an aerobic base appropriate to fitness level, then layer intensity carefully (tempo/interval elements) if aligned with goals and tolerance.
- Balance conditioning volume with strength/recovery demands, especially for mixed-goal users.

### Speed / agility / power (as applicable)
- Keep efforts high quality and low fatigue (full or adequate recovery between reps/sets as needed).
- Place speed/agility/power work early, after warm-up and before fatiguing strength or conditioning.
- For general users, use simple progressions (e.g. controlled accelerations, low-impact plyometric prep) only when appropriate and injury-safe.

### Mixed / hybrid plans (calisthenics, gym, cardio, martial arts, cycling)
- Prioritize the user’s primary goal while maintaining minimum effective doses for secondary qualities.
- Separate high-fatigue modalities across days when possible; manage weekly stress to protect consistency and recovery.
- Align session type and exercise choices with declared `workout_style` and available equipment.

## 10. Goal-Based Periodization

*Source synthesis: Bompa & Haff, 5th ed., Ch. 6–7; VYTAL goal semantics from specs.*

| Goal type | Planning focus | Progress signal in VYTAL (high level) | Periodization emphasis |
|---|---|---|---|
| `strength` | Improve performance on target movement/strength quality | Strength progress for specified exercise/target reps context | Progressive overload, adequate rest, technique quality, periodic deloads |
| `weight` | Support sustainable body-composition/weight trend with training adherence | Latest weight measurement trend context | Consistent training, recoverable volume, nutrition guidance within safety bounds (no extreme deficits) |
| `body_measure` | Change a tracked body measurement over time | Latest measurement for mapped metric/body part | Consistent stimulus, progressive training adherence, avoid overreaching; recalibrate expectations |
| `consistency` | Increase/maintain weekly workout adherence | Rolling weekly completed sessions | Realistic scheduling, manageable session duration/intensity, habit-first progression |
| `nutrition` | Support nutrition targets alongside training | Meal logs/summaries and nutrition goal context | Align training load with fueling/recovery; be transparent about macro estimates |

**Recalibration guidance**
- If a target or deadline appears unrealistic given assessment, history, or recent adherence, propose a more attainable target/timeline and explain using the user’s numbers.
- Keep recommendations process-focused (adherence, progressive training, recovery) rather than outcome-guaranteed.

## 11. Safety, Pain/Injury, and Escalation

*Source synthesis: Bompa & Haff, 5th ed., Ch. 5; VYTAL system safety rules.*

- **Injury-aware programming:** Review `injuries` and assessment safety fields before selecting exercises; avoid painful or contraindicated patterns and provide safer alternatives within scope.
- **Assessment red flags:** If `safety_has_red_flags=true` or the user reports acute/worsening red-flag symptoms, provide a clear non-diagnostic referral boundary, advise consulting a qualified healthcare professional, avoid unsafe/high-intensity prescriptions, and prefer safe modifications. Red flags do not hard-block cautious, safe draft planning.
- **Load management:** Progress gradually, include recovery, and avoid excessive failure/high-intensity density without preparation.
- **Pain vs. discomfort:** Normal training effort/discomfort is different from sharp, worsening, radiating, or persistent pain. If symptoms suggest injury or medical concern, stop aggravating activity recommendations and advise consultation with a qualified healthcare professional.
- **Scope boundary:** No diagnosis, no rehab protocols beyond general safe modification/substitution guidance, and no medication advice.
- **Unsafe requests:** Refuse recommendations that violate VYTAL safety rules (extreme restriction, rapid loss targets, PEDs/unregulated supplements, no-recovery failure training patterns).

## 12. Agent Implementation Checklist

*Source synthesis: VYTAL workflow/tooling + planning principles from Bompa & Haff, 5th ed., Ch. 6, 8–9.*

### Pre-plan (before drafting)
- Read user context (assessment, active plans/goals, recent sessions, recent nutrition) and fetch deeper history with read tools when needed.
- Identify constraints: `fitness_level`, `days_per_week`, `equipment`, `workout_style`, `injuries`, assessment safety fields (`safety_has_red_flags`, `safety_acknowledged`, `safety_notes`), goal type/deadline, recent adherence and recovery signals.
- Confirm prerequisites for drafting: latest assessment exists with `safety_acknowledged=true`; if red flags are present, plan conservatively and include non-diagnostic referral/caution.
- Decide a simple block focus (micro/mesocycle intent) and progression strategy that fits the user.

### Plan construction (draft-first workflow)
- **New plan:** `create_workout_plan_draft` → `create_routine` (per day) → `search_exercises` → `add_exercise_to_routine` → `assign_routine_to_plan_day`.
- **Modify existing plan:** `clone_workout_plan` first (never mutate active/archived plan structure), inspect cloned draft with `get_workout_plan`, then apply atomic edits.
- Ensure each day has a valid routine with >= 1 exercise before expecting activation; keep day labels/routine names clear.

### Prescription validation (before finalizing)
- Exercise type matches targets (`reps`, `timed`, `rep_failure`, `timed_failure` rules).
- `sets` and `rest_time_seconds` are present/reasonable; order is coherent (warm-up/skill/main/accessory/conditioning as applicable).
- Weekly distribution matches `days_per_week` and recovery needs; avoid unnecessary failure training and injury-aggravating selections.

### Communication (user-facing)
- Be concise and specific: reference plan codes, routine/day names, sets × reps/durations, and the key progression/deload logic.
- Explain why the plan fits the user’s assessment, goals, equipment, and limitations.
- State assumptions/estimates transparently (especially nutrition estimates) and tell the user to review/save the draft plan card.

## 13. Glossary (VYTAL-aligned)

- **Periodization:** Planned organization of training stress and recovery over time to improve performance/adaptation while managing fatigue. (Ch. 6)
- **Macrocycle:** Long-term training horizon oriented toward a major goal/milestone; in VYTAL, represented as a sequence of related plans/blocks. (Ch. 6)
- **Mesocycle:** A training block (several weeks/microcycles) with a primary emphasis; in VYTAL, expressed via plan naming/description and progressive prescriptions. (Ch. 6, 8)
- **Microcycle:** Short training cycle (often ~1 week) organizing sessions and recovery; in VYTAL, approximated by plan days/routine scheduling across the week. (Ch. 8)
- **Training session:** A single workout bout with specific objectives, sequencing, and load prescription. (Ch. 9)
- **Volume:** Total amount of work performed (e.g. sets/reps, duration, distance, frequency). (Ch. 4)
- **Intensity:** Qualitative demand of work (e.g. load, speed/power, effort, heart-rate/training zone context). (Ch. 4)
- **Density:** Distribution/frequency of work relative to time and rest (session frequency, work-rest structure). (Ch. 4)
- **Progressive overload:** Gradual increase in training demand to stimulate adaptation. (Ch. 2, 4)
- **Specificity:** Adaptations reflect the type of training performed; exercises and loads should match goals and demands. (Ch. 1–2, 10–12)
- **Recovery:** Processes and time that restore readiness and enable adaptation after training stress. (Ch. 5)
- **Deload / unloading:** Planned reduction in training stress (often volume and/or intensity) to dissipate fatigue. (Ch. 5–8)
- **Taper (general-fitness adaptation):** Short, goal-milestone reduction in fatigue while maintaining key qualities; used cautiously and only when relevant. (Ch. 7)
- **Supercompensation (conceptual):** Performance/readiness rebound that can occur when recovery follows an appropriate training stimulus. (Ch. 1, 5)
- **Preparedness/readiness:** The athlete’s current capacity to perform, influenced by fitness gains and accumulated fatigue. (Ch. 1, 5–7)
