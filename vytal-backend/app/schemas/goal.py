from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.domain_validation import normalize_goal_body_part, validate_goal_payload


class GoalType(str, Enum):
    weight = "weight"
    strength = "strength"
    consistency = "consistency"
    body_measure = "body_measure"
    nutrition = "nutrition"


class GoalStatus(str, Enum):
    active = "active"
    achieved = "achieved"
    abandoned = "abandoned"


class GoalCreate(BaseModel):
    goal_type: GoalType
    target_value: float
    deadline: date | None = None
    exercise_name: str | None = None
    target_reps: int | None = None
    body_part: str | None = None
    target_workouts_per_week: int | None = None
    protein_target_g: float | None = None
    notes: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _validate_v3_goal(self):
        data = self.model_dump()
        if data.get("body_part") is not None:
            data["body_part"] = normalize_goal_body_part(data["body_part"], for_goal_type=self.goal_type.value)
            self.body_part = data["body_part"]
        validate_goal_payload(data, partial=False)
        return self


class GoalPatch(BaseModel):
    status: GoalStatus | None = None
    target_value: float | None = None
    deadline: date | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _validate_patch(self):
        data = self.model_dump(exclude_unset=True)
        validate_goal_payload(data, partial=True)
        return self


class GoalResponse(GoalCreate):
    id: UUID
    status: GoalStatus
    current_value: float | None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
