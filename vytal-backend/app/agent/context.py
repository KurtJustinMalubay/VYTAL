from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.assessment import Assessment
from app.models.goal import Goal
from app.models.nutrition import MealLog
from app.models.user import User
from app.models.workout import WorkoutPlan, WorkoutSession, WorkoutRoutine


async def build_user_context(db: AsyncSession, user: User) -> dict:
    # latest assessment
    latest_assessment = (await db.execute(
        select(Assessment).where(Assessment.user_id == user.id).order_by(Assessment.created_at.desc()).limit(1)
    )).scalar_one_or_none()
    assessment_data = None
    if latest_assessment:
        assessment_data = {
            "age": latest_assessment.age,
            "weight_kg": latest_assessment.weight_kg,
            "height_cm": latest_assessment.height_cm,
            "fitness_level": latest_assessment.fitness_level,
            "equipment": latest_assessment.equipment,
            "workout_style": latest_assessment.workout_style,
            "injuries": latest_assessment.injuries,
            "days_per_week": latest_assessment.days_per_week,
            "safety_has_red_flags": bool(getattr(latest_assessment, "safety_has_red_flags", False)),
            "safety_acknowledged": bool(getattr(latest_assessment, "safety_acknowledged", False)),
            "safety_notes": getattr(latest_assessment, "safety_notes", None),
        }

    # active plans
    from app.models.workout import WorkoutPlanDay

    plans = (await db.execute(
        select(WorkoutPlan).where(WorkoutPlan.user_id == user.id, WorkoutPlan.status == "active")
    )).scalars().all()
    active_plans = []
    for p in plans:
        cnt = (await db.execute(
            select(func.count()).select_from(WorkoutPlanDay).where(WorkoutPlanDay.plan_id == p.id)
        )).scalar_one()
        active_plans.append({"code": p.code, "name": p.name, "day_count": cnt, "status": p.status})

    # active goals
    goals = (await db.execute(
        select(Goal).where(Goal.user_id == user.id, Goal.status == "active")
    )).scalars().all()
    active_goals = [
        {"id": str(g.id), "goal_type": g.goal_type, "target_value": g.target_value, "deadline": g.deadline.isoformat() if g.deadline else None}
        for g in goals
    ]

    # last 3 days nutrition
    today = date.today()
    nutrition = {}
    for i in range(3):
        d = today - timedelta(days=i)
        meals = (await db.execute(select(MealLog).where(MealLog.user_id == user.id, func.date(MealLog.timestamp) == d))).scalars().all()
        if meals:
            nutrition[d.isoformat()] = {
                "calories": sum(m.calories for m in meals),
                "protein_g": sum(m.protein_g for m in meals),
                "carbs_g": sum(m.carbs_g for m in meals),
                "fats_g": sum(m.fats_g for m in meals),
            }

    # last 3 workouts
    sessions = (await db.execute(
        select(WorkoutSession).where(WorkoutSession.user_id == user.id).order_by(WorkoutSession.started_at.desc()).limit(3)
    )).scalars().all()
    last_3 = []
    for s in sessions:
        routine = (await db.execute(select(WorkoutRoutine).where(WorkoutRoutine.id == s.routine_id))).scalar_one_or_none()
        last_3.append({
            "date": s.started_at.date().isoformat() if s.started_at else None,
            "routine_name": routine.name if routine else None,
            "status": s.status,
        })

    latest_assessment_created_at = latest_assessment.created_at.isoformat() if latest_assessment and latest_assessment.created_at else None
    assessment_age_days = None
    if latest_assessment and latest_assessment.created_at:
        created = latest_assessment.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        assessment_age_days = max(0, (datetime.now(timezone.utc) - created).days)

    has_assessment = latest_assessment is not None
    has_active_goal = len(active_goals) > 0
    needs_reassessment_hint = bool(assessment_age_days is not None and assessment_age_days >= 30)

    safety_acknowledged = bool(getattr(latest_assessment, "safety_acknowledged", False)) if latest_assessment else False
    safety_has_red_flags = bool(getattr(latest_assessment, "safety_has_red_flags", False)) if latest_assessment else False
    safety_notes = getattr(latest_assessment, "safety_notes", None) if latest_assessment else None
    safety_captured_at = latest_assessment_created_at if latest_assessment else None

    # Draft plan presence (for onboarding hints).
    has_draft_plan = (await db.execute(
        select(func.count()).select_from(WorkoutPlan).where(WorkoutPlan.user_id == user.id, WorkoutPlan.status == "draft")
    )).scalar_one() > 0

    missing_onboarding_steps = []
    if not has_assessment:
        missing_onboarding_steps.append("assessment_a1")
    if not has_active_goal:
        missing_onboarding_steps.append("first_goal")

    if not has_assessment:
        onboarding_stage_hint = "assessment"
    elif not has_active_goal:
        onboarding_stage_hint = "goal"
    else:
        onboarding_stage_hint = "plan_or_coaching"

    return {
        "user": {"user_id": str(user.id), "name": user.name},
        "latest_assessment": assessment_data,
        "latest_assessment_created_at": latest_assessment_created_at,
        "assessment_age_days": assessment_age_days,
        "latest_assessment_age_days": assessment_age_days,
        "has_assessment": has_assessment,
        "active_plans": active_plans,
        "active_goals": active_goals,
        "active_goal_count": len(active_goals),
        "has_active_goal": has_active_goal,
        "needs_reassessment_hint": needs_reassessment_hint,
        "onboarding_stage_hint": onboarding_stage_hint,
        "safety_acknowledged": safety_acknowledged,
        "safety_has_red_flags": safety_has_red_flags,
        "safety_notes": safety_notes,
        "safety_captured_at": safety_captured_at,
        "has_draft_plan": has_draft_plan,
        "missing_onboarding_steps": missing_onboarding_steps,
        "last_3_days_nutrition": nutrition,
        "last_3_workouts": last_3,
    }
