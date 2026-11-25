import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.database import Base


class WorkoutRoutine(Base):
    __tablename__ = "workout_routines"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)

    user = relationship("User", back_populates="routines")
    exercises = relationship("WorkoutRoutineExercise", back_populates="routine", cascade="all, delete-orphan", order_by="WorkoutRoutineExercise.order")
    plan_days = relationship("WorkoutPlanDay", back_populates="routine")
    sessions = relationship("WorkoutSession", back_populates="routine")


class WorkoutRoutineExercise(Base):
    __tablename__ = "workout_routine_exercises"
    __table_args__ = (UniqueConstraint("routine_id", "exercise_id", name="uq_routine_exercise"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    routine_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_routines.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("exercises.id", ondelete="CASCADE"), nullable=False)
    order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sets: Mapped[int] = mapped_column(Integer, nullable=False)
    target_reps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    target_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rest_time_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=60)

    routine = relationship("WorkoutRoutine", back_populates="exercises")
    exercise = relationship("Exercise", back_populates="routine_exercises")


class WorkoutPlan(Base):
    __tablename__ = "workout_plans"
    __table_args__ = (UniqueConstraint("user_id", "code", name="uq_user_plan_code"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="plans")
    days = relationship("WorkoutPlanDay", back_populates="plan", cascade="all, delete-orphan", order_by="WorkoutPlanDay.day_number")
    sessions = relationship("WorkoutSession", back_populates="plan")


class WorkoutPlanDay(Base):
    __tablename__ = "workout_plan_days"
    __table_args__ = (UniqueConstraint("plan_id", "day_number", name="uq_plan_day_number"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    day_number: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str] = mapped_column(String(50), nullable=False)
    routine_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_routines.id", ondelete="CASCADE"), nullable=False)

    plan = relationship("WorkoutPlan", back_populates="days")
    routine = relationship("WorkoutRoutine", back_populates="plan_days")


class WorkoutSession(Base):
    __tablename__ = "workout_sessions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_plans.id", ondelete="CASCADE"), nullable=False)
    routine_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_routines.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="sessions")
    plan = relationship("WorkoutPlan", back_populates="sessions")
    routine = relationship("WorkoutRoutine", back_populates="sessions")
    sets = relationship("WorkoutSetLog", back_populates="session", cascade="all, delete-orphan", order_by="WorkoutSetLog.logged_at")


class WorkoutSetLog(Base):
    __tablename__ = "workout_set_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), ForeignKey("exercises.id", ondelete="CASCADE"), nullable=False)
    set_number: Mapped[int] = mapped_column(Integer, nullable=False)
    actual_reps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actual_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actual_weight: Mapped[float | None] = mapped_column(Float, nullable=True)
    logged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    session = relationship("WorkoutSession", back_populates="sets")
    exercise = relationship("Exercise", back_populates="set_logs")
