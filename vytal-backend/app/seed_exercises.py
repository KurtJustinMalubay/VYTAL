"""Seed verified exercises into the database.

Idempotent: skips exercises that already exist by name (case-insensitive).
Run: python -m app.seed_exercises
"""

import asyncio

from sqlalchemy import select

from app.database import AsyncSessionLocal, Base, engine
import app.models  # noqa: F401 - register models
from app.models.exercise import Exercise

VERIFIED_EXERCISES = [
    # Chest
    {"name": "Push-up", "muscle_groups": ["chest", "triceps", "shoulders"], "equipment_required": ["none"], "exercise_type": "reps", "notes": "Keep body straight from head to heels."},
    {"name": "Incline Push-up", "muscle_groups": ["chest", "triceps", "shoulders"], "equipment_required": ["none"], "exercise_type": "reps", "notes": "Hands elevated on a bench or box."},
    {"name": "Diamond Push-up", "muscle_groups": ["chest", "triceps"], "equipment_required": ["none"], "exercise_type": "reps", "notes": "Hands close together under chest."},
    {"name": "Dumbbell Bench Press", "muscle_groups": ["chest", "triceps", "shoulders"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Barbell Bench Press", "muscle_groups": ["chest", "triceps", "shoulders"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": None},
    # Back
    {"name": "Pull-up", "muscle_groups": ["back", "biceps"], "equipment_required": ["pull_bar"], "exercise_type": "reps", "notes": "Full hang to chin over bar."},
    {"name": "Chin-up", "muscle_groups": ["back", "biceps"], "equipment_required": ["pull_bar"], "exercise_type": "reps", "notes": "Supinated grip."},
    {"name": "Inverted Row", "muscle_groups": ["back", "biceps"], "equipment_required": ["pull_bar"], "exercise_type": "reps", "notes": "Body horizontal under a bar or rings."},
    {"name": "Dumbbell Row", "muscle_groups": ["back", "biceps"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Barbell Deadlift", "muscle_groups": ["back", "glutes", "hamstrings"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": "Maintain neutral spine."},
    # Legs
    {"name": "Bodyweight Squat", "muscle_groups": ["quads", "glutes", "hamstrings"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None},
    {"name": "Goblet Squat", "muscle_groups": ["quads", "glutes"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Barbell Back Squat", "muscle_groups": ["quads", "glutes", "hamstrings"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": None},
    {"name": "Lunge", "muscle_groups": ["quads", "glutes", "hamstrings"], "equipment_required": ["none"], "exercise_type": "reps", "notes": "Alternate legs."},
    {"name": "Romanian Deadlift", "muscle_groups": ["hamstrings", "glutes", "back"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": None},
    {"name": "Calf Raise", "muscle_groups": ["calves"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None},
    # Shoulders
    {"name": "Overhead Press", "muscle_groups": ["shoulders", "triceps"], "equipment_required": ["barbell"], "exercise_type": "reps", "notes": None},
    {"name": "Dumbbell Shoulder Press", "muscle_groups": ["shoulders", "triceps"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Lateral Raise", "muscle_groups": ["shoulders"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Pike Push-up", "muscle_groups": ["shoulders", "triceps"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None},
    # Arms
    {"name": "Dumbbell Bicep Curl", "muscle_groups": ["biceps"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    {"name": "Tricep Dip", "muscle_groups": ["triceps", "chest", "shoulders"], "equipment_required": ["dip_bar"], "exercise_type": "reps", "notes": None},
    {"name": "Hammer Curl", "muscle_groups": ["biceps", "forearms"], "equipment_required": ["dumbbells"], "exercise_type": "reps", "notes": None},
    # Core
    {"name": "Plank", "muscle_groups": ["core"], "equipment_required": ["none"], "exercise_type": "timed", "notes": "Maintain neutral spine."},
    {"name": "Hanging Leg Raise", "muscle_groups": ["core"], "equipment_required": ["pull_bar"], "exercise_type": "reps", "notes": None},
    {"name": "Crunch", "muscle_groups": ["core"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None},
    # Cardio / conditioning
    {"name": "Jumping Jacks", "muscle_groups": ["full_body", "cardio"], "equipment_required": ["none"], "exercise_type": "timed", "notes": None},
    {"name": "Burpee", "muscle_groups": ["full_body", "cardio"], "equipment_required": ["none"], "exercise_type": "reps", "notes": None},
    {"name": "Mountain Climber", "muscle_groups": ["core", "shoulders", "quads", "cardio"], "equipment_required": ["none"], "exercise_type": "timed", "notes": None},
    {"name": "Cycling", "muscle_groups": ["quads", "hamstrings", "calves", "cardio"], "equipment_required": ["bike"], "exercise_type": "timed", "notes": "Steady state or intervals."},
]


async def seed_verified_exercises() -> int:
    async with AsyncSessionLocal() as db:
        # get existing names (case-insensitive)
        existing = (await db.execute(select(Exercise.name))).scalars().all()
        existing_lower = {n.lower() for n in existing if n}
        created = 0
        for item in VERIFIED_EXERCISES:
            if item["name"].lower() in existing_lower:
                continue
            # official exercise invariant: is_verified=True and user_id=None
            ex = Exercise(
                user_id=None,
                name=item["name"],
                is_verified=True,
                muscle_groups=item["muscle_groups"],
                equipment_required=item["equipment_required"],
                exercise_type=item["exercise_type"],
                notes=item.get("notes"),
            )
            db.add(ex)
            existing_lower.add(item["name"].lower())
            created += 1
        if created:
            await db.commit()
        return created


async def main():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    created = await seed_verified_exercises()
    print(f"Seeded {created} verified exercises.")


if __name__ == "__main__":
    asyncio.run(main())
