from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.core.domain_validation import normalize_muscle_groups
from app.schemas.assessment import Equipment


class ExerciseType(str, Enum):
    reps = "reps"
    timed = "timed"
    rep_failure = "rep_failure"
    timed_failure = "timed_failure"


class ExerciseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    muscle_groups: list[str]
    equipment_required: list[Equipment]
    exercise_type: ExerciseType
    notes: str | None = None

    @field_validator("muscle_groups", mode="before")
    @classmethod
    def _normalize_muscle_groups(cls, v: Any):
        if v is None:
            return v
        return normalize_muscle_groups(v)


class ExerciseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    muscle_groups: list[str] | None = None
    equipment_required: list[Equipment] | None = None
    exercise_type: ExerciseType | None = None
    notes: str | None = None

    @field_validator("muscle_groups", mode="before")
    @classmethod
    def _normalize_muscle_groups(cls, v: Any):
        if v is None:
            return v
        return normalize_muscle_groups(v)


class ExerciseResponse(ExerciseCreate):
    id: UUID
    is_verified: bool
    model_config = ConfigDict(from_attributes=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def is_official(self) -> bool:
        return bool(self.is_verified)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def library_scope(self) -> str:
        return "official" if self.is_verified else "personal"
