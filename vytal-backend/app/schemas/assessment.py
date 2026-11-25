from datetime import datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class FitnessLevel(str, Enum):
    beginner = "beginner"
    intermediate = "intermediate"
    advanced = "advanced"


class Equipment(str, Enum):
    dumbbells = "dumbbells"
    barbell = "barbell"
    resistance_bands = "resistance_bands"
    gym_access = "gym_access"
    pull_bar = "pull_bar"
    dip_bar = "dip_bar"
    paralletes = "paralletes"
    gymnastic_rings = "gymnastic_rings"
    punching_bag = "punching_bag"
    bike = "bike"
    none = "none"


class WorkoutStyle(str, Enum):
    calisthenics = "calisthenics"
    gym = "gym"
    cardio = "cardio"
    parkour = "parkour"
    cycling = "cycling"
    martial_arts = "martial_arts"


class AssessmentCreate(BaseModel):
    age: int = Field(ge=13, le=100)
    weight_kg: float = Field(gt=0, le=500)
    height_cm: float = Field(gt=0, le=300)
    fitness_level: FitnessLevel
    equipment: list[Equipment]
    workout_style: list[WorkoutStyle]
    injuries: str | None = Field(default=None, max_length=500)
    days_per_week: int = Field(ge=1, le=7)
    safety_has_red_flags: bool
    safety_acknowledged: bool
    safety_notes: str | None = Field(default=None, max_length=500)

    @field_validator("safety_acknowledged")
    @classmethod
    def validate_safety_acknowledged(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("safety_acknowledged must be true (acknowledgement required)")
        return v


class AssessmentResponse(AssessmentCreate):
    id: UUID
    user_id: UUID
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
