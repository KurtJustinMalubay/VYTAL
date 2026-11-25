import random
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.workout import WorkoutPlan

ADJECTIVES = [
    "iron", "steel", "fire", "swift", "bold", "mighty", "rapid", "calm",
    "stone", "bright", "brave", "fierce", "silent", "golden", "wild", "keen",
]
ANIMALS = [
    "wolf", "eagle", "tiger", "hawk", "lion", "bear", "fox", "falcon",
    "panther", "shark", "cobra", "rhino", "bison", "orca", "raven", "puma",
]


async def generate_unique_plan_code(db: AsyncSession, user_id) -> str:
    for _ in range(50):
        code = f"{random.choice(ADJECTIVES)}_{random.choice(ANIMALS)}"
        result = await db.execute(
            select(WorkoutPlan.id).where(WorkoutPlan.user_id == user_id, WorkoutPlan.code == code)
        )
        if result.scalar_one_or_none() is None:
            return code
    # fallback deterministic-ish
    import uuid
    return f"plan_{uuid.uuid4().hex[:8]}"
