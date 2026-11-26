# VYTAL Backend

AI-powered personal fitness companion backend (FastAPI). VYTAL exposes a REST API and an agentic chat experience that can read/write a user’s fitness data (assessments, workouts, nutrition, goals, measurements) with guardrails and draft-first workout planning.

- **Base spec (implemented baseline):** `spec-v2.md`
- **Delta + decisions (v3):** `spec-v3.md` (authoritative for v3 changes; some items implemented, some rollout in progress)
- **Delta (v4, in progress):** `spec-v4.md` (periodization reference integration + chat-first questionnaire with manual UI parity)
- **Planning references:** `docs/periodization_reference.md`, `questionnaire_grounded.md` (draft `questionnaire.md` superseded)

## What it does

- JWT-authenticated REST API for fitness workflows (assessments, exercises, routines, workout plans/sessions, nutrition, measurements, goals, reports)
- Agentic chat (`POST /chat`) with SSE streaming (`token`, optional `draft`, optional `form`, `done`), tool-calling, mention support (`@plan_code`), and conversation compaction
- Dual onboarding/data-entry mode: **Chat guided** (questionnaire form cards, assessment safety fields included in A1/reassessment, submit-back-to-agent before DB persistence) and **Manual UI** (Assessment/Goal tabs/forms submit directly to DB via REST, no AI involvement)
- Draft-first workout plan edits: AI creates/clones plans as drafts; users save/discard via REST (active/archived plans are protected by workflow rules)
- Periodization-guided planning: agent follows compact rules distilled from `docs/periodization_reference.md` (canonical reference)

## Key features

- **Auth:** register/login/logout/me (JWT)
- **Assessments:** create/list/latest (immutable history)
- **Exercises:** searchable library + user/agent-created personal exercises (visibility/scoping and validation rules evolving per v3)
- **Workout plans:** draft/active/archived lifecycle, clone-as-deep-copy, day/routine assignment flows
- **Workout sessions:** start/resume/log sets/complete or abandon
- **Nutrition:** meal logs + summaries
- **Goals & measurements:** tracking with computed progress in reports/agent context flows
- **Reports:** `GET /reports/generate` JSON snapshot for review/export workflows

## Tech stack

| Layer | Choice |
|---|---|
| Framework | FastAPI (Python) |
| ORM / DB | SQLAlchemy (async) + Alembic migrations |
| Local dev/test DB | SQLite via `aiosqlite` (default) |
| Prod DB | PostgreSQL (e.g. Supabase) via `asyncpg` |
| Auth | JWT (Bearer token) |
| AI | OpenAI-compatible client (configurable provider/base URL/model) |
| Realtime/streaming | SSE (`text/event-stream`) for chat |

## Prerequisites

- Python 3.11+ (recommended)
- (Optional) PostgreSQL/Supabase for production-like runs
- AI provider credentials if you want live agent chat (tests mock AI)

## Quick start (local dev, SQLite)

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements-dev.txt
copy .env.example .env  # Windows
# cp .env.example .env  # macOS/Linux
```

Defaults target local SQLite: `sqlite+aiosqlite:///./vytal.db`.

Run the API:

```bash
uvicorn app.main:app --reload --port 8010
```

- Health: `GET /health`
- Interactive API docs (FastAPI): typically `http://127.0.0.1:8010/docs`

## Environment variables

Configure via `.env` (see `.env.example`). Common variables include:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Main DB URL (SQLite async for local, Postgres `postgresql+asyncpg://...` for prod) |
| `TEST_DATABASE_URL` | Test DB URL (defaults to SQLite async in test setup) |
| `JWT_SECRET_KEY` | **Required.** JWT signing secret (must be set; v3 enforces strong non-placeholder secrets in validated settings) |
| `CORS_ORIGINS` | Comma-separated exact frontend origins allowed to call the API; configure the Vercel production/custom domains here |
| `AIKILAB_API_KEY` / `AIKILAB_BASE_URL` / model settings | AI provider configuration for live chat/agent features (as used by the app config) |

Notes:
- All protected endpoints require `Authorization: Bearer <jwt>` (except auth + `/health`).
- Chat requires valid AI provider configuration for live responses; automated tests mock the AI client.
- Localhost CORS origins are enabled only in development/test. Production deployments must set `CORS_ORIGINS` to explicit origins without paths or trailing slashes; `*` is rejected.

## Database migrations (Alembic)

```bash
alembic upgrade head
```

- Local dev: applies to the configured SQLite DB.
- Postgres/Supabase (prod): set `DATABASE_URL` to your Postgres URL (asyncpg) with required SSL/settings, then run `alembic upgrade head` from a trusted environment/CI.
- Create migrations during development:
  ```bash
  alembic revision --autogenerate -m "describe change"
  ```
  Review generated migrations for cross-DB compatibility.

## Seed verified exercises (idempotent)

```bash
python -m app.seed_exercises
```

Seeds a baseline set of verified/official exercises. Safe to re-run (skips existing by name). User/agent-created exercises follow the app’s current v3 exercise rules (see `spec-v3.md`).

## Run tests

```bash
pytest tests/ -v
# coverage:
# pytest tests/ --cov=app --cov-report=term-missing
```

Tests default to SQLite async via `TEST_DATABASE_URL`. For production confidence, also validate migrations and key flows against real Postgres/Supabase.

## API & specs

- `spec-v2.md` — full backend specification (baseline)
- `spec-v3.md` — delta/spec decisions and implementation status notes (v3)
- `spec-v4.md` — delta for periodization + chat questionnaire (in progress)
- `docs/periodization_reference.md` — canonical periodization/planning reference
- `questionnaire_grounded.md` — grounded questionnaire contexts A-D (supersedes `questionnaire.md`)
- FastAPI interactive docs: `/docs` when the server is running

## Project structure (high level)

```
app/
  routers/        # HTTP layer (FastAPI routers)
  services/       # business logic
  models/         # SQLAlchemy models
  schemas/        # Pydantic schemas
  agent/          # agent loop, tools, context, prompts
  core/           # security, exceptions, handlers, config helpers
alembic/          # migrations
tests/            # pytest suite
frontend/         # minimal manual tester UI (served at /tester)
```

Layering rule: `router -> service -> (models / agent tools)`. Agent tools are invoked by the agent executor (not directly by routers/services as a general pattern).

## Frontend tester (manual smoke testing)

A minimal static tester UI is included in `frontend/` and served by FastAPI for same-origin use.

- URL: `http://127.0.0.1:8000/tester/` (or `/tester`)
- Useful for auth, CRUD flows, reports, and chat SSE streaming (`POST /chat`) with draft and questionnaire form cards
- Manual Assessment/Goal tabs remain and submit directly to DB via REST (no AI); Chat tab supports guided onboarding/questionnaire form cards
- If the server was running before recent changes, restart/reload it
- Dev CORS is enabled for common localhost origins for alternate hosting during development

## Notes (current behavior highlights)

- **Chat SSE:** `POST /chat` streams `token`, optional `draft`, optional `form`, then `done`. `form_submission` can be sent back in `POST /chat` for questionnaire form-card replies.
- **Dual mode:** Manual Assessment/Goal tabs write directly to DB via REST; chat questionnaire form submissions are validated by agent and persisted through validated tool/service paths.
- **Assessment-backed safety:** Safety screening/acknowledgement is captured in Assessment (`safety_has_red_flags`, `safety_acknowledged`, `safety_notes`). Red flags trigger non-diagnostic referral/cautious planning; they do not hard-block safe draft generation. No standalone `safety_a2` chat gate.
- **Workout plans:** clones are deep copies; drafts must be saved/discarded explicitly. AI/tools follow non-destructive rules (no direct edits to active/archived plans in guarded flows).
- **Security/workflow hardening:** v3 introduces/rolls out stricter validation, exercise library scoping rules, JWT/revocation/rate-limit work in progress, and other guardrails—see `spec-v3.md` for the latest status.
- **Data scoping:** `user_id` is derived server-side from JWT; user data is scoped per authenticated user.

## Contributing

Contributions are welcome. Please open an issue or pull request with a clear description of the change and testing performed. (A formal `CONTRIBUTING.md` may be added later.)

## License

TBD
