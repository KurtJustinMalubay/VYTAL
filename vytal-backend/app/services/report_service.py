from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agent.tools.read_tools import _serialize_plan
from app.models.assessment import Assessment
from app.models.goal import Goal
from app.models.measurement import BodyMeasurementLog
from app.models.nutrition import MealLog
from app.models.workout import WorkoutPlan, WorkoutPlanDay, WorkoutRoutine, WorkoutRoutineExercise, WorkoutSession
from app.services import goal_service


async def generate_report(db: AsyncSession, user_id):
    # latest assessment
    assessment = (await db.execute(
        select(Assessment)
        .where(Assessment.user_id == user_id)
        .order_by(Assessment.created_at.desc(), Assessment.id.desc())
        .limit(1)
    )).scalar_one_or_none()
    latest_assessment = None
    if assessment:
        latest_assessment = {
            "id": str(assessment.id),
            "age": assessment.age,
            "weight_kg": assessment.weight_kg,
            "height_cm": assessment.height_cm,
            "fitness_level": assessment.fitness_level,
            "equipment": assessment.equipment,
            "workout_style": assessment.workout_style,
            "injuries": assessment.injuries,
            "days_per_week": assessment.days_per_week,
            "created_at": assessment.created_at.isoformat(),
        }

    # active plans full (with AI-generated label per plan)
    plans = (await db.execute(
        select(WorkoutPlan)
        .where(WorkoutPlan.user_id == user_id, WorkoutPlan.status == "active")
        .options(
            selectinload(WorkoutPlan.days)
            .selectinload(WorkoutPlanDay.routine)
            .selectinload(WorkoutRoutine.exercises)
            .selectinload(WorkoutRoutineExercise.exercise)
        )
        .order_by(WorkoutPlan.created_at.desc())
    )).scalars().unique().all()
    active_plans = []
    for p in plans:
        d = _serialize_plan(p)
        d["ai_label"] = f"AI-generated plan: {p.name}"
        active_plans.append(d)

    # goals with progress
    goals = (await db.execute(
        select(Goal).where(Goal.user_id == user_id).order_by(Goal.created_at.desc())
    )).scalars().all()
    goals_out = []
    for g in goals:
        current_value = await goal_service._compute_current_value(db, user_id, g)
        progress = None
        if g.target_value and current_value is not None:
            try:
                target = float(g.target_value)
                current = float(current_value)
                if target != 0:
                    if g.goal_type == "weight":
                        progress = min(max(current / target, 0), 2)
                    else:
                        progress = current / target
            except Exception:
                progress = None
        goals_out.append({
            "id": str(g.id),
            "goal_type": g.goal_type,
            "status": g.status,
            "target_value": g.target_value,
            "current_value": current_value,
            "deadline": g.deadline.isoformat() if g.deadline else None,
            "progress": progress,
        })

    # 30-day nutrition summary
    since = date.today() - timedelta(days=30)
    meals = (await db.execute(
        select(MealLog).where(MealLog.user_id == user_id, func.date(MealLog.timestamp) >= since)
    )).scalars().all()
    nutrition_summary = {
        "days": 30,
        "total_calories": sum(m.calories for m in meals),
        "avg_daily_calories": (sum(m.calories for m in meals) / 30) if meals else 0,
        "total_protein_g": sum(m.protein_g for m in meals),
        "total_carbs_g": sum(m.carbs_g for m in meals),
        "total_fats_g": sum(m.fats_g for m in meals),
        "meal_count": len(meals),
    }

    # 30-day session history
    sessions = (await db.execute(
        select(WorkoutSession).where(WorkoutSession.user_id == user_id).order_by(WorkoutSession.started_at.desc())
    )).scalars().all()
    session_history = [{
        "id": str(s.id),
        "status": s.status,
        "started_at": s.started_at.isoformat() if s.started_at else None,
        "completed_at": s.completed_at.isoformat() if s.completed_at else None,
    } for s in sessions if s.started_at and s.started_at.date() >= since]

    # measurement history
    measurements = (await db.execute(
        select(BodyMeasurementLog).where(BodyMeasurementLog.user_id == user_id).order_by(BodyMeasurementLog.logged_at.desc())
    )).scalars().all()
    measurement_history = [{
        "metric": m.metric,
        "value": m.value,
        "unit": m.unit,
        "logged_at": m.logged_at.isoformat(),
    } for m in measurements]

    return {
        "latest_assessment": latest_assessment,
        "active_plans": active_plans,
        "goals": goals_out,
        "nutrition_summary_30_days": nutrition_summary,
        "session_history_30_days": session_history,
        "measurement_history": measurement_history,
    }
