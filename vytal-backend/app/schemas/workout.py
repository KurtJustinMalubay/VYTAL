from datetime import datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.exercise import ExerciseResponse


# Routines
class RoutineCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class RoutineExerciseCreate(BaseModel):
    exercise_id: UUID
    sets: int = Field(ge=1, le=20)
    target_reps: int | None = Field(default=None, ge=1)
    target_duration_seconds: int | None = Field(default=None, ge=1)
    rest_time_seconds: int = Field(ge=0, le=600)
    order: int | None = None


class RoutineExerciseUpdate(BaseModel):
    sets: int | None = Field(default=None, ge=1, le=20)
    target_reps: int | None = Field(default=None, ge=1)
    target_duration_seconds: int | None = Field(default=None, ge=1)
    rest_time_seconds: int | None = Field(default=None, ge=0, le=600)
    order: int | None = None


class RoutineExerciseResponse(BaseModel):
    exercise_id: UUID
    sets: int
    target_reps: int | None
    target_duration_seconds: int | None
    rest_time_seconds: int
    order: int
    exercise: ExerciseResponse

    model_config = ConfigDict(from_attributes=True)


class RoutineResponse(BaseModel):
    id: UUID
    name: str
    exercises: list[RoutineExerciseResponse] = []
    model_config = ConfigDict(from_attributes=True)


class ReorderExercisesRequest(BaseModel):
    ordered_exercise_ids: list[UUID]


# Plans
class PlanStatus(str, Enum):
    draft = "draft"
    active = "active"
    archived = "archived"


class WorkoutPlanCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class WorkoutPlanPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    status: PlanStatus | None = None


class WorkoutPlanDayCreate(BaseModel):
    day_number: int = Field(ge=1, le=14)
    label: str = Field(min_length=1, max_length=50)
    routine_id: UUID


class WorkoutPlanDayPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=50)
    routine_id: UUID | None = None


class WorkoutPlanDayResponse(BaseModel):
    day_number: int
    label: str
    routine: RoutineResponse
    model_config = ConfigDict(from_attributes=True)


class WorkoutPlanResponse(BaseModel):
    id: UUID
    code: str
    name: str
    description: str | None
    status: PlanStatus
    created_at: datetime
    days: list[WorkoutPlanDayResponse] = []
    model_config = ConfigDict(from_attributes=True)


class WorkoutPlanCodeResponse(BaseModel):
    code: str
    name: str
    status: PlanStatus
    model_config = ConfigDict(from_attributes=True)


class CloneResponse(BaseModel):
    new_code: str


# Sessions
class SessionStatus(str, Enum):
    active = "active"
    completed = "completed"
    abandoned = "abandoned"


class SessionCreate(BaseModel):
    plan_id: UUID
    routine_id: UUID


class SessionPatch(BaseModel):
    status: SessionStatus


class SetLogCreate(BaseModel):
    exercise_id: UUID
    set_number: int = Field(ge=1)
    actual_reps: int | None = Field(default=None, ge=0)
    actual_duration_seconds: int | None = Field(default=None, ge=0)
    actual_weight: float | None = Field(default=None, ge=0)


class SetLogResponse(SetLogCreate):
    id: UUID
    logged_at: datetime
    model_config = ConfigDict(from_attributes=True)


class SessionResponse(BaseModel):
    id: UUID
    plan_id: UUID
    routine_id: UUID
    status: SessionStatus
    started_at: datetime
    completed_at: datetime | None
    sets: list[SetLogResponse] = []
    model_config = ConfigDict(from_attributes=True)
