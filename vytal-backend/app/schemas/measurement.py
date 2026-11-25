from datetime import datetime
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.domain_validation import normalize_measurement_metric, validate_measurement_unit


class MeasurementMetric(str, Enum):
    weight = "weight"
    waist = "waist"
    chest = "chest"
    arms = "arms"
    body_fat = "body_fat"
    legs = "legs"
    calves = "calves"
    forearms = "forearms"


class MeasurementCreate(BaseModel):
    metric: MeasurementMetric
    value: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=10)
    logged_at: datetime | None = None

    @field_validator("metric", mode="before")
    @classmethod
    def _normalize_metric(cls, v: Any):
        if v is None:
            return v
        if isinstance(v, MeasurementMetric):
            return v
        return normalize_measurement_metric(str(v))

    @model_validator(mode="after")
    def _validate_unit(self):
        metric = self.metric.value if isinstance(self.metric, MeasurementMetric) else str(self.metric)
        self.unit = validate_measurement_unit(metric, self.unit)
        return self


class MeasurementResponse(MeasurementCreate):
    id: UUID
    user_id: UUID
    logged_at: datetime
    model_config = ConfigDict(from_attributes=True)
