from datetime import date, datetime
from enum import Enum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MealType(str, Enum):
    breakfast = "breakfast"
    lunch = "lunch"
    dinner = "dinner"
    snack = "snack"


class MealLogCreate(BaseModel):
    meal_name: str = Field(min_length=1, max_length=200)
    meal_type: MealType
    calories: float = Field(ge=0)
    protein_g: float = Field(ge=0)
    carbs_g: float = Field(ge=0)
    fats_g: float = Field(ge=0)
    is_estimated: bool = False
    timestamp: datetime | None = None
    notes: str | None = Field(default=None, max_length=300)


class MealLogPatch(BaseModel):
    meal_name: str | None = None
    meal_type: MealType | None = None
    calories: float | None = Field(default=None, ge=0)
    protein_g: float | None = Field(default=None, ge=0)
    carbs_g: float | None = Field(default=None, ge=0)
    fats_g: float | None = Field(default=None, ge=0)
    is_estimated: bool | None = None
    notes: str | None = Field(default=None, max_length=300)


class MealLogResponse(MealLogCreate):
    id: UUID
    user_id: UUID
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)


class NutritionSummary(BaseModel):
    date: date
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fats_g: float
    meal_count: int
    estimated_meal_count: int
