import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

import app.database as app_database
from app.config import settings
from app.core.error_handlers import register_exception_handlers
from app.routers import auth, assessments, exercises, routines, workout_plans, sessions, nutrition, measurements, goals, chat, reports

# Configure logging for app modules (especially agent loop/tools debug traces)
if settings.debug:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    logging.getLogger("app.agent").setLevel(logging.DEBUG)
else:
    # Keep agent traces available at INFO in non-debug too for easier prod diagnosis of tool issues.
    logging.getLogger("app.agent").setLevel(logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        yield
    finally:
        await app_database.engine.dispose()


app = FastAPI(title="VYTAL Backend", version="0.3.0", lifespan=lifespan)

def get_cors_origins(app_env: str, configured_origins: str) -> list[str]:
    origins = [origin.strip().rstrip("/") for origin in configured_origins.split(",") if origin.strip()]
    if "*" in origins:
        raise RuntimeError("CORS_ORIGINS must contain explicit origins, not '*'.")

    development_origins = [
        "http://127.0.0.1:8010",
        "http://localhost:8010",
        "http://127.0.0.1:8001",
        "http://localhost:8001",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:8080",
        "http://localhost:8080",
    ]
    if app_env.strip().lower() in {"development", "dev", "test"}:
        return [*development_origins, *origins]
    return origins


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(settings.app_env, settings.cors_origins),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

register_exception_handlers(app)

app.include_router(auth.router)
app.include_router(assessments.router)
app.include_router(exercises.router)
app.include_router(routines.router)
app.include_router(workout_plans.router)
app.include_router(sessions.router)
app.include_router(nutrition.router)
app.include_router(measurements.router)
app.include_router(goals.router)
app.include_router(chat.router)
app.include_router(reports.router)


@app.get("/health")
async def health():
    return {"status": "ok"}


frontend_dir = Path(__file__).resolve().parent.parent / "frontend"
if frontend_dir.exists():
    @app.get("/tester", include_in_schema=False)
    async def tester_redirect():
        return RedirectResponse(url="/tester/")

    app.mount("/tester", StaticFiles(directory=str(frontend_dir), html=True), name="tester")
