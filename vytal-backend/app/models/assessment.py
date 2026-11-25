import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, func, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.database import Base


class Assessment(Base):
    __tablename__ = "assessments"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    age: Mapped[int] = mapped_column(Integer, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    height_cm: Mapped[float] = mapped_column(Float, nullable=False)
    fitness_level: Mapped[str] = mapped_column(String(20), nullable=False)
    equipment: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    workout_style: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    injuries: Mapped[str | None] = mapped_column(String(500), nullable=True)
    days_per_week: Mapped[int] = mapped_column(Integer, nullable=False)
    safety_has_red_flags: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    safety_acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    safety_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    user = relationship("User", back_populates="assessments")
