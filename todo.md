# VYTAL Frontend / Backend Completion Handoff

## Mission

Finish connecting the existing Next.js frontend to the VYTAL FastAPI backend so signup, onboarding, dashboard data, workouts, nutrition, progress, and coaching work reliably. Make frontend changes as needed, but **do not modify backend application code, schemas, migrations, or backend `.env` files**. Treat the backend API and its OpenAPI docs as the contract.

Do the work in this checkout, preserve the current uncommitted work, and implement/verify the tasks below rather than returning only another plan.

## Non-negotiable constraints

- Do not edit any file under `vytal-backend/`. Read it and `/docs` read-only to understand the API.
- Do not reset, revert, overwrite, or stage unrelated user changes. `vytal-backend/` is user-provided and currently untracked; never add its contents to a frontend commit.
- Never print, paste, commit, or expose API keys, database URLs, JWT secrets, or other `.env` values. Do not move secrets into source code.
- Use **Gemini only** for AI. Do not switch to `openai_compat` or another provider as a fallback.
- Do not create a real account or write test data to the configured database without the user's approval. Use mocked API calls or an isolated temporary test database for end-to-end tests, and clean up only the exact temporary files created by the test.
- Surface API errors in the UI. Do not make a failed request look successful or silently drop user answers.

## Current state and important findings

- Frontend: Next.js 16.4.3, package manager declared as `pnpm@12.3.4`. Scripts in `package.json` are `dev`, `build`, and `start`; there is no frontend test script.
- Local frontend is available at `http://127.0.0.1:3000`; VYTAL backend has been running at `http://127.0.0.1:8010`. Port 8000 was serving an unrelated app during earlier work; verify before using it.
- The browser was left on the explicitly labeled local demo dashboard. Demo values are sample-only and are not backend data.
- Existing local work is uncommitted. Inspect `git status` before editing. Files already changed/added include:
  - `components/vytal-app.tsx`
  - `components/vytal-connected-dashboard.tsx`
  - `components/onboarding-questionnaire.tsx`
  - `lib/vytal-api.ts`
  - `lib/onboarding-questions.ts`
  - `app/globals.css`
  - `public/images/`
  - user-provided `vytal-backend/` (untracked; do not stage)
- A signup blocker was fixed in `lib/vytal-api.ts`: onboarding returns capitalized `"No"` / `"Yes"` but assessment mapping previously expected lowercase. Normalize the response before validation/mapping. Focused mapping checks now cover both answers.
- Assessment payload validation is done before account creation so invalid answers do not create an account that cannot finish setup. Height in feet/inches is converted to centimeters; weight in pounds is converted to kilograms.
- No real account has been created and no authenticated workflow has been verified against the configured database. Verify with a mock or isolated temporary database before asking the user to try signup.
- The backend test suite previously passed: **185 passed**. Frontend TypeScript check passed. The production build compiles and succeeds after retrying past the Next.js advisory notice.
- Next.js 16.4.3 reports a security advisory. An existing `KurtJustinMalubay/VYTAL` PR #2 already upgrades Next.js to 16.4.6 in a separate worktree. Do not create a duplicate upgrade/PR; coordinate with the user about that existing PR separately.

## Gemini configuration - verify, do not assume

The user explicitly requested Gemini. Keep the provider set to Gemini for all backend chat/AI calls.

- Current model configured in the inspected root `.env` and `vytal-backend/.env`: `gemini-3.5-flash-lite`.
- A minimal Gemini request using the available key successfully returned a response with `gemini-3.5-flash-lite`.
- **Configuration discrepancy observed:** the root project `.env` has a non-empty `GEMINI_API_KEY`, while `vytal-backend/.env` did not have that key at the last check. The running backend was started with `AI_PROVIDER=gemini` and the key passed into that process from the root `.env`; neither `.env` file was modified. Do not print or copy the key. If the backend is restarted, ensure the key is injected into the backend process securely. If the user's environment has changed, verify presence without displaying the value.
- Do not silently use the backend's old/default model fallbacks if they fail. An attempted request to `gemini-2.5-flash` returned a model-unavailable response for this key, and `gemini-3.8-flash` returned temporary 503/high-demand. The configured `gemini-3.5-flash-lite` worked; retain it unless a new model is tested successfully.
- Gemini is used by the backend's `/chat` flow; the frontend should call the backend and must not contain a Gemini key or call Gemini directly.
- The current dev API client defaults to port 8010. Production requires `NEXT_PUBLIC_API_URL` to point to the deployed VYTAL API.

## Work plan

### 1. Preserve and inspect the existing implementation

- [ ] Run `git status --short` and inspect diffs before touching files. Keep the current landing, responsive section, demo, and backend-integration changes.
- [ ] Confirm `vytal-backend/` remains unchanged and is excluded from frontend staging/commits.
- [ ] Read `lib/vytal-api.ts`, `components/vytal-app.tsx`, `components/vytal-connected-dashboard.tsx`, and the backend OpenAPI docs/source schemas read-only.
- [ ] Reconfirm the active frontend and backend ports, API health, and CORS. Use port 8010 for the local VYTAL backend unless the user changes it.

### 2. Finish and verify signup/onboarding

- [ ] Keep signup, login, and demo paths separate: signup collects onboarding and creates a real account; login authenticates an existing account; demo uses only local sample data and never grants API access.
- [ ] Confirm the registration flow sends the backend's exact `RegisterRequest` fields (`email`, `password`, `name`) and uses the returned token for `/auth/login`, `/assessments`, and `/auth/me`.
- [ ] Verify all assessment-required fields are mapped to the backend schema: age, kilograms, centimeters, fitness level, equipment, workout style, days per week, safety flag, acknowledged consent, and optional injury/safety notes.
- [ ] Test `"No"` and `"Yes"` safety answers, both height units, both weight units, invalid/missing safety answers, age/height/weight bounds, and missing survey fields. Invalid assessment data must be rejected before `/auth/register`.
- [ ] Check the partial-failure UX: if account creation succeeds but a later setup request fails, tell the user clearly and allow them to sign in/recover; never claim setup completed.
- [ ] Exercise the complete register -> login -> assessment -> `/auth/me` flow with mocked HTTP or a temporary isolated database. Do not use the configured user database without permission.
- [ ] The questionnaire has 31 steps. The local demo is the immediate preview path; do not bypass the backend's required assessment for actual accounts.
- [ ] Audit survey answers not represented in `AssessmentCreate` (diet preferences, meal patterns, schedule, optional measurements, target metric, etc.). Do not invent backend fields or modify the backend. Persist only answers that map unambiguously to existing endpoints; otherwise preserve them locally with a clear disclosure or tell the user which answers are not saved.

### 3. Complete backend-connected app flows

Use the live `/docs` OpenAPI schema and backend router/schemas as the source of truth. Check HTTP method, route, auth header, payload names, response wrapper, pagination, units, and errors for each flow:

- [ ] Session restoration via `sessionStorage` + `/auth/me`; expired-token handling; logout via `/auth/logout`; clear local state on logout.
- [ ] Today/dashboard: reports and daily nutrition summary; empty/loading/error states.
- [ ] Train: plans and exercise library; activate/delete draft; start/resume session; do not mutate a plan outside backend-supported status rules.
- [ ] Workout session: log valid reps/duration/weight, advance sets, complete or abandon, resume active session. Handle empty routines and request failures.
- [ ] Eat: date-specific meal list and summary; create/delete meal using backend macro names and valid date/time values.
- [ ] Progress: reports, goals and measurements; validate goal types/required fields; convert units to backend-required `kg`/`cm`; create/update/log data and refresh after mutations.
- [ ] Coach: `/chat/history` and `/chat` SSE; parse `token`, `draft`, `form`, and `done` events; submit form cards; activate/discard drafts; display Gemini/API errors without swallowing them.
- [ ] Ensure every data view uses the real API for authenticated users. Do not render demo placeholder/sample data as if it were the signed-in user's backend data.
- [ ] Keep the local demo visibly labeled and isolated; all API actions requiring a real account must either be disabled with explanation or show a clear demo-only message.

### 4. Gemini/runtime verification

- [ ] Ensure the backend process has `AI_PROVIDER=gemini`, `AI_MODEL=gemini-3.5-flash-lite`, and a securely supplied non-empty `GEMINI_API_KEY`.
- [ ] Never switch to OpenAI-compatible settings to make startup/chat appear to work. Do not edit backend code or persist a secret into a tracked file.
- [ ] Verify backend logs/configuration report Gemini selected and key present without logging the key itself.
- [ ] Verify a minimal Gemini request and an authenticated `/chat` request in an isolated test account/database. Check errors for quota, availability, model, and key problems.
- [ ] If the required backend `.env` key is absent, use the existing secure environment mechanism or ask the user to correct it; do not copy/print the root key.

### 5. Production/API configuration

- [ ] Confirm `NEXT_PUBLIC_API_URL` is set for production builds/deployments; do not depend on the development-only default `127.0.0.1:8010` in production.
- [ ] Confirm backend CORS permits the actual frontend origin; do not broaden CORS unnecessarily.
- [ ] Check that no API key or private backend configuration is bundled into client-side code.

### 6. Validation and handoff

- [ ] Run `npx tsc --noEmit --incremental false`.
- [ ] Run `git diff --check`.
- [ ] Run `npm run build` (or `pnpm run build` if pnpm is available). Next.js may stop once to show the known 16.4.3 security advisory; retry the same build command once as instructed.
- [ ] Run the backend suite read-only if useful: from `vytal-backend/`, use its existing `.venv` and `pytest tests/ -v`; do not change backend files. Avoid running tests against the configured production/user database.
- [ ] Browser-smoke signup/login/demo/dashboard navigation and responsive behavior. Use mocked/isolated credentials only; never create a persistent user in the configured database without permission.
- [ ] Verify there are no frontend console errors, failed API calls, broken image assets, or silent fallback states.
- [ ] Report what works, exact tests run/results, remaining limitations, Gemini runtime/model status, and that no backend code or secrets were changed.
