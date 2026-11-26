# VYTAL

## Run locally

The frontend and API run as separate processes. Install Node.js 20.9+ and pnpm 12.3.4+, plus Python 3.11+.

### 1. Create local environment files

From the repository root in PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
if (-not (Test-Path vytal-backend\.env)) { Copy-Item vytal-backend\.env.example vytal-backend\.env }
```

The commands create each file only if it does not already exist. The root `.env` is for the Next.js frontend; it sets `NEXT_PUBLIC_API_URL` to the local API. `vytal-backend\.env` is for FastAPI and is read when you run commands from the `vytal-backend` directory. Both `.env` files are ignored by Git; edit them locally, not the tracked `.env.example` templates.

In `vytal-backend\.env`, replace `JWT_SECRET_KEY` with a unique random value of at least 32 characters. Generate one with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

The example uses a local SQLite database, so no database setup is needed for development. Add your AI provider key to `vytal-backend\.env` if you want to use live AI chat.

### 2. Start the backend

Open a terminal at the repository root and run:

```powershell
Set-Location vytal-backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8010
```

Keep this terminal open. Check that the API is running at [http://127.0.0.1:8010/health](http://127.0.0.1:8010/health); the response should be `{"status":"ok"}`.

### 3. Start the frontend

Open a second terminal at the repository root:

```powershell
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). If `pnpm` is not installed, install the version used by this project with `npm install --global pnpm@12.3.4`. If you change the API URL in the root `.env`, restart the frontend dev server.

## Deployment

The Next.js frontend and FastAPI backend are separate services. Deploy the frontend to Vercel and deploy `vytal-backend/` to a Python ASGI host with a persistent PostgreSQL database; the Vercel frontend deployment does not deploy this API.

### Configure the frontend on Vercel

1. Import or link this GitHub repository in Vercel. GitHub provides the source and triggers deployments; it is not where Vercel reads app environment variables.
2. In the Vercel project, open **Settings → Environment Variables** and add:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_API_URL` | The deployed backend origin, such as `https://api.example.com` (no trailing slash or `/api` path) |

3. Select the appropriate Production, Preview, and Development environments, save, then redeploy. This value is public in the browser bundle; never put backend secrets in a `NEXT_PUBLIC_` variable.

For GitHub Actions workflows that need secrets (for example, to deploy the backend), add them separately under **GitHub repository → Settings → Secrets and variables → Actions**. There is no GitHub Actions deployment workflow in this repository by default.

### Configure the backend

Set these on the backend host, not in Vercel's frontend variables:

- `DATABASE_URL`: a managed PostgreSQL URL supported by the backend (production SQLite is not suitable for persistent app data).
- `JWT_SECRET_KEY`: a unique random secret of at least 32 characters.
- `APP_ENV=production` and `DEBUG=false`.
- `CORS_ORIGINS`: comma-separated, exact browser origins for the Vercel production URL and any custom domain, for example `https://vytal.vercel.app,https://app.example.com`. Do not include paths or a trailing slash.
- The AI provider key and settings from `vytal-backend/.env.example` if AI chat is needed.

Apply database migrations with `alembic upgrade head` from a trusted environment before serving traffic. Confirm the deployed API responds with `{"status":"ok"}` at `/health`, then verify the frontend can make requests to it. Local frontend development defaults to `http://127.0.0.1:8010`; run the backend on that port with `uvicorn app.main:app --reload --port 8010` from `vytal-backend/`.

## Onboarding questionnaire

- Add or edit questions in `lib/onboarding-questions.ts`. Questions are rendered in array order, and each question needs an `id`, `step`, `title`, `subtitle`, and `type`.
- Supported types are `single-select`, `multi-select`, `text`, `number`, `composite`, and `consent`.
- Progress is calculated as `completed index / total question count`, rounded to a percentage. It advances when the user presses Continue and resets to 100% on the final loading screen.
- Validation helpers live in `lib/onboarding-validation.ts`.
- The assessment is saved to `sessionStorage` under `vytal-onboarding`.
- Replace `submitAssessment()` in `components/onboarding-questionnaire.tsx` with the real assessment submission/API call.
- Replace `onAssessmentReady()` in the same file with the AI-generated follow-up-questions flow. The placeholder timer calls it after approximately 3 seconds.
