import uuid

from sqlalchemy import Boolean, ForeignKey, String, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.database import Base


class Exercise(Base):
    __tablename__ = "exercises"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    muscle_groups: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    equipment_required: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    exercise_type: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    creator = relationship("User", back_populates="exercises")
    routine_exercises = relationship("WorkoutRoutineExercise", back_populates="exercise")
    set_logs = relationship("WorkoutSetLog", back_populates="exercise")
