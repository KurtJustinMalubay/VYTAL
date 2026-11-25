from datetime import datetime
from enum import Enum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class FormSubmission(BaseModel):
    form_id: str = Field(min_length=1, max_length=100)
    context: str = Field(min_length=1, max_length=50)
    template: str | None = Field(default=None, max_length=100)
    values: dict[str, Any] = Field(default_factory=dict)
    submitted_at: datetime | None = None


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    form_submission: FormSubmission | None = None


class DraftPayload(BaseModel):
    type: Literal["workout_plan"] = "workout_plan"
    code: str
    data: dict


class FormField(BaseModel):
    name: str
    label: str
    field_type: str = "text"
    required: bool = False
    options: list[dict[str, Any]] | None = None
    min: float | int | None = None
    max: float | int | None = None
    step: float | int | None = None
    placeholder: str | None = None
    default: Any = None
    help_text: str | None = None
    visible_if: dict[str, Any] | None = None


class FormPayload(BaseModel):
    type: Literal["questionnaire_form"] = "questionnaire_form"
    form_id: str
    context: str
    template: str | None = None
    title: str
    description: str | None = None
    fields: list[FormField] = Field(default_factory=list)
    submit_label: str | None = "Submit"
    prefill: dict[str, Any] | None = None
    allow_free_text: bool = True
    schema_version: Literal["v1"] = "v1"


class MessageRole(str, Enum):
    user = "user"
    assistant = "assistant"


class ChatMessageResponse(BaseModel):
    id: UUID
    role: MessageRole
    content: str
    draft: DraftPayload | None
    form: FormPayload | None = None
    form_submission: FormSubmission | None = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)
