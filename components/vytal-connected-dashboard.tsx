'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, Check, ChevronDown, ClipboardCheck, Copy, Dumbbell, Edit3, Flame, MessageCircle, Pause, Play, Plus, RotateCcw, Send,
  Sparkles, Timer, Trash2, Utensils, X,
} from 'lucide-react'
import {
  apiRequest,
  API_BASE_URL,
  cachedApiRequest,
  getCachedApi,
  invalidateApiCache,
  toCm,
  toKg,
  type Exercise,
  type Goal,
  type GoalCreatePayload,
  type GoalType,
  type MealLog,
  type Measurement,
  type MeasurementMetric,
  type NutritionSummary,
  type PaginatedResponse,
  type ProgressReport,
  type ReportPlan,
  type ReportPlanDay,
  type Routine,
  type User,
  type WorkoutPlan,
  type WorkoutPlanCode,
  type WorkoutPlanDay,
  type WorkoutSessionRecord,
} from '@/lib/vytal-api'
import { AssessmentModal } from '@/components/vytal-profile-modal'
import { ChatFormCard, type ChatForm } from '@/components/vytal-chat-form'
import { ExerciseLibraryPanel, RoutinesPanel, SessionHistoryPanel } from '@/components/vytal-train-builder'
import { TrainingCalendar } from '@/components/vytal-train-calendar'
import { VytalBodyMap } from '@/components/vytal-body-map'

type View = 'today' | 'train' | 'eat' | 'progress' | 'coach'
type WorkoutContext = { record: WorkoutSessionRecord; plan: WorkoutPlan; day: WorkoutPlanDay }
type FormSubmissionSummary = { form_id: string; context: string; template?: string | null; values: Record<string, unknown> }
type DraftPayload = { type: 'workout_plan'; code: string; data: { name?: string; description?: string } }
type ChatMessage = {
  role: 'assistant' | 'user'
  content: string
  draft?: DraftPayload | null
  form?: ChatForm | null
  formSubmission?: FormSubmissionSummary | null
  formSubmitted?: boolean
  createdAt?: string
}

function ErrorNotice({ message }: { message: string }) {
  return <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-950/30 p-4 text-sm text-red-200">{message}</p>
}

function LoadingNotice({ message }: { message: string }) {
  return (
    <p role="status" aria-live="polite" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#ff7040]/25 bg-[#ff4d0a]/10 px-3.5 py-2 text-xs font-medium text-[#ff9a76]">
      <span className="size-2 animate-pulse rounded-full bg-[#ff7040]" />
      {message}
    </p>
  )
}

function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getNextPlanDayAfter(plan: WorkoutPlan, dayNumber?: number): WorkoutPlanDay | undefined {
  const days = [...plan.days].sort((a, b) => a.day_number - b.day_number)
  if (days.length === 0) return undefined
  const currentIndex = days.findIndex((day) => day.day_number === dayNumber)
  return days[currentIndex === -1 ? 0 : (currentIndex + 1) % days.length]
}

export function ConnectedToday({
  token,
  user,
  setView,
  onStart,
  onResume,
  activeWorkout,
}: {
  token: string
  user: User | null
  setView: (view: View) => void
  onStart: (plan: ReportPlan, day: ReportPlanDay) => Promise<void>
  onResume: () => void
  activeWorkout: boolean
}) {
  const todaySummaryPath = `/nutrition/summary?date=${localDate()}`
  const [report, setReport] = useState<ProgressReport | null>(() => getCachedApi<ProgressReport>('/reports/generate', token)?.data ?? null)
  const [nutrition, setNutrition] = useState<NutritionSummary | null>(() => getCachedApi<NutritionSummary>(todaySummaryPath, token)?.data ?? null)
  const [exercises, setExercises] = useState<Exercise[]>(() => getCachedApi<Exercise[]>('/exercises', token)?.data ?? [])
  const [loading, setLoading] = useState(() => !getCachedApi('/reports/generate', token) || !getCachedApi(todaySummaryPath, token))
  const [error, setError] = useState('')
  const [assessmentOpen, setAssessmentOpen] = useState(false)
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null)
  const [todayLabel, setTodayLabel] = useState('Today')
  const [timeGreeting, setTimeGreeting] = useState('Welcome')
  const [weekDays, setWeekDays] = useState<{ label: string; dayNum: number; ymd: string; isToday: boolean }[]>([])

  useEffect(() => {
    const now = new Date()
    setTodayLabel(now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))
    setTimeGreeting(now.getHours() < 12 ? 'Good morning' : 'Good evening')
    const mondayOffset = (now.getDay() + 6) % 7
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset)
    const todayYmd = localDate(now)
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
    setWeekDays(
      labels.map((label, idx) => {
        const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx)
        const ymd = localDate(d)
        return { label, dayNum: d.getDate(), ymd, isToday: ymd === todayYmd }
      }),
    )
  }, [])

  const loadToday = (force = false) => {
    if (!report || !nutrition) setLoading(true)
    const fetchReport = force ? apiRequest<ProgressReport>('/reports/generate', token) : cachedApiRequest<ProgressReport>('/reports/generate', token)
    const fetchNutrition = force ? apiRequest<NutritionSummary>(todaySummaryPath, token) : cachedApiRequest<NutritionSummary>(todaySummaryPath, token)
    return Promise.all([fetchReport, fetchNutrition]).then(([nextReport, nextNutrition]) => {
      setReport(nextReport)
      setNutrition(nextNutrition)
      setError('')
    }).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : 'Could not load dashboard data.')
    }).finally(() => {
      setLoading(false)
    })
  }

  useEffect(() => {
    let active = true
    Promise.all([
      cachedApiRequest<ProgressReport>('/reports/generate', token),
      cachedApiRequest<NutritionSummary>(todaySummaryPath, token),
      cachedApiRequest<Exercise[]>('/exercises', token).catch(() => []),
    ]).then(([nextReport, nextNutrition, nextExercises]) => {
      if (!active) return
      setReport(nextReport)
      setNutrition(nextNutrition)
      if (nextExercises.length > 0) setExercises(nextExercises)
      setError('')
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load dashboard data.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [token, todaySummaryPath])

  const muscleGroupsById = useMemo(
    () => new Map(exercises.map((ex) => [ex.id, ex.muscle_groups])),
    [exercises],
  )

  const plan = report?.active_plans[0]
  const day = plan?.days[0]
  const completedThisWeek = report?.session_history_30_days.filter((item) =>
    item.status === 'completed' && item.started_at &&
    new Date(item.started_at).getTime() >= Date.now() - 7 * 24 * 60 * 60 * 1000,
  ).length ?? 0
  const goals = report?.goals.filter((goal) => goal.status === 'active') ?? []
  const completedYmds = useMemo(() => {
    const set = new Set<string>()
    for (const s of report?.session_history_30_days ?? []) {
      if (s.status !== 'completed') continue
      const iso = s.completed_at || s.started_at
      if (!iso) continue
      const d = new Date(iso)
      if (!Number.isNaN(d.getTime())) set.add(localDate(d))
    }
    return set
  }, [report?.session_history_30_days])

  return <>
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs uppercase tracking-[.18em] text-white/40">{todayLabel}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{timeGreeting}, {user?.name || 'there'}<span className="text-[#ff7040]">.</span></h1>
        <p className="mt-2 text-sm text-white/50">One intentional session at a time.</p>
      </div>
      <button onClick={() => setAssessmentOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#191919] px-4 py-2.5 text-xs font-semibold text-white/80 hover:border-[#ff7040]">
        <ClipboardCheck size={15} className="text-[#ff7040]" /> Assessment &amp; profile
      </button>
    </header>
    {assessmentOpen && <AssessmentModal token={token} onClose={() => setAssessmentOpen(false)} onSaved={() => void loadToday()} />}
    {error && <ErrorNotice message={error} />}
    {loading && <LoadingNotice message="Syncing dashboard…" />}
    <div className="mt-5 grid gap-4 xl:grid-cols-3">
      <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
        <p className="text-sm text-white/50">TODAY&apos;S SESSION</p>
        <h2 className="mt-2 text-xl font-bold">{day?.label ?? plan?.name ?? 'No active plan yet'}</h2>
        <p className="mt-2 text-sm text-white/55">{day?.exercises?.length ?? 0} exercises{plan ? ` · ${plan.name}` : ''}</p>
        {activeWorkout
          ? <button onClick={onResume} className="mt-5 w-full rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black">Resume workout <ArrowRight className="ml-2 inline" size={16}/></button>
          : plan && day
            ? <button onClick={() => void onStart(plan, day)} className="mt-5 w-full rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black">Start workout <ArrowRight className="ml-2 inline" size={16}/></button>
            : <button onClick={() => setView('train')} className="mt-5 w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold">Explore training plans</button>}
      </article>
      <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
        <div className="flex items-center justify-between"><p className="text-sm text-white/50">TODAY&apos;S NUTRITION</p><Utensils size={18} className="text-[#ff7040]"/></div>
        <p className="mt-3 text-2xl font-bold">{Math.round(nutrition?.total_calories ?? 0).toLocaleString()} <span className="text-sm font-medium text-white/40">kcal</span></p>
        <p className="mt-3 text-sm text-white/50">Protein {Math.round(nutrition?.total_protein_g ?? 0)}g · Carbs {Math.round(nutrition?.total_carbs_g ?? 0)}g · Fat {Math.round(nutrition?.total_fats_g ?? 0)}g</p>
        <button onClick={() => setView('eat')} className="mt-4 text-xs font-semibold text-[#ff7040]">Open meal log <ArrowRight className="ml-1 inline" size={13}/></button>
      </article>
      <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
        <div className="flex items-center justify-between"><p className="text-sm text-white/50">THIS WEEK</p><Flame size={18} className="text-[#ff7040]"/></div>
        <p className="mt-3 text-2xl font-bold">{completedThisWeek} <span className="text-sm font-medium text-white/40">completed workouts</span></p>
        <p className="mt-3 text-sm text-white/50">{goals.length ? `${goals.length} active goal${goals.length === 1 ? '' : 's'}` : 'Set a goal to keep your momentum visible.'}</p>
        <button onClick={() => setView('progress')} className="mt-4 text-xs font-semibold text-[#ff7040]">View progress <ArrowRight className="ml-1 inline" size={13}/></button>
      </article>
    </div>
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <div><p className="text-sm text-white/45">THIS WEEK</p><h2 className="mt-1 text-xl font-bold">Your rhythm</h2></div>
        <button onClick={() => setView('train')} className="text-xs font-semibold text-[#ff7040]">Open calendar <ArrowRight className="ml-1 inline" size={13}/></button>
      </div>
      {weekDays.length > 0 && (
        <div className="mt-5 grid grid-cols-7 gap-2">
          {weekDays.map((wd) => {
            const done = completedYmds.has(wd.ymd)
            return (
              <div key={wd.ymd} className="text-center">
                <span className="text-[10px] text-white/35">{wd.label}</span>
                <div className={`mx-auto mt-2 flex size-9 items-center justify-center rounded-full text-xs ${
                  done ? 'bg-[#ff4d0a] font-bold text-black' : wd.isToday ? 'border border-[#ff4d0a] text-[#ff7040]' : 'bg-white/5 text-white/45'
                }`}>
                  {wd.dayNum}
                </div>
                <span className="mt-2 block text-[9px] text-white/35">{done ? 'Done' : wd.isToday ? 'Today' : '—'}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.35fr_1fr]">
      <section className="rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div><p className="text-sm text-white/45">YOUR PLAN</p><h2 className="mt-1 text-xl font-bold">{plan?.name ?? 'Ready when you are'}</h2></div>
          <div className="flex items-center gap-3">
            {selectedExerciseId && (
              <button type="button" onClick={() => setSelectedExerciseId(null)} className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-white/75 hover:border-[#ff7040] hover:text-white">Show all</button>
            )}
            <button onClick={() => setView('train')} className="text-xs font-semibold text-[#ff7040]">Training plans <ArrowRight className="ml-1 inline" size={13}/></button>
          </div>
        </div>
        {day ? (
          <>
            <p className="mt-2 text-xs text-white/40">Tap an exercise to isolate its target muscles on the body map.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(day.exercises ?? []).map((item, index) => {
                const itemKey = `${item.exercise_id || item.name || 'ex'}-${index}`
                const isSelected = selectedExerciseId === itemKey
                return (
                  <button
                    key={itemKey}
                    type="button"
                    onClick={() => setSelectedExerciseId(isSelected ? null : itemKey)}
                    className={`rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#ff4d0a] bg-[#ff4d0a]/15'
                        : 'border-transparent bg-white/[.035] hover:border-white/15'
                    }`}
                  >
                    <p className="text-sm font-semibold">{item.name ?? 'Exercise'}</p>
                    <p className="text-xs text-white/40">{item.sets} {item.sets === 1 ? 'set' : 'sets'}{item.target_reps ? ` · ${item.target_reps} reps` : ''}</p>
                    <span className="sr-only">Exercise {index + 1}</span>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <p className="mt-4 text-sm text-white/50">Create or activate a plan to see your upcoming sessions here.</p>
        )}
      </section>
      <section className="rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
        <VytalBodyMap
          exercises={(day?.exercises ?? []).map((item, index) => ({
            id: `${item.exercise_id || item.name || 'ex'}-${index}`,
            name: item.name,
            muscleGroups: muscleGroupsById.get(item.exercise_id),
          }))}
          selectedExerciseId={selectedExerciseId}
          dayLabel={day?.label}
          onClearSelection={() => setSelectedExerciseId(null)}
        />
      </section>
    </div>
  </>
}

export function ConnectedTrain({
  token,
  onStart,
  onResume,
  onBuildAI,
  activeWorkout,
}: {
  token: string
  onStart: (plan: WorkoutPlan, day: WorkoutPlanDay) => Promise<void>
  onResume: () => void
  onBuildAI: () => void
  activeWorkout: boolean
}) {
  const [plans, setPlans] = useState<WorkoutPlan[]>(() => getCachedApi<WorkoutPlan[]>('/workout-plans', token)?.data ?? [])
  const [exercises, setExercises] = useState<Exercise[]>(() => getCachedApi<Exercise[]>('/exercises', token)?.data ?? [])
  const [routines, setRoutines] = useState<Routine[]>(() => getCachedApi<Routine[]>('/routines', token)?.data ?? [])
  const [sessions, setSessions] = useState<WorkoutSessionRecord[]>(() => getCachedApi<PaginatedResponse<WorkoutSessionRecord>>('/sessions?page=1&page_size=50', token)?.data.data ?? [])
  const [startingPlanCode, setStartingPlanCode] = useState<string | null>(null)
  const [trainTab, setTrainTab] = useState<'plans' | 'routines' | 'exercises' | 'history'>('plans')
  const [expandedDay, setExpandedDay] = useState<string | null>(null)
  const [newPlanOpen, setNewPlanOpen] = useState(false)
  const [newPlanName, setNewPlanName] = useState('')
  const [newPlanDesc, setNewPlanDesc] = useState('')
  const [addingDayCode, setAddingDayCode] = useState<string | null>(null)
  const [dayNumber, setDayNumber] = useState('1')
  const [dayLabel, setDayLabel] = useState('')
  const [dayRoutineId, setDayRoutineId] = useState('')
  const [loading, setLoading] = useState(() => !getCachedApi('/workout-plans', token) || !getCachedApi('/exercises', token) || !getCachedApi('/routines', token))
  const [error, setError] = useState('')

  const loadPlans = () => {
    if (!getCachedApi('/workout-plans', token)) setLoading(true)
    Promise.all([
      cachedApiRequest<WorkoutPlan[]>('/workout-plans', token),
      cachedApiRequest<Exercise[]>('/exercises', token),
      cachedApiRequest<Routine[]>('/routines', token),
      cachedApiRequest<PaginatedResponse<WorkoutSessionRecord>>('/sessions?page=1&page_size=50', token),
    ]).then(([planResult, exerciseResult, routineResult, historyResult]) => {
      setPlans(planResult)
      setExercises(exerciseResult)
      setRoutines(routineResult)
      setSessions(historyResult.data)
      setError('')
    }).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : 'Could not load training data.')
    }).finally(() => setLoading(false))
  }

  useEffect(() => { loadPlans() }, [token])

  const getNextPlanDay = (plan: WorkoutPlan): WorkoutPlanDay | undefined => {
    const lastCompleted = sessions
      .filter((session) => session.plan_id === plan.id && session.status === 'completed')
      .sort((a, b) => Date.parse(b.completed_at ?? b.started_at) - Date.parse(a.completed_at ?? a.started_at))[0]
    const lastCompletedDay = lastCompleted
      ? plan.days.find((day) => day.routine.id === lastCompleted.routine_id)
      : undefined
    return getNextPlanDayAfter(plan, lastCompletedDay?.day_number)
  }

  const startDay = async (plan: WorkoutPlan, day: WorkoutPlanDay) => {
    if (activeWorkout || startingPlanCode) return
    setStartingPlanCode(plan.code)
    setError('')
    try {
      await onStart(plan, day)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not start this workout.')
    } finally {
      setStartingPlanCode(null)
    }
  }

  const startPlan = async (plan: WorkoutPlan) => {
    if (activeWorkout || startingPlanCode) return
    const nextDay = getNextPlanDay(plan)
    if (!nextDay) {
      setError('Add at least one day to this plan before starting.')
      return
    }
    setStartingPlanCode(plan.code)
    setError('')
    try {
      let targetPlan = plan
      if (plan.status !== 'active') {
        targetPlan = await apiRequest<WorkoutPlan>(`/workout-plans/${encodeURIComponent(plan.code)}`, token, {
          method: 'PATCH',
          body: { status: 'active' },
        })
        loadPlans()
      }
      const targetDay = targetPlan.days.find((d) => d.day_number === nextDay.day_number) ?? nextDay
      await onStart(targetPlan, targetDay)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not start this plan.')
    } finally {
      setStartingPlanCode(null)
    }
  }

  const createPlan = async (event: FormEvent) => {
    event.preventDefault()
    if (!newPlanName.trim()) return
    try {
      await apiRequest('/workout-plans', token, {
        method: 'POST',
        body: { name: newPlanName.trim(), description: newPlanDesc.trim() || null },
      })
      setNewPlanName('')
      setNewPlanDesc('')
      setNewPlanOpen(false)
      loadPlans()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create plan.')
    }
  }

  const clonePlan = async (code: string) => {
    try {
      await apiRequest(`/workout-plans/${encodeURIComponent(code)}/clone`, token, { method: 'POST' })
      loadPlans()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not clone plan.')
    }
  }

  const addDayToPlan = async (event: FormEvent, code: string) => {
    event.preventDefault()
    if (!dayLabel.trim() || !dayRoutineId) return
    try {
      await apiRequest(`/workout-plans/${encodeURIComponent(code)}/days`, token, {
        method: 'POST',
        body: { day_number: Math.max(1, Math.min(14, Math.round(Number(dayNumber)))), label: dayLabel.trim(), routine_id: dayRoutineId },
      })
      setAddingDayCode(null)
      setDayLabel('')
      loadPlans()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add day to plan.')
    }
  }

  const removeDayFromPlan = async (code: string, dayNum: number) => {
    try {
      await apiRequest(`/workout-plans/${encodeURIComponent(code)}/days/${dayNum}`, token, { method: 'DELETE' })
      loadPlans()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not remove day from plan.')
    }
  }

  const updatePlanStatus = async (plan: WorkoutPlan, status: 'active' | 'archived') => {
    try {
      await apiRequest(`/workout-plans/${encodeURIComponent(plan.code)}`, token, { method: 'PATCH', body: { status } })
      loadPlans()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this plan.')
    }
  }

  return <>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs uppercase tracking-[.18em] text-white/40">Your training</p><h1 className="mt-2 text-3xl font-bold">Train with purpose</h1></div>
      <div className="flex flex-wrap gap-2">
        {trainTab === 'plans' && <button onClick={() => setNewPlanOpen((v) => !v)} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-white hover:border-[#ff7040]"><Plus className="mr-1 inline" size={16}/>New plan</button>}
        <button onClick={onBuildAI} className="rounded-xl bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black"><Sparkles className="mr-2 inline" size={16}/>Build with AI</button>
      </div>
    </div>
    <div className="mt-5 flex flex-wrap gap-6 border-b border-white/10">
      {([
        ['plans', 'Plans'],
        ['routines', 'Routines'],
        ['exercises', 'Exercises'],
        ['history', 'History'],
      ] as const).map(([id, label]) => (
        <button
          key={id}
          onClick={() => setTrainTab(id)}
          className={`border-b-2 pb-2.5 text-sm font-medium transition ${trainTab === id ? 'border-[#ff4d0a] text-white' : 'border-transparent text-white/45 hover:text-white/80'}`}
        >
          {label}
        </button>
      ))}
    </div>
    {error && <ErrorNotice message={error}/>}
    {trainTab === 'plans' && <>
      {activeWorkout && !plans.some((plan) => plan.status === 'active' && plan.days.length > 0) && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ff7040]/25 bg-[#ff4d0a]/[.07] p-4">
          <div>
            <p className="text-sm font-semibold">You have a workout in progress</p>
            <p className="mt-1 text-xs text-white/50">Resume it before starting another session.</p>
          </div>
          <button type="button" onClick={onResume} className="rounded-lg bg-[#ff4d0a] px-4 py-2 text-xs font-bold text-black"><Play className="mr-1.5 inline" size={13}/>Resume workout</button>
        </div>
      )}
      <TrainingCalendar
        activePlan={plans.find((p) => p.status === 'active')}
        sessions={sessions}
        activeWorkout={activeWorkout}
        onStartDay={startDay}
        onResume={onResume}
      />
      {newPlanOpen && (
        <form onSubmit={createPlan} className="mt-4 grid gap-3 rounded-2xl border border-[#ff4d0a]/35 bg-[#191919] p-5 sm:grid-cols-3">
          <label className="text-xs text-white/60">Plan name<input required maxLength={100} value={newPlanName} onChange={(e) => setNewPlanName(e.target.value)} placeholder="e.g. 4-Day Upper/Lower" className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white"/></label>
          <label className="text-xs text-white/60 sm:col-span-2">Description (optional)<input maxLength={500} value={newPlanDesc} onChange={(e) => setNewPlanDesc(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white"/></label>
          <div className="flex items-center gap-2 sm:col-span-3"><button className="rounded-lg bg-[#ff4d0a] px-4 py-2 text-xs font-bold text-black">Create draft</button><button type="button" onClick={() => setNewPlanOpen(false)} className="text-xs text-white/50">Cancel</button></div>
        </form>
      )}
      {loading && <LoadingNotice message="Syncing training plans…" />}
      {!loading && plans.length === 0
        ? <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-6"><h2 className="text-lg font-semibold">No plans yet</h2><p className="mt-2 text-sm text-white/50">Create a draft plan or ask VYTAL Coach to draft one for you.</p><button onClick={onBuildAI} className="mt-4 rounded-xl bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black">Ask AI to build a plan</button></section>
        : plans.length > 0 && <div className="mt-5 space-y-4">{plans.map((plan) => {
            const nextWorkoutDay = getNextPlanDay(plan)
            const nextWorkoutSets = nextWorkoutDay?.routine.exercises.reduce((total, item) => total + item.sets, 0) ?? 0
            return <section key={plan.id} className="rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      plan.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : plan.status === 'draft'
                          ? 'bg-[#ff4d0a]/15 text-[#ff8659]'
                          : 'bg-white/10 text-white/50'
                    }`}>{plan.status}</span>
                    <span className="text-xs uppercase tracking-widest text-white/40">{plan.code}</span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold">{plan.name}</h2>
                  {plan.description && <p className="mt-2 text-sm text-white/55">{plan.description}</p>}
                  {nextWorkoutDay && (
                    <p className="mt-2 text-xs text-[#ff8659]">
                      Next up · Day {nextWorkoutDay.day_number}: {nextWorkoutDay.label} · {nextWorkoutDay.routine.exercises.length} exercises · {nextWorkoutSets} sets
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {plan.days.length > 0 && !activeWorkout && <button disabled={startingPlanCode === plan.code} onClick={() => void startPlan(plan)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#ff4d0a] px-3 py-2 text-xs font-bold text-black disabled:opacity-50"><Play size={13}/>{startingPlanCode === plan.code ? 'Starting…' : plan.status === 'active' ? `Start Day ${nextWorkoutDay?.day_number ?? ''}` : `Activate · Start Day ${nextWorkoutDay?.day_number ?? ''}`}</button>}
                  {(plan.status === 'draft' || plan.status === 'archived') && <button onClick={() => void updatePlanStatus(plan, 'active')} className="rounded-lg border border-[#ff7040]/40 px-3 py-2 text-xs font-semibold text-[#ff7040]">Activate</button>}
                  {plan.status === 'active' && <button onClick={() => void updatePlanStatus(plan, 'archived')} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/65 hover:text-white">Archive</button>}
                  <button onClick={() => void clonePlan(plan.code)} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/65 hover:text-white"><Copy className="mr-1 inline" size={13}/>Clone</button>
                  {plan.status === 'draft' && <button onClick={() => { setAddingDayCode(addingDayCode === plan.code ? null : plan.code); setDayNumber(String(plan.days.length + 1)); setDayRoutineId(routines[0]?.id ?? '') }} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/75">+ Day</button>}
                  {plan.status === 'draft' && <button onClick={async () => {
                    try {
                      await apiRequest(`/workout-plans/${encodeURIComponent(plan.code)}`, token, { method: 'DELETE' })
                      loadPlans()
                    } catch (requestError) {
                      setError(requestError instanceof Error ? requestError.message : 'Could not discard this draft.')
                    }
                  }} aria-label={`Discard ${plan.name}`} className="rounded-lg border border-white/10 p-2 text-white/50 hover:text-red-300"><Trash2 size={15}/></button>}
                </div>
              </div>
              {addingDayCode === plan.code && (
                <form onSubmit={(e) => void addDayToPlan(e, plan.code)} className="mt-4 grid gap-3 rounded-xl border border-[#ff4d0a]/30 bg-black/25 p-4 sm:grid-cols-3">
                  <label className="text-xs text-white/60">Day #<input required type="number" min={1} max={14} value={dayNumber} onChange={(e) => setDayNumber(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white"/></label>
                  <label className="text-xs text-white/60">Label<input required maxLength={50} value={dayLabel} onChange={(e) => setDayLabel(e.target.value)} placeholder="e.g. Push Day" className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white"/></label>
                  <label className="text-xs text-white/60">Routine
                    <select required value={dayRoutineId} onChange={(e) => setDayRoutineId(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-xs text-white">
                      {routines.length === 0 ? <option value="">Create a routine first</option> : routines.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </label>
                  <div className="flex gap-2 sm:col-span-3"><button disabled={routines.length === 0} className="rounded-lg bg-[#ff4d0a] px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40">Add day</button><button type="button" onClick={() => setAddingDayCode(null)} className="text-xs text-white/50">Cancel</button></div>
                </form>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">{plan.days.map((day) => {
                const dayKey = `${plan.id}-${day.day_number}`
                const isExpanded = expandedDay === dayKey
                return <article key={day.day_number} className="rounded-xl bg-white/[.035] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Day {day.day_number} · {day.label}</p>
                      <button type="button" onClick={() => setExpandedDay(isExpanded ? null : dayKey)} className="mt-1 text-xs text-white/45 hover:text-white">
                        {day.routine.exercises.length} exercises · {isExpanded ? 'Hide' : 'View'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {plan.status === 'active' && !activeWorkout && <button disabled={startingPlanCode !== null} onClick={() => void startDay(plan, day)} className="rounded-lg bg-[#ff4d0a] px-3 py-2 text-xs font-bold text-black disabled:opacity-50">Start Day {day.day_number}</button>}
                      {plan.status === 'draft' && <button onClick={() => void removeDayFromPlan(plan.code, day.day_number)} aria-label={`Remove day ${day.day_number}`} className="rounded-lg p-1.5 text-white/45 hover:text-red-300"><Trash2 size={14}/></button>}
                    </div>
                  </div>
                  {isExpanded && <ul className="mt-3 space-y-1.5 border-t border-white/8 pt-3">{day.routine.exercises.map((item) => <li key={item.exercise_id} className="text-xs text-white/60">{item.exercise.name} <span className="text-white/35">· {item.sets} sets{item.target_reps ? ` × ${item.target_reps}` : ''}</span></li>)}</ul>}
                </article>
              })}</div>
            </section>
          })}</div>}
    </>}
    {trainTab === 'routines' && <RoutinesPanel token={token} routines={routines} exercises={exercises} onChanged={loadPlans} onError={setError} />}
    {trainTab === 'exercises' && <ExerciseLibraryPanel token={token} exercises={exercises} onChanged={loadPlans} onError={setError} />}
    {trainTab === 'history' && <SessionHistoryPanel token={token} />}
  </>
}

export function ConnectedEat({ token }: { token: string }) {
  const [date, setDate] = useState(localDate())
  const mealsPath = `/nutrition?start_date=${date}&end_date=${date}&page=1&page_size=100`
  const summaryPath = `/nutrition/summary?date=${date}`
  const [meals, setMeals] = useState<MealLog[]>(() => getCachedApi<PaginatedResponse<MealLog>>(mealsPath, token)?.data.data ?? [])
  const [summary, setSummary] = useState<NutritionSummary | null>(() => getCachedApi<NutritionSummary>(summaryPath, token)?.data ?? null)
  const [loading, setLoading] = useState(() => !getCachedApi(mealsPath, token) || !getCachedApi(summaryPath, token))
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [mealName, setMealName] = useState('')
  const [mealType, setMealType] = useState<MealLog['meal_type']>('lunch')
  const [calories, setCalories] = useState('')
  const [protein, setProtein] = useState('')
  const [carbs, setCarbs] = useState('')
  const [fats, setFats] = useState('')
  const [notes, setNotes] = useState('')
  const [editingMealId, setEditingMealId] = useState<string | null>(null)

  const loadMeals = () => {
    const cachedMeals = getCachedApi<PaginatedResponse<MealLog>>(mealsPath, token)
    const cachedSummary = getCachedApi<NutritionSummary>(summaryPath, token)
    if (cachedMeals) setMeals(cachedMeals.data.data)
    if (cachedSummary) setSummary(cachedSummary.data)
    if (!cachedMeals || !cachedSummary) setLoading(true)
    Promise.all([
      cachedApiRequest<PaginatedResponse<MealLog>>(mealsPath, token),
      cachedApiRequest<NutritionSummary>(summaryPath, token),
    ]).then(([mealResult, nutritionSummary]) => {
      setMeals(mealResult.data)
      setSummary(nutritionSummary)
      setError('')
    }).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : 'Could not load meals.')
    }).finally(() => setLoading(false))
  }

  useEffect(() => { loadMeals() }, [date, token])

  const saveMeal = async (event: FormEvent) => {
    event.preventDefault()
    const calNum = Number(calories)
    const proteinNum = Number(protein || 0)
    const carbsNum = Number(carbs || 0)
    const fatsNum = Number(fats || 0)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Select a valid date before logging a meal.')
      return
    }
    if (!mealName.trim()) {
      setError('Enter a meal name.')
      return
    }
    if (![calNum, proteinNum, carbsNum, fatsNum].every((n) => Number.isFinite(n) && n >= 0)) {
      setError('Calories and macros must be 0 or greater.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload = {
        meal_name: mealName.trim(),
        meal_type: mealType,
        calories: calNum,
        protein_g: proteinNum,
        carbs_g: carbsNum,
        fats_g: fatsNum,
        is_estimated: true,
        notes: notes.trim() || null,
      }
      if (editingMealId) {
        await apiRequest<MealLog>(`/nutrition/${editingMealId}`, token, {
          method: 'PATCH',
          body: payload,
        })
      } else {
        await apiRequest<MealLog>('/nutrition', token, {
          method: 'POST',
          body: {
            ...payload,
            timestamp: `${date}T12:00:00.000Z`,
          },
        })
      }
      setEditingMealId(null)
      setMealName('')
      setCalories('')
      setProtein('')
      setCarbs('')
      setFats('')
      setNotes('')
      setOpen(false)
      loadMeals()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this meal.')
    } finally {
      setSaving(false)
    }
  }

  const startEditMeal = (meal: MealLog) => {
    setEditingMealId(meal.id)
    setMealName(meal.meal_name)
    setMealType(meal.meal_type)
    setCalories(String(meal.calories))
    setProtein(String(meal.protein_g))
    setCarbs(String(meal.carbs_g))
    setFats(String(meal.fats_g))
    setNotes(meal.notes ?? '')
    setOpen(true)
  }

  const deleteMeal = async (meal: MealLog) => {
    try {
      await apiRequest(`/nutrition/${meal.id}`, token, { method: 'DELETE' })
      loadMeals()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete this meal.')
    }
  }

  const macroFields: { value: string; setValue: (value: string) => void; label: string }[] = [
    { value: protein, setValue: setProtein, label: 'Protein (g)' },
    { value: carbs, setValue: setCarbs, label: 'Carbs (g)' },
    { value: fats, setValue: setFats, label: 'Fat (g)' },
  ]

  return <>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs uppercase tracking-[.18em] text-white/40">Nourish your progress</p><h1 className="mt-2 text-3xl font-bold">Nutrition</h1></div>
      <div className="flex flex-wrap gap-2"><input type="date" aria-label="Nutrition date" value={date} onChange={(event) => setDate(event.target.value)} className="rounded-xl border border-white/10 bg-[#191919] px-3 py-2 text-sm text-white"/><button onClick={() => setOpen((value) => !value)} className="rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black"><Plus className="mr-1 inline" size={16}/>Log a meal</button></div>
    </div>
    {error && <ErrorNotice message={error}/>}
    <section className="mt-6 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-7">
      <div className="flex items-end justify-between"><div><p className="text-sm text-white/45">DAILY TOTAL</p><p className="mt-2 text-4xl font-bold">{Math.round(summary?.total_calories ?? 0).toLocaleString()}<span className="ml-2 text-sm font-normal text-white/40">kcal</span></p></div><span className="rounded-full bg-[#ff4d0a]/15 p-3 text-[#ff7040]"><Flame size={21}/></span></div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">{[
        { label: 'Protein', amount: summary?.total_protein_g, unit: 'g' },
        { label: 'Carbs', amount: summary?.total_carbs_g, unit: 'g' },
        { label: 'Fat', amount: summary?.total_fats_g, unit: 'g' },
        { label: 'Meals', amount: summary?.meal_count, unit: '' },
      ].map(({ label, amount, unit }) => <div key={label} className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-white/45">{label}</p><p className="mt-1 font-bold">{Math.round(Number(amount) || 0)}{unit}</p></div>)}</div>
    </section>
    {open && <form onSubmit={saveMeal} className="mt-4 grid gap-3 rounded-2xl border border-[#ff4d0a]/35 bg-[#191919] p-5 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs text-white/60 sm:col-span-2">Meal name<input required maxLength={200} value={mealName} onChange={(event) => setMealName(event.target.value)} placeholder="e.g. Chicken rice bowl" className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
      <label className="text-xs text-white/60">Meal type<select value={mealType} onChange={(event) => setMealType(event.target.value as MealLog['meal_type'])} className="mt-2 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm">{['breakfast', 'lunch', 'dinner', 'snack'].map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</select></label>
      <label className="text-xs text-white/60">Calories<input required type="number" min="0" step="any" value={calories} onChange={(event) => setCalories(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
      {macroFields.map(({ value, setValue, label }) => <label key={label} className="text-xs text-white/60">{label}<input type="number" min="0" step="any" value={value} onChange={(event) => setValue(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>)}
      <label className="text-xs text-white/60 sm:col-span-2 lg:col-span-4">Notes (optional)<input maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4"><button disabled={saving} className="rounded-lg bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">{saving ? 'Saving…' : 'Save meal'}</button><button type="button" onClick={() => setOpen(false)} className="text-sm text-white/50">Cancel</button><span className="text-xs text-white/35">Nutrition values are marked as estimates.</span></div>
    </form>}
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5"><h2 className="font-semibold">Meals on {new Date(`${date}T00:00:00`).toLocaleDateString()}</h2>
      {loading && <LoadingNotice message="Syncing meals…" />}
      {!loading && meals.length === 0
        ? <p className="mt-4 text-sm text-white/45">No meals logged for this day.</p>
        : meals.length > 0 && <div className="mt-4 flex flex-col divide-y divide-white/8">{meals.map((meal) => <div key={meal.id} className="flex items-center justify-between gap-3 py-4">
              <div className="flex min-w-0 items-center gap-3"><span className="rounded-lg bg-white/5 p-2 text-[#ff7040]"><Utensils size={16}/></span><div className="min-w-0"><p className="truncate text-sm font-medium">{meal.meal_name}</p><p className="text-xs capitalize text-white/40">{meal.meal_type}{meal.is_estimated ? ' · estimated' : ''}</p></div></div>
              <div className="flex shrink-0 items-center gap-2"><div className="text-right"><p className="text-sm font-semibold">{Math.round(meal.calories)} kcal</p><p className="text-xs text-white/40">{Math.round(meal.protein_g)}g protein</p></div><button onClick={() => startEditMeal(meal)} aria-label={`Edit ${meal.meal_name}`} className="rounded-lg p-2 text-white/40 hover:bg-white/5 hover:text-white"><Edit3 size={15}/></button><button onClick={() => void deleteMeal(meal)} aria-label={`Delete ${meal.meal_name}`} className="rounded-lg p-2 text-white/40 hover:bg-white/5 hover:text-red-300"><Trash2 size={15}/></button></div>
            </div>)}</div>}
    </section>
  </>
}

const BODY_PARTS = ['waist', 'chest', 'arms', 'body_fat', 'legs', 'calves', 'forearms'] as const
const MEASUREMENT_METRICS: { id: MeasurementMetric; label: string; kind: 'weight' | 'length' | 'percent' }[] = [
  { id: 'weight', label: 'Weight', kind: 'weight' },
  { id: 'waist', label: 'Waist', kind: 'length' },
  { id: 'chest', label: 'Chest', kind: 'length' },
  { id: 'arms', label: 'Arms', kind: 'length' },
  { id: 'legs', label: 'Legs', kind: 'length' },
  { id: 'calves', label: 'Calves', kind: 'length' },
  { id: 'forearms', label: 'Forearms', kind: 'length' },
  { id: 'body_fat', label: 'Body fat', kind: 'percent' },
]

export function ConnectedProgress({ token }: { token: string }) {
  const [report, setReport] = useState<ProgressReport | null>(() => getCachedApi<ProgressReport>('/reports/generate', token)?.data ?? null)
  const [goals, setGoals] = useState<Goal[]>(() => getCachedApi<PaginatedResponse<Goal>>('/goals?page=1&page_size=100', token)?.data.data ?? [])
  const [measurements, setMeasurements] = useState<Measurement[]>(() => getCachedApi<PaginatedResponse<Measurement>>('/measurements?page=1&page_size=100', token)?.data.data ?? [])
  const [goalType, setGoalType] = useState<GoalType>('weight')
  const [targetValue, setTargetValue] = useState('')
  const [goalUnit, setGoalUnit] = useState<'kg' | 'lbs' | 'cm' | 'in'>('kg')
  const [exerciseName, setExerciseName] = useState('')
  const [targetReps, setTargetReps] = useState('')
  const [workoutsPerWeek, setWorkoutsPerWeek] = useState('')
  const [bodyPart, setBodyPart] = useState<string>('waist')
  const [proteinTarget, setProteinTarget] = useState('')
  const [deadline, setDeadline] = useState('')
  const [metric, setMetric] = useState<MeasurementMetric>('weight')
  const [measureValue, setMeasureValue] = useState('')
  const [measureUnit, setMeasureUnit] = useState<'kg' | 'lbs' | 'cm' | 'in' | '%'>('kg')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(() => !getCachedApi('/reports/generate', token) || !getCachedApi('/goals?page=1&page_size=100', token))
  const [goalFormOpen, setGoalFormOpen] = useState(false)
  const [measureFormOpen, setMeasureFormOpen] = useState(false)

  const loadProgress = () => {
    if (!getCachedApi('/reports/generate', token) || !getCachedApi('/goals?page=1&page_size=100', token)) {
      setLoading(true)
    }
    Promise.all([
      cachedApiRequest<ProgressReport>('/reports/generate', token),
      cachedApiRequest<PaginatedResponse<Goal>>('/goals?page=1&page_size=100', token),
      cachedApiRequest<PaginatedResponse<Measurement>>('/measurements?page=1&page_size=100', token),
    ]).then(([nextReport, goalResult, measurementResult]) => {
      setReport(nextReport)
      setGoals(goalResult.data)
      setMeasurements(measurementResult.data)
      setError('')
    }).catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : 'Could not load progress.')
    }).finally(() => setLoading(false))
  }

  useEffect(() => { loadProgress() }, [token])

  const onGoalTypeChange = (nextType: GoalType) => {
    setGoalType(nextType)
    if (nextType === 'weight') setGoalUnit('kg')
    else if (nextType === 'body_measure') setGoalUnit(bodyPart === 'body_fat' ? 'cm' : 'cm')
  }

  const onMetricChange = (nextMetric: MeasurementMetric) => {
    setMetric(nextMetric)
    const meta = MEASUREMENT_METRICS.find((item) => item.id === nextMetric)
    if (meta?.kind === 'weight') setMeasureUnit('kg')
    else if (meta?.kind === 'percent') setMeasureUnit('%')
    else setMeasureUnit('cm')
  }

  const createGoal = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    try {
      const rawTarget = Number(targetValue)
      if (!Number.isFinite(rawTarget) || rawTarget <= 0) {
        throw new Error('Target value must be greater than 0.')
      }
      const payload: GoalCreatePayload = {
        goal_type: goalType,
        target_value: rawTarget,
        deadline: deadline || null,
      }
      if (goalType === 'weight') {
        payload.target_value = toKg(rawTarget, goalUnit === 'lbs' ? 'lbs' : 'kg')
      } else if (goalType === 'strength') {
        if (!exerciseName.trim()) throw new Error('Enter an exercise name for a strength goal.')
        const repsNum = Number(targetReps)
        if (!Number.isInteger(repsNum) || repsNum < 1) throw new Error('Target reps must be at least 1.')
        payload.exercise_name = exerciseName.trim()
        payload.target_reps = repsNum
      } else if (goalType === 'consistency') {
        const weeklyNum = Number(workoutsPerWeek)
        if (!Number.isInteger(weeklyNum) || weeklyNum < 1 || weeklyNum > 14) {
          throw new Error('Workouts per week must be between 1 and 14.')
        }
        payload.target_workouts_per_week = weeklyNum
      } else if (goalType === 'body_measure') {
        payload.body_part = bodyPart
        if (bodyPart !== 'body_fat') {
          payload.target_value = toCm(rawTarget, goalUnit === 'in' ? 'in' : 'cm')
        }
      } else if (goalType === 'nutrition') {
        const proteinNum = Number(proteinTarget)
        if (!Number.isFinite(proteinNum) || proteinNum < 0) {
          throw new Error('Protein target (g) must be 0 or greater.')
        }
        payload.protein_target_g = proteinNum
      }
      await apiRequest('/goals', token, { method: 'POST', body: payload })
      setTargetValue('')
      setExerciseName('')
      setTargetReps('')
      setWorkoutsPerWeek('')
      setProteinTarget('')
      setDeadline('')
      setGoalFormOpen(false)
      loadProgress()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create this goal.')
    }
  }

  const logMeasurement = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    try {
      const rawVal = Number(measureValue)
      if (!Number.isFinite(rawVal) || rawVal <= 0) {
        throw new Error('Enter a measurement value greater than 0.')
      }
      const meta = MEASUREMENT_METRICS.find((item) => item.id === metric)
      let backendValue = rawVal
      let backendUnit: 'kg' | 'cm' | '%' = 'cm'
      if (meta?.kind === 'weight') {
        backendValue = toKg(rawVal, measureUnit === 'lbs' ? 'lbs' : 'kg')
        backendUnit = 'kg'
      } else if (meta?.kind === 'percent') {
        backendUnit = '%'
      } else {
        backendValue = toCm(rawVal, measureUnit === 'in' ? 'in' : 'cm')
        backendUnit = 'cm'
      }
      await apiRequest('/measurements', token, {
        method: 'POST',
        body: { metric, value: backendValue, unit: backendUnit },
      })
      setMeasureValue('')
      setMeasureFormOpen(false)
      loadProgress()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this measurement.')
    }
  }

  const updateGoalStatus = async (goal: Goal, status: 'achieved' | 'abandoned') => {
    try {
      await apiRequest(`/goals/${goal.id}`, token, { method: 'PATCH', body: { status } })
      loadProgress()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this goal.')
    }
  }

  const deleteGoal = async (id: string) => {
    try {
      await apiRequest(`/goals/${id}`, token, { method: 'DELETE' })
      loadProgress()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete this goal.')
    }
  }

  const deleteMeasurement = async (id: string) => {
    try {
      await apiRequest(`/measurements/${id}`, token, { method: 'DELETE' })
      loadProgress()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete this measurement.')
    }
  }

  const activeMetricKind = MEASUREMENT_METRICS.find((item) => item.id === metric)?.kind ?? 'length'
  const [chartTab, setChartTab] = useState<'workouts' | 'body'>('workouts')
  const [goalFilter, setGoalFilter] = useState<'active' | 'all'>('active')
  const [chartMetric, setChartMetric] = useState<MeasurementMetric>('weight')
  const [workoutBuckets, setWorkoutBuckets] = useState<{ label: string; count: number }[]>([])

  useEffect(() => {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const dayMs = 86_400_000
    const completedTimes = (report?.session_history_30_days ?? [])
      .filter((s) => s.status === 'completed' && (s.completed_at || s.started_at))
      .map((s) => new Date((s.completed_at || s.started_at) as string).getTime())
      .filter((t) => !Number.isNaN(t))

    const buckets = [
      { label: '3w ago', start: todayStart - 27 * dayMs, end: todayStart - 20 * dayMs },
      { label: '2w ago', start: todayStart - 20 * dayMs, end: todayStart - 13 * dayMs },
      { label: 'Last wk', start: todayStart - 13 * dayMs, end: todayStart - 6 * dayMs },
      { label: 'This wk', start: todayStart - 6 * dayMs, end: todayStart + dayMs },
    ].map((b) => ({
      label: b.label,
      count: completedTimes.filter((t) => t >= b.start && t < b.end).length,
    }))
    setWorkoutBuckets(buckets)
  }, [report?.session_history_30_days])

  const loggedMetrics = useMemo(() => {
    const seen = new Set<MeasurementMetric>()
    for (const m of measurements) seen.add(m.metric)
    return Array.from(seen)
  }, [measurements])

  useEffect(() => {
    if (loggedMetrics.length > 0 && !loggedMetrics.includes(chartMetric)) {
      setChartMetric(loggedMetrics[0])
    }
  }, [loggedMetrics, chartMetric])

  const latestByMetric = useMemo(() => {
    const map = new Map<MeasurementMetric, Measurement>()
    for (const m of measurements) {
      if (!map.has(m.metric)) map.set(m.metric, m)
    }
    return Array.from(map.values())
  }, [measurements])

  const bodySeries = useMemo(
    () =>
      [...measurements]
        .filter((m) => m.metric === chartMetric)
        .slice(0, 10)
        .reverse(),
    [measurements, chartMetric],
  )

  const reportGoalById = useMemo(
    () => new Map((report?.goals ?? []).map((g) => [g.id, g])),
    [report?.goals],
  )

  const visibleGoals = useMemo(
    () => (goalFilter === 'active' ? goals.filter((g) => g.status === 'active') : goals),
    [goals, goalFilter],
  )

  const completedCount30 = report?.session_history_30_days.filter((item) => item.status === 'completed').length ?? 0
  const activeGoalCount = goals.filter((g) => g.status === 'active').length
  const achievedGoalCount = goals.filter((g) => g.status === 'achieved').length
  const maxWorkoutBucket = Math.max(1, ...workoutBuckets.map((b) => b.count))
  const minBodyVal = bodySeries.length ? Math.min(...bodySeries.map((b) => b.value)) : 0
  const maxBodyVal = bodySeries.length ? Math.max(...bodySeries.map((b) => b.value)) : 1

  return <>
    <div><p className="text-xs uppercase tracking-[.18em] text-white/40">Your journey, in motion</p><h1 className="mt-2 text-3xl font-bold">Progress</h1></div>
    {error && <ErrorNotice message={error}/>}
    {loading && <LoadingNotice message="Syncing progress…" />}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
          <p className="text-xs uppercase tracking-wider text-white/45">Workouts (30 days)</p>
          <p className="mt-2 text-2xl font-bold">{completedCount30}</p>
          <p className="mt-1 text-xs text-white/40">Completed sessions</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
          <p className="text-xs uppercase tracking-wider text-white/45">Daily fuel avg (30d)</p>
          <p className="mt-2 text-2xl font-bold">{Math.round(report?.nutrition_summary_30_days.avg_daily_calories ?? 0).toLocaleString()} <span className="text-sm font-medium text-white/40">kcal</span></p>
          <p className="mt-1 text-xs text-white/40">{report?.nutrition_summary_30_days.meal_count ?? 0} meals logged</p>
        </article>
        <article className="rounded-2xl border border-white/10 bg-[#191919] p-5">
          <p className="text-xs uppercase tracking-wider text-white/45">Goals</p>
          <p className="mt-2 text-2xl font-bold">{activeGoalCount} <span className="text-sm font-medium text-white/40">active</span></p>
          <p className="mt-1 text-xs text-white/40">{achievedGoalCount} achieved</p>
        </article>
      </div>

      <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-white/40">Momentum</p>
            <h2 className="mt-1 text-lg font-bold">{chartTab === 'workouts' ? 'Weekly training consistency' : 'Body trend'}</h2>
          </div>
          <div className="flex gap-1.5 rounded-xl bg-black/30 p-1">
            <button type="button" onClick={() => setChartTab('workouts')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${chartTab === 'workouts' ? 'bg-[#ff4d0a] text-black' : 'text-white/60 hover:text-white'}`}>Workouts</button>
            <button type="button" onClick={() => setChartTab('body')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${chartTab === 'body' ? 'bg-[#ff4d0a] text-black' : 'text-white/60 hover:text-white'}`}>Body</button>
          </div>
        </div>
        {chartTab === 'workouts' ? (
          <div className="mt-5 grid h-44 grid-cols-4 items-end gap-3 rounded-xl bg-white/[.03] p-4">
            {workoutBuckets.map((b, idx) => (
              <div key={b.label} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="text-xs font-semibold text-white/75">{b.count}</span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all ${idx === workoutBuckets.length - 1 ? 'bg-[#ff4d0a]' : 'bg-[#ff4d0a]/40'}`}
                    style={{ height: `${b.count === 0 ? 6 : Math.max(16, (b.count / maxWorkoutBucket) * 100)}%` }}
                  />
                </div>
                <span className="text-[11px] text-white/45">{b.label}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4">
            {loggedMetrics.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {loggedMetrics.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMetric(m)}
                    className={`rounded-full border px-3 py-1 text-xs capitalize ${chartMetric === m ? 'border-[#ff4d0a] bg-[#ff4d0a]/15 text-white' : 'border-white/10 text-white/55 hover:text-white'}`}
                  >
                    {m.replace('_', ' ')}
                  </button>
                ))}
              </div>
            )}
            {bodySeries.length === 0 ? (
              <p className="rounded-xl bg-white/[.03] p-6 text-center text-sm text-white/45">Log a measurement below to see your trend.</p>
            ) : (
              <div className="flex h-44 items-end gap-2 rounded-xl bg-white/[.03] p-4">
                {bodySeries.map((pt, idx) => {
                  const span = maxBodyVal - minBodyVal
                  const pct = span > 0 ? 30 + ((pt.value - minBodyVal) / span) * 70 : 65
                  return (
                    <div key={pt.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                      <span className="text-[11px] font-semibold text-white/75">{pt.value}</span>
                      <div className="flex w-full flex-1 items-end">
                        <div className={`w-full rounded-t-md ${idx === bodySeries.length - 1 ? 'bg-[#ff4d0a]' : 'bg-[#ff4d0a]/40'}`} style={{ height: `${pct}%` }} />
                      </div>
                      <span className="text-[10px] text-white/35">{new Date(pt.logged_at).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#191919] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold">Goals</h2>
              <div className="flex gap-1 rounded-lg bg-black/30 p-0.5 text-[11px]">
                <button type="button" onClick={() => setGoalFilter('active')} className={`rounded-md px-2 py-1 ${goalFilter === 'active' ? 'bg-white/15 text-white' : 'text-white/45'}`}>Active</button>
                <button type="button" onClick={() => setGoalFilter('all')} className={`rounded-md px-2 py-1 ${goalFilter === 'all' ? 'bg-white/15 text-white' : 'text-white/45'}`}>All</button>
              </div>
            </div>
            <button onClick={() => setGoalFormOpen((v) => !v)} className="rounded-lg bg-[#ff4d0a] px-3 py-1.5 text-xs font-bold text-black"><Plus className="mr-1 inline" size={14}/>{goalFormOpen ? 'Close' : 'Add goal'}</button>
          </div>
          {goalFormOpen && <form onSubmit={createGoal} className="mt-4 grid gap-3 rounded-xl border border-[#ff4d0a]/30 bg-black/25 p-4 sm:grid-cols-2">
            <label className="text-xs text-white/50">Goal type
              <select value={goalType} onChange={(event) => onGoalTypeChange(event.target.value as GoalType)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm text-white">
                <option value="weight">Weight (kg)</option>
                <option value="strength">Strength</option>
                <option value="consistency">Consistency</option>
                <option value="body_measure">Body measurement</option>
                <option value="nutrition">Nutrition</option>
              </select>
            </label>
            <label className="text-xs text-white/50">{goalType === 'weight' ? `Target weight (${goalUnit})` : goalType === 'body_measure' ? `Target (${bodyPart === 'body_fat' ? '%' : goalUnit})` : goalType === 'nutrition' ? 'Target calories' : goalType === 'consistency' ? 'Target weeks / total' : 'Target weight (kg)'}
              <div className="mt-2 flex gap-2">
                <input required type="number" min="0.1" step="any" value={targetValue} onChange={(event) => setTargetValue(event.target.value)} className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/>
                {(goalType === 'weight' || (goalType === 'body_measure' && bodyPart !== 'body_fat')) && (
                  <select aria-label="Goal unit" value={goalUnit} onChange={(event) => setGoalUnit(event.target.value as 'kg' | 'lbs' | 'cm' | 'in')} className="rounded-lg border border-white/10 bg-[#222] px-2.5 py-2.5 text-sm text-white">
                    {goalType === 'weight' ? <><option value="kg">kg</option><option value="lbs">lbs</option></> : <><option value="cm">cm</option><option value="in">in</option></>}
                  </select>
                )}
              </div>
            </label>
            {goalType === 'strength' && <>
              <label className="text-xs text-white/50">Exercise name<input required value={exerciseName} onChange={(event) => setExerciseName(event.target.value)} placeholder="e.g. Bench press" className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
              <label className="text-xs text-white/50">Target reps<input required type="number" min="1" step="1" value={targetReps} onChange={(event) => setTargetReps(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
            </>}
            {goalType === 'consistency' && (
              <label className="text-xs text-white/50">Workouts per week (1–14)<input required type="number" min="1" max="14" step="1" value={workoutsPerWeek} onChange={(event) => setWorkoutsPerWeek(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
            )}
            {goalType === 'body_measure' && (
              <label className="text-xs text-white/50">Body part
                <select value={bodyPart} onChange={(event) => setBodyPart(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm capitalize text-white">
                  {BODY_PARTS.map((part) => <option key={part} value={part}>{part.replace('_', ' ')}</option>)}
                </select>
              </label>
            )}
            {goalType === 'nutrition' && (
              <label className="text-xs text-white/50">Protein target (g)<input required type="number" min="0" step="any" value={proteinTarget} onChange={(event) => setProteinTarget(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
            )}
            <label className="text-xs text-white/50">Deadline (optional)<input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label>
            <button className="self-end rounded-lg bg-[#ff4d0a] px-3 py-2.5 text-sm font-bold text-black">Save goal</button>
          </form>}
          {visibleGoals.length === 0 ? <p className="mt-4 text-sm text-white/45">{goalFilter === 'active' ? 'No active goals.' : 'No goals yet.'}</p> : (
            <div className="mt-4 space-y-2.5">
              {visibleGoals.map((goal) => {
                const rg = reportGoalById.get(goal.id)
                const pct = rg?.progress != null ? Math.max(0, Math.min(100, Math.round(rg.progress * 100))) : null
                return (
                  <div key={goal.id} className="rounded-xl bg-white/[.035] p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold capitalize">
                            {goal.goal_type.replace('_', ' ')} · target {goal.target_value}
                            {goal.exercise_name ? ` (${goal.exercise_name})` : goal.body_part ? ` (${goal.body_part.replace('_', ' ')})` : ''}
                          </p>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            goal.status === 'achieved' ? 'bg-emerald-500/20 text-emerald-300' : goal.status === 'abandoned' ? 'bg-white/10 text-white/45' : 'bg-[#ff4d0a]/15 text-[#ff7040]'
                          }`}>
                            {goal.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/45">
                          {rg?.current_value != null ? `Current: ${rg.current_value}` : 'Tracking'}
                          {pct != null ? ` · ${pct}%` : ''}
                          {goal.deadline ? ` · due ${goal.deadline}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {goal.status === 'active' && <>
                          <button onClick={() => void updateGoalStatus(goal, 'achieved')} aria-label="Mark goal achieved" className="rounded-lg p-1.5 text-[#ff7040] hover:bg-[#ff4d0a]/10"><Check size={16}/></button>
                          <button onClick={() => void updateGoalStatus(goal, 'abandoned')} aria-label="Abandon goal" className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-amber-300"><X size={15}/></button>
                        </>}
                        <button onClick={() => void deleteGoal(goal.id)} aria-label="Delete goal" className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-red-300"><Trash2 size={14}/></button>
                      </div>
                    </div>
                    {pct != null && (
                      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full rounded-full transition-all ${goal.status === 'achieved' ? 'bg-emerald-400' : 'bg-[#ff4d0a]'}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
        <section className="rounded-2xl border border-white/10 bg-[#191919] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Body measurements</h2>
            <button onClick={() => setMeasureFormOpen((v) => !v)} className="rounded-lg border border-[#ff7040]/40 px-3 py-1.5 text-xs font-semibold text-[#ff7040]"><Plus className="mr-1 inline" size={14}/>{measureFormOpen ? 'Close' : 'Log'}</button>
          </div>
          {latestByMetric.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {latestByMetric.map((m) => (
                <div key={m.id} className="rounded-xl border border-white/8 bg-white/[.03] px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-white/40">{m.metric.replace('_', ' ')}</p>
                  <p className="mt-0.5 text-sm font-bold">{m.value} <span className="text-xs font-normal text-white/50">{m.unit}</span></p>
                </div>
              ))}
            </div>
          )}
          {measureFormOpen && <form onSubmit={logMeasurement} className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-[#ff4d0a]/30 bg-black/25 p-4">
            <label className="text-xs text-white/50">Metric
              <select value={metric} onChange={(event) => onMetricChange(event.target.value as MeasurementMetric)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm text-white">
                {MEASUREMENT_METRICS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-white/50">Value
              <input required type="number" min="0.1" step="any" value={measureValue} onChange={(event) => setMeasureValue(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/>
            </label>
            {activeMetricKind !== 'percent' && (
              <label className="text-xs text-white/50">Unit
                <select aria-label="Measurement unit" value={measureUnit} onChange={(event) => setMeasureUnit(event.target.value as 'kg' | 'lbs' | 'cm' | 'in')} className="mt-2 rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm text-white">
                  {activeMetricKind === 'weight' ? <><option value="kg">kg</option><option value="lbs">lbs</option></> : <><option value="cm">cm</option><option value="in">in</option></>}
                </select>
              </label>
            )}
            <button className="rounded-lg bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black">Save</button>
          </form>}
          {measurements.length === 0 ? <p className="mt-4 text-sm text-white/45">No measurements recorded.</p> : <ul className="mt-4 divide-y divide-white/8">{measurements.slice(0, 8).map((measurement) => <li key={measurement.id} className="flex items-center justify-between py-3 text-sm"><span className="capitalize text-white/70">{measurement.metric.replace('_', ' ')}</span><span className="flex items-center gap-2">{measurement.value} {measurement.unit} <span className="text-xs text-white/35">{new Date(measurement.logged_at).toLocaleDateString()}</span><button onClick={() => void deleteMeasurement(measurement.id)} aria-label={`Delete ${measurement.metric}`} className="rounded p-1 text-white/40 hover:text-red-300"><Trash2 size={14}/></button></span></li>)}</ul>}
        </section>
      </div>
  </>
}

const COACH_SLASH_COMMANDS = [
  { cmd: '/plan', label: 'Create or update a workout plan', prompt: 'Create a workout plan for me', planPrompt: 'Update this plan based on my current goals' },
  { cmd: '/revise', label: 'Revise a mentioned @plan', prompt: 'Revise my workout plan: ', planPrompt: 'Revise this plan: ' },
  { cmd: '/explain', label: 'Explain structure & progression', prompt: 'Explain my workout plan structure and progression', planPrompt: 'Explain the structure and progression of this plan' },
  { cmd: '/swap', label: 'Swap exercises in a plan', prompt: 'Suggest exercise alternatives for my plan', planPrompt: 'Suggest exercise alternatives for this plan' },
  { cmd: '/assessment', label: 'Start onboarding assessment', prompt: 'Start my onboarding assessment' },
  { cmd: '/reassess', label: 'Start reassessment check-in', prompt: 'I need a reassessment check-in' },
  { cmd: '/goal', label: 'Set a fitness goal', prompt: 'Help me set a simple first goal' },
  { cmd: '/progress', label: 'Review recent progress', prompt: 'How am I progressing with my workouts and goals?' },
] as const

export function ConnectedCoach({
  token,
  initialPrompt,
  onPromptUsed,
  onPlansChanged,
}: {
  token: string
  initialPrompt: string
  onPromptUsed: () => void
  onPlansChanged: () => void
}) {
  const DEFAULT_GREETING: ChatMessage = {
    role: 'assistant',
    content: 'Hey! Tell me what you would like to work on. Type @ to mention a plan or / for quick coach commands.',
  }
  const cacheStorageKey = `vytal_coach_cache_${token.slice(-12)}`

  const [messages, setMessages] = useState<ChatMessage[]>([DEFAULT_GREETING])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [error, setError] = useState('')
  const [planCodes, setPlanCodes] = useState<WorkoutPlanCode[]>([])
  const [historyPage, setHistoryPage] = useState(1)
  const [historyHasNext, setHistoryHasNext] = useState(false)
  const [inspectedPlan, setInspectedPlan] = useState<WorkoutPlan | null>(null)
  const [coachHints, setCoachHints] = useState<{ label: string; prompt: string; text: string }[]>([])
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [acIndex, setAcIndex] = useState(0)
  const [showJumpToLatest, setShowJumpToLatest] = useState(false)
  const messagesContainerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const saveChatCache = (nextMessages: ChatMessage[], page = historyPage, hasNext = historyHasNext) => {
    try {
      const trimmed = nextMessages.slice(-60)
      window.localStorage.setItem(cacheStorageKey, JSON.stringify({ messages: trimmed, page, hasNext }))
    } catch {
      // Ignore storage quota/availability errors
    }
  }

  const clearChatCache = () => {
    try {
      window.localStorage.removeItem(cacheStorageKey)
    } catch {
      // Ignore storage errors
    }
  }

  useEffect(() => {
    if (initialPrompt) {
      setText(initialPrompt)
      onPromptUsed()
    }
  }, [initialPrompt, onPromptUsed])

  const refreshHintsAndCodes = () => {
    Promise.all([
      cachedApiRequest<WorkoutPlanCode[]>('/workout-plans/codes', token).catch(() => []),
      cachedApiRequest<{ created_at: string }>('/assessments/latest', token).catch(() => null),
      cachedApiRequest<PaginatedResponse<Goal>>('/goals?status=active&page=1&page_size=20', token).catch(() => null),
    ]).then(([codes, latestAssessment, activeGoals]) => {
      setPlanCodes(codes)
      const nextHints: { label: string; prompt: string; text: string }[] = []
      if (!latestAssessment) {
        nextHints.push({
          label: 'Start assessment',
          prompt: 'Start my onboarding assessment',
          text: 'No assessment found. Start with the guided onboarding assessment in chat.',
        })
      } else {
        const ageDays = Math.floor((Date.now() - new Date(latestAssessment.created_at).getTime()) / 86_400_000)
        if (ageDays >= 30) {
          nextHints.push({
            label: 'Reassessment check-in',
            prompt: 'I need a reassessment check-in',
            text: `Your latest assessment is ${ageDays} days old.`,
          })
        }
        if ((activeGoals?.data?.length ?? 0) === 0) {
          nextHints.push({
            label: 'Set first goal',
            prompt: 'Help me set a simple first goal',
            text: 'No active goal found. Set a simple first goal to personalize your plan.',
          })
        }
      }
      setCoachHints(nextHints)
    })
  }

  type HistoryApiRow = {
    role: 'assistant' | 'user'
    content: string
    draft?: DraftPayload | null
    form?: ChatForm | null
    form_submission?: FormSubmissionSummary | null
    created_at?: string
  }

  const mapHistoryRows = (rows: HistoryApiRow[]): ChatMessage[] =>
    [...rows].reverse().map((m) => ({
      role: m.role,
      content: m.content,
      draft: m.draft ?? null,
      form: m.form ?? null,
      formSubmission: m.form_submission ?? null,
      createdAt: m.created_at,
    }))

  useEffect(() => {
    let active = true
    let hydratedFromCache = false
    try {
      const raw = window.localStorage.getItem(cacheStorageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as { messages?: ChatMessage[]; page?: number; hasNext?: boolean }
        if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          setMessages(parsed.messages)
          setHistoryPage(parsed.page ?? 1)
          setHistoryHasNext(Boolean(parsed.hasNext))
          setHistoryLoaded(true)
          hydratedFromCache = true
        }
      }
    } catch {
      // Ignore malformed local cache
    }
    const cachedHistory = getCachedApi<PaginatedResponse<HistoryApiRow>>('/chat/history?page=1&page_size=20', token)
    if (cachedHistory && cachedHistory.data.data.length > 0) {
      setMessages(mapHistoryRows(cachedHistory.data.data))
      setHistoryPage(cachedHistory.data.pagination.page)
      setHistoryHasNext(cachedHistory.data.pagination.has_next)
      setHistoryLoaded(true)
      hydratedFromCache = true
    }
    if (hydratedFromCache) setLoadingHistory(false)
    refreshHintsAndCodes()
    cachedApiRequest<PaginatedResponse<HistoryApiRow>>('/chat/history?page=1&page_size=20', token)
      .then((response) => {
        if (!active) return
        setHistoryPage(response.pagination.page)
        setHistoryHasNext(response.pagination.has_next)
        if (response.data.length > 0) {
          const mapped = mapHistoryRows(response.data)
          setMessages(mapped)
          saveChatCache(mapped, response.pagination.page, response.pagination.has_next)
        }
        setHistoryLoaded(true)
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load chat history.')
      })
      .finally(() => {
        if (active) setLoadingHistory(false)
      })
    return () => { active = false }
  }, [token])

  const scrollChatToBottom = useCallback((behavior: ScrollBehavior) => {
    const messagesContainer = messagesContainerRef.current
    if (messagesContainer) {
      messagesContainer.scrollTo({ top: messagesContainer.scrollHeight, behavior })
    }
    inputRef.current?.scrollIntoView({ behavior, block: 'nearest' })
  }, [])

  const latestMessage = messages[messages.length - 1]
  useEffect(() => {
    if (!historyLoaded) return
    const frame = window.requestAnimationFrame(() => scrollChatToBottom('auto'))
    return () => window.cancelAnimationFrame(frame)
  }, [historyLoaded, latestMessage, scrollChatToBottom])

  const loadOlderHistory = async () => {
    if (!historyHasNext || busy) return
    try {
      const nextPage = historyPage + 1
      const response = await apiRequest<PaginatedResponse<HistoryApiRow>>(`/chat/history?page=${nextPage}&page_size=20`, token)
      setMessages((current) => {
        const next = [...mapHistoryRows(response.data), ...current]
        saveChatCache(next, response.pagination.page, response.pagination.has_next)
        return next
      })
      setHistoryPage(response.pagination.page)
      setHistoryHasNext(response.pagination.has_next)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load older messages.')
    }
  }

  const clearHistory = async () => {
    if (busy || clearing) return
    setClearing(true)
    try {
      await apiRequest('/chat/history', token, { method: 'DELETE' })
      clearChatCache()
      invalidateApiCache(['/chat'])
      const resetMessages: ChatMessage[] = [{ role: 'assistant', content: 'Chat cleared. What would you like to work on today?' }]
      setMessages(resetMessages)
      setHistoryPage(1)
      setHistoryHasNext(false)
      setInspectedPlan(null)
      setConfirmClear(false)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not clear chat history.')
    } finally {
      setClearing(false)
    }
  }

  const sendMessage = async (message: string, formSubmission?: FormSubmissionSummary, sourceMessageIndex?: number) => {
    const content = message.trim()
    if (!content || busy) return
    setMessages((current) => [
      ...current.map((item, idx) => (idx === sourceMessageIndex ? { ...item, formSubmitted: true } : item)),
      { role: 'user', content, formSubmission: formSubmission ?? null, createdAt: new Date().toISOString() },
      { role: 'assistant', content: '', createdAt: new Date().toISOString() },
    ])
    setText('')
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: content, ...(formSubmission ? { form_submission: formSubmission } : {}) }),
      })
      if (!response.ok) {
        const textBody = await response.text()
        let detail = textBody
        try {
          const payload = JSON.parse(textBody) as { error?: { message?: string }; detail?: string }
          detail = payload.error?.message ?? payload.detail ?? textBody
        } catch {
          detail = textBody || `Chat request failed (${response.status}).`
        }
        throw new Error(detail)
      }
      if (!response.body) throw new Error('The backend did not return a chat stream.')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let answer = ''
      let sawDraftOrForm = false
      const updateLastAssistant = (patch: Partial<ChatMessage>) => {
        setMessages((current) => {
          const updated = [...current]
          const last = updated[updated.length - 1]
          if (last?.role === 'assistant') {
            updated[updated.length - 1] = { ...last, ...patch }
          }
          return updated
        })
      }
      const readEvent = (block: string) => {
        const lines = block.split(/\r?\n/)
        const eventType = lines.find((line) => line.startsWith('event:'))?.slice(6).trim()
        const data = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, '')).join('\n')
        if (eventType === 'token') {
          answer += data
          updateLastAssistant({ content: answer })
        } else if (eventType === 'draft' || eventType === 'form') {
          let parsed: unknown
          try { parsed = JSON.parse(data) } catch { throw new Error(`The backend returned an invalid ${eventType} event.`) }
          sawDraftOrForm = true
          if (eventType === 'draft') updateLastAssistant({ draft: parsed as DraftPayload })
          else updateLastAssistant({ form: parsed as ChatForm })
        } else if (eventType === 'error') {
          let detail = data
          try {
            const parsed = JSON.parse(data) as { message?: string; detail?: string }
            detail = parsed.message ?? parsed.detail ?? data
          } catch {}
          throw new Error(detail || 'Coach returned an error.')
        } else if (eventType === 'done') {
          if (!answer && !sawDraftOrForm) {
            throw new Error('The coach did not return a response. Please try again.')
          }
        }
      }
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
        let separator = buffer.indexOf('\n\n')
        while (separator !== -1) {
          readEvent(buffer.slice(0, separator))
          buffer = buffer.slice(separator + 2)
          separator = buffer.indexOf('\n\n')
        }
      }
      buffer += decoder.decode()
      if (buffer.trim()) readEvent(buffer)
      invalidateApiCache(['/chat'])
      setMessages((current) => {
        saveChatCache(current)
        return current
      })
      if (sawDraftOrForm) {
        invalidateApiCache(['/workout-plans', '/goals', '/assessments', '/reports'])
        refreshHintsAndCodes()
      }
    } catch (requestError) {
      const messageText = requestError instanceof Error ? requestError.message : 'Could not send this message.'
      setError(messageText)
      setMessages((current) => current.filter((item, index) => !(index === current.length - 1 && item.role === 'assistant' && !item.content && !item.draft && !item.form)))
    } finally {
      setBusy(false)
    }
  }

  const submitFormValues = (form: ChatForm, values: Record<string, unknown>, messageIndex: number) => {
    const summary = `Submitted ${form.template || form.context || 'questionnaire'} form`
    void sendMessage(summary, {
      form_id: form.form_id,
      context: form.context,
      template: form.template ?? null,
      values,
    }, messageIndex)
  }

  const handleDraftAction = async (code: string, action: 'view' | 'active' | 'delete') => {
    try {
      if (action === 'view') {
        const plan = await apiRequest<WorkoutPlan>(`/workout-plans/${encodeURIComponent(code)}`, token)
        setInspectedPlan(plan)
        return
      }
      if (action === 'active') {
        await apiRequest(`/workout-plans/${encodeURIComponent(code)}`, token, { method: 'PATCH', body: { status: 'active' } })
        setMessages((current) => [...current, { role: 'assistant', content: `Plan @${code} activated. You can start its sessions from Train.` }])
      } else {
        await apiRequest(`/workout-plans/${encodeURIComponent(code)}`, token, { method: 'DELETE' })
        setMessages((current) => [...current, { role: 'assistant', content: `Draft @${code} discarded.` }])
      }
      setInspectedPlan(null)
      refreshHintsAndCodes()
      onPlansChanged()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this plan.')
    }
  }

  const mentionMatch = text.match(/(?:^|\s)@([^\s]*)$/)
  const slashMatch = !mentionMatch ? text.match(/(?:^|\s)\/([^\s]*)$/) : null
  const hasMentionInText = /(?:^|\s)@[A-Za-z0-9_-]+/.test(text)

  const filteredPlanOptions = useMemo(() => {
    if (!mentionMatch) return []
    const q = mentionMatch[1].toLowerCase()
    return planCodes.filter((p) => !q || p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
  }, [mentionMatch, planCodes])

  const filteredSlashOptions = useMemo(() => {
    if (!slashMatch) return []
    const q = slashMatch[1].toLowerCase()
    return COACH_SLASH_COMMANDS.filter(
      (c) => !q || c.cmd.slice(1).toLowerCase().includes(q) || c.label.toLowerCase().includes(q),
    )
  }, [slashMatch])

  const activeAcKind = mentionMatch && filteredPlanOptions.length > 0 ? 'mention' : slashMatch && filteredSlashOptions.length > 0 ? 'slash' : null

  useEffect(() => {
    setAcIndex(0)
  }, [text])

  const applyMentionOption = (code: string) => {
    setText((prev) => prev.replace(/(?:^|\s)@([^\s]*)$/, (m) => `${m.startsWith(' ') ? ' ' : ''}@${code} `))
    inputRef.current?.focus()
  }

  const applySlashOption = (cmd: (typeof COACH_SLASH_COMMANDS)[number]) => {
    const replacement = hasMentionInText && 'planPrompt' in cmd ? cmd.planPrompt : cmd.prompt
    setText((prev) => prev.replace(/(?:^|\s)\/([^\s]*)$/, (m) => `${m.startsWith(' ') ? ' ' : ''}${replacement}`))
    inputRef.current?.focus()
  }

  const expandSlashBeforeSend = (raw: string) => {
    const hasMention = /(?:^|\s)@[A-Za-z0-9_-]+/.test(raw)
    return raw.replace(/(?:^|\s)(\/[a-z]+)\b/i, (full, tokenCmd: string) => {
      const found = COACH_SLASH_COMMANDS.find((c) => c.cmd === tokenCmd.toLowerCase())
      if (!found) return full
      const prefix = full.startsWith(' ') ? ' ' : ''
      const expanded = hasMention && 'planPrompt' in found ? found.planPrompt : found.prompt
      return `${prefix}${expanded}`
    })
  }

  return <div className="flex h-[calc(100dvh-11rem)] min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#191919] lg:h-[calc(100dvh-5rem)]">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/8 p-5">
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-[#ff4d0a]/15 p-2 text-[#ff7040]"><Sparkles size={19}/></span>
        <div>
          <h1 className="font-bold">VYTAL Coach</h1>
          <p className="text-xs text-white/40">Type @ to mention a plan · Type / for slash commands</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {loadingHistory && <LoadingNotice message="Syncing chat…" />}
        {historyHasNext && <button onClick={() => void loadOlderHistory()} disabled={busy} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:text-white disabled:opacity-40">Load older</button>}
      </div>
    </header>
    {coachHints.length > 0 && (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-white/[.03] px-5 py-3 text-xs">
        <p className="text-white/80">{coachHints.map((h) => h.text).join(' ')}</p>
        <div className="flex flex-wrap gap-2">
          {coachHints.map((h) => (
            <button key={h.label} type="button" onClick={() => void sendMessage(h.prompt)} disabled={busy} className="rounded-lg bg-[#e85d2a] px-3 py-1.5 font-semibold text-white hover:bg-[#f06b3a] disabled:opacity-40">{h.label}</button>
          ))}
        </div>
      </div>
    )}
    <div className="relative min-h-0 flex-1">
      <div
        ref={messagesContainerRef}
        onScroll={(event) => {
          const element = event.currentTarget
          setShowJumpToLatest(element.scrollHeight - element.scrollTop - element.clientHeight > 120)
        }}
        className="h-full space-y-4 overflow-y-auto p-4 sm:p-6"
      >
      {messages.map((message, index) => (
        <div key={`${index}-${message.role}`} className="space-y-2">
          <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl p-4 text-sm leading-relaxed ${message.role === 'user' ? 'ml-auto border border-[#e85d2a]/35 bg-[#e85d2a]/15 text-white/95' : 'bg-white/[.055] text-white/90'}`}>
            {message.content || 'Thinking…'}
            {message.formSubmission && (
              <div className="mt-2 rounded-lg bg-black/25 p-2.5 text-xs">
                <p className="font-semibold text-white/85">Submitted {message.formSubmission.template || message.formSubmission.context}</p>
                <div className="mt-1 space-y-0.5 text-white/70">
                  {Object.entries(message.formSubmission.values).map(([k, v]) => (
                    <div key={k}>{k}: {Array.isArray(v) ? v.join(', ') : String(v ?? '—')}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
          {message.draft && (
            <section className="max-w-[88%] rounded-xl border border-white/12 bg-white/[.035] p-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#f08b65]">Workout plan draft · @{message.draft.code}</p>
              <h2 className="mt-1 font-semibold text-white/95">{message.draft.data?.name || 'AI-generated workout plan'}</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => void handleDraftAction(message.draft!.code, 'view')} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/80 hover:border-white/30 hover:text-white">View plan</button>
                <button onClick={() => void handleDraftAction(message.draft!.code, 'active')} className="rounded-lg bg-[#e85d2a] px-3 py-2 text-xs font-semibold text-white hover:bg-[#f06b3a]">Activate draft</button>
                <button onClick={() => void handleDraftAction(message.draft!.code, 'delete')} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/65 hover:text-red-300">Discard draft</button>
              </div>
            </section>
          )}
          {message.form && !message.formSubmitted && (
            <div className="max-w-[88%]">
              <ChatFormCard form={message.form} busy={busy} onSubmit={(values) => submitFormValues(message.form!, values, index)} />
            </div>
          )}
        </div>
      ))}
      {inspectedPlan && (
        <section className="rounded-xl border border-white/15 bg-black/30 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">{inspectedPlan.name} (@{inspectedPlan.code}) · {inspectedPlan.status}</h3>
            <button onClick={() => setInspectedPlan(null)} className="text-xs text-white/50 hover:text-white">Close</button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {inspectedPlan.days.map((d) => (
              <div key={d.day_number} className="rounded-lg bg-white/[.04] p-3 text-xs">
                <p className="font-semibold">Day {d.day_number}: {d.label}</p>
                <ul className="mt-1.5 space-y-0.5 text-white/60">
                  {d.routine.exercises.map((ex) => <li key={ex.exercise_id}>{ex.exercise.name} · {ex.sets} sets</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
      {error && <ErrorNotice message={error}/>}
      {busy && <p className="text-xs text-white/40">Your coach is thinking…</p>}
      </div>
      {showJumpToLatest && (
        <button
          type="button"
          onClick={() => scrollChatToBottom('smooth')}
          className="absolute bottom-4 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#252525] px-4 py-2 text-xs font-medium text-white shadow-xl transition hover:border-[#ff4d0a]/60 hover:text-white"
        >
          <ChevronDown size={16} aria-hidden="true" />
          Jump to latest
        </button>
      )}
    </div>
    <div className="relative shrink-0 border-t border-white/8 p-4">
      {activeAcKind === 'mention' && (
        <div className="absolute bottom-full left-4 right-4 z-20 mb-2 max-h-56 overflow-y-auto rounded-xl border border-white/15 bg-[#1e1e1e] p-1.5 shadow-2xl">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">Mention a workout plan (@)</p>
          {filteredPlanOptions.map((plan, idx) => (
            <button
              key={plan.code}
              type="button"
              onClick={() => applyMentionOption(plan.code)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                idx === acIndex ? 'bg-white/[.10] text-white' : 'text-white/80 hover:bg-white/[.06]'
              }`}
            >
              <span className="truncate font-semibold text-[#f08b65]">@{plan.code} <span className="font-normal text-white/80">— {plan.name}</span></span>
              <span className="shrink-0 rounded bg-white/[.07] px-1.5 py-0.5 text-[10px] uppercase text-white/55">{plan.status}</span>
            </button>
          ))}
        </div>
      )}
      {activeAcKind === 'slash' && (
        <div className="absolute bottom-full left-4 right-4 z-20 mb-2 max-h-64 overflow-y-auto rounded-xl border border-white/15 bg-[#1e1e1e] p-1.5 shadow-2xl">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
            Coach commands (/){hasMentionInText ? ' · applies to mentioned plan' : ''}
          </p>
          {filteredSlashOptions.map((item, idx) => (
            <button
              key={item.cmd}
              type="button"
              onClick={() => applySlashOption(item)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                idx === acIndex ? 'bg-white/[.10] text-white' : 'text-white/80 hover:bg-white/[.06]'
              }`}
            >
              <span className="font-mono font-semibold text-[#f08b65]">{item.cmd}</span>
              <span className="flex-1 truncate text-white/70">{item.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        {['Build me a 3-day plan', 'What can replace push-ups?', 'How am I progressing?'].map((suggestion) => (
          <button key={suggestion} type="button" onClick={() => setText(suggestion)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-white/65 hover:border-white/25 hover:text-white">{suggestion}</button>
        ))}
        {planCodes.map((plan) => (
          <button key={plan.code} type="button" onClick={() => setText((prev) => `${prev ? `${prev.trimEnd()} ` : ''}@${plan.code} `)} className="rounded-full border border-[#e85d2a]/30 bg-[#e85d2a]/10 px-3 py-1.5 text-xs text-[#f08b65] hover:bg-[#e85d2a]/20">@{plan.code}</button>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void sendMessage(expandSlashBeforeSend(text))
        }}
        className="flex gap-2"
      >
        <label htmlFor="coach-message" className="sr-only">Message your coach</label>
        <input
          ref={inputRef}
          id="coach-message"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (!activeAcKind) return
            const len = activeAcKind === 'mention' ? filteredPlanOptions.length : filteredSlashOptions.length
            if (len === 0) return
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setAcIndex((prev) => (prev + 1) % len)
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setAcIndex((prev) => (prev - 1 + len) % len)
            } else if (event.key === 'Tab' || event.key === 'Enter') {
              event.preventDefault()
              if (activeAcKind === 'mention' && filteredPlanOptions[acIndex]) {
                applyMentionOption(filteredPlanOptions[acIndex].code)
              } else if (activeAcKind === 'slash' && filteredSlashOptions[acIndex]) {
                applySlashOption(filteredSlashOptions[acIndex])
              }
            } else if (event.key === 'Escape') {
              event.preventDefault()
              setText((prev) => prev.replace(/(?:^|\s)[@/][^\s]*$/, ''))
            }
          }}
          placeholder="Ask your coach, @mention a plan, or type / for commands…"
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none placeholder:text-white/35 focus:border-[#ff4d0a]"
        />
        <button disabled={busy || !text.trim()} aria-label="Send message" className="rounded-xl bg-[#ff4d0a] px-4 text-black disabled:opacity-40"><Send size={17}/></button>
      </form>
      <div className="mt-3 flex justify-end">
        {confirmClear ? (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-red-300">Clear all?</span>
            <button type="button" onClick={() => void clearHistory()} disabled={busy || clearing} className="rounded-lg bg-red-500/85 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40">{clearing ? 'Clearing…' : 'Confirm'}</button>
            <button type="button" onClick={() => setConfirmClear(false)} disabled={clearing} className="rounded-lg px-2 py-1.5 text-xs text-white/55 hover:text-white">Cancel</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmClear(true)} disabled={busy || clearing} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/55 hover:text-red-300 disabled:opacity-40"><Trash2 className="mr-1 inline" size={13}/>Clear chat</button>
        )}
      </div>
    </div>
  </div>
}

function formatMMSS(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export function ConnectedWorkoutSession({
  token,
  workout,
  onExit,
  onComplete,
  onStartNextWorkout,
}: {
  token: string
  workout: WorkoutContext
  onExit: () => void
  onComplete: () => void
  onStartNextWorkout: (plan: WorkoutPlan, day: WorkoutPlanDay) => Promise<void>
}) {
  const exercises = useMemo(
    () => [...workout.day.routine.exercises].sort((a, b) => a.order - b.order),
    [workout.day.routine.exercises],
  )
  const [record, setRecord] = useState(workout.record)
  const [index, setIndex] = useState(() => {
    const firstUnfinished = exercises.findIndex((entry) =>
      workout.record.sets.filter((set) => set.exercise_id === entry.exercise_id).length < entry.sets,
    )
    return firstUnfinished === -1 ? 0 : firstUnfinished
  })
  const [reps, setReps] = useState('')
  const [weight, setWeight] = useState('')
  const [duration, setDuration] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [restLeft, setRestLeft] = useState(0)
  const [restTotal, setRestTotal] = useState(0)
  const [holdRunning, setHoldRunning] = useState(false)
  const [holdSeconds, setHoldSeconds] = useState(0)
  const [startingNextWorkout, setStartingNextWorkout] = useState(false)

  const exercise = exercises[index]
  const exerciseSets = exercise ? record.sets.filter((set) => set.exercise_id === exercise.exercise_id) : []
  const completedSets = exerciseSets.length
  const isTimed = exercise?.exercise.exercise_type === 'timed' || exercise?.exercise.exercise_type === 'timed_failure'
  const nextWorkoutDay = getNextPlanDayAfter(workout.plan, workout.day.day_number)
  const totalTargetSets = exercises.reduce((total, item) => total + item.sets, 0)
  const progressPercent = totalTargetSets > 0
    ? Math.min(100, Math.round((record.sets.length / totalTargetSets) * 100))
    : 0
  const completedExerciseCount = exercises.filter((entry) =>
    record.sets.filter((set) => set.exercise_id === entry.exercise_id).length >= entry.sets,
  ).length

  // Auto-prefill target reps/duration & carry over last weight when switching exercise
  useEffect(() => {
    if (!exercise) return
    setReps(exercise.target_reps != null ? String(exercise.target_reps) : '')
    setDuration(exercise.target_duration_seconds != null ? String(exercise.target_duration_seconds) : '')
    const lastWithWeight = [...record.sets].reverse().find((s) => s.exercise_id === exercise.exercise_id && s.actual_weight != null)
    setWeight(lastWithWeight?.actual_weight != null ? String(lastWithWeight.actual_weight) : '')
    setHoldRunning(false)
    setHoldSeconds(0)
  }, [exercise?.exercise_id, index])

  // Rest countdown timer
  useEffect(() => {
    if (restLeft <= 0) return
    const timer = window.setInterval(() => {
      setRestLeft((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [restLeft > 0])

  // Timed exercise live stopwatch/timer
  useEffect(() => {
    if (!holdRunning) return
    const timer = window.setInterval(() => {
      setHoldSeconds((prev) => {
        const next = prev + 1
        setDuration(String(next))
        return next
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [holdRunning])

  const endSession = async (status: 'completed' | 'abandoned') => {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/sessions/${record.id}`, token, { method: 'PATCH', body: { status } })
      invalidateApiCache(['/sessions', '/reports/generate'])
      if (status === 'completed') {
        setDone(true)
        onComplete()
      } else {
        onExit()
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update the workout session.')
    } finally {
      setBusy(false)
    }
  }

  const startNextWorkout = async () => {
    if (!nextWorkoutDay || startingNextWorkout) return
    setStartingNextWorkout(true)
    setError('')
    try {
      await onStartNextWorkout(workout.plan, nextWorkoutDay)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not start the next workout.')
    } finally {
      setStartingNextWorkout(false)
    }
  }

  const logSet = async () => {
    if (!exercise || busy) return
    if (isTimed) {
      const durNum = Number(duration)
      if (duration === '' || !Number.isFinite(durNum) || durNum < 0) {
        setError('Enter the duration in seconds (0 or greater) before logging this set.')
        return
      }
    } else {
      const repsNum = Number(reps)
      if (reps === '' || !Number.isFinite(repsNum) || repsNum < 0) {
        setError('Enter the repetitions completed (0 or greater) before logging this set.')
        return
      }
    }
    if (weight !== '') {
      const weightNum = Number(weight)
      if (!Number.isFinite(weightNum) || weightNum < 0) {
        setError('Weight must be 0 or greater.')
        return
      }
    }
    setBusy(true)
    setError('')
    setHoldRunning(false)
    try {
      const nextRecord = await apiRequest<WorkoutSessionRecord>(`/sessions/${record.id}/sets`, token, {
        method: 'POST',
        body: {
          exercise_id: exercise.exercise_id,
          set_number: completedSets + 1,
          actual_reps: !isTimed ? Math.round(Number(reps)) : null,
          actual_duration_seconds: isTimed ? Math.round(Number(duration)) : null,
          actual_weight: weight !== '' ? Number(weight) : null,
        },
      })
      setRecord(nextRecord)
      setHoldSeconds(0)
      const exerciseComplete = nextRecord.sets.filter((set) => set.exercise_id === exercise.exercise_id).length >= exercise.sets
      const nextUnfinished = exercises.findIndex((entry, idx) =>
        idx > index && nextRecord.sets.filter((s) => s.exercise_id === entry.exercise_id).length < entry.sets,
      )
      const allExercisesComplete = exercises.every((entry) =>
        nextRecord.sets.filter((s) => s.exercise_id === entry.exercise_id).length >= entry.sets,
      )

      if (allExercisesComplete) {
        await endSession('completed')
        return
      }

      // Start automatic rest timer
      const restSec = exercise.rest_time_seconds > 0 ? exercise.rest_time_seconds : 60
      setRestTotal(restSec)
      setRestLeft(restSec)

      if (exerciseComplete) {
        if (nextUnfinished !== -1) {
          setIndex(nextUnfinished)
        } else {
          const anyUnfinished = exercises.findIndex((entry) =>
            nextRecord.sets.filter((s) => s.exercise_id === entry.exercise_id).length < entry.sets,
          )
          if (anyUnfinished !== -1) setIndex(anyUnfinished)
        }
      } else {
        // Keep target pre-filled for the next set
        setReps(exercise.target_reps != null ? String(exercise.target_reps) : '')
        setDuration(exercise.target_duration_seconds != null ? String(exercise.target_duration_seconds) : '')
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not log this set.')
    } finally {
      setBusy(false)
    }
  }

  if (done) return <section className="mx-auto w-full max-w-2xl rounded-3xl border border-white/10 bg-[#191919] p-6 sm:p-9">
    <div className="text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300"><Check size={26}/></span>
      <p className="mt-5 text-xs font-semibold uppercase tracking-[.2em] text-emerald-300">Workout saved</p>
      <h1 className="mt-2 text-3xl font-bold">Strong work.</h1>
      <p className="mt-2 text-sm text-white/55">{workout.plan.name} · Day {workout.day.day_number}: {workout.day.label}</p>
    </div>
    <div className="mt-7 grid grid-cols-2 gap-3">
      <div className="rounded-2xl bg-white/[.04] p-4 text-center">
        <p className="text-2xl font-bold">{completedExerciseCount}<span className="text-sm font-medium text-white/40">/{exercises.length}</span></p>
        <p className="mt-1 text-xs text-white/45">Exercises completed</p>
      </div>
      <div className="rounded-2xl bg-white/[.04] p-4 text-center">
        <p className="text-2xl font-bold">{record.sets.length}</p>
        <p className="mt-1 text-xs text-white/45">Sets logged</p>
      </div>
    </div>
    {nextWorkoutDay && (
      <div className="mt-5 rounded-2xl border border-[#ff7040]/25 bg-[#ff4d0a]/[.07] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#ff8659]">Up next in your plan</p>
            <h2 className="mt-1 text-lg font-bold">Day {nextWorkoutDay.day_number} · {nextWorkoutDay.label}</h2>
          </div>
          <p className="text-right text-xs text-white/50">
            {nextWorkoutDay.routine.exercises.length} exercises
            <span className="mx-1.5 text-white/25">·</span>
            {nextWorkoutDay.routine.exercises.reduce((total, item) => total + item.sets, 0)} sets
          </p>
        </div>
        <ol className="mt-4 space-y-2 border-t border-white/8 pt-3">
          {nextWorkoutDay.routine.exercises.slice(0, 4).map((item, itemIndex) => (
            <li key={`${item.exercise_id}-${itemIndex}`} className="flex items-center gap-3 text-sm text-white/75">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/[.07] text-[10px] text-white/45">{itemIndex + 1}</span>
              <span className="min-w-0 flex-1 truncate">{item.exercise.name}</span>
              <span className="shrink-0 text-xs text-white/40">{item.sets} sets</span>
            </li>
          ))}
          {nextWorkoutDay.routine.exercises.length > 4 && (
            <li className="pl-9 text-xs text-white/40">+{nextWorkoutDay.routine.exercises.length - 4} more exercises queued</li>
          )}
        </ol>
      </div>
    )}
    {error && <ErrorNotice message={error}/>}
    <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button type="button" onClick={onExit} className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/75 hover:text-white">Back to today</button>
      {nextWorkoutDay && (
        <button type="button" disabled={startingNextWorkout} onClick={() => void startNextWorkout()} className="rounded-xl bg-[#ff4d0a] px-5 py-3 text-sm font-bold text-black disabled:opacity-50">
          {startingNextWorkout ? 'Preparing next workout…' : `Start Day ${nextWorkoutDay.day_number}`}
          <ArrowRight className="ml-2 inline" size={16}/>
        </button>
      )}
    </div>
  </section>
  if (!exercise) return <section className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#191919] p-8"><ErrorNotice message="This routine has no exercises to complete."/><button disabled={busy} onClick={() => void endSession('abandoned')} className="mt-4 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold">End session</button></section>

  return <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-[#191919] p-6 sm:p-9">
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-xs uppercase tracking-widest text-white/40">{workout.plan.name} · {workout.day.label}</p>
        <h1 className="mt-2 text-2xl font-bold">{exercise.exercise.name}</h1>
        <p className="mt-2 text-xs text-white/50">Exercise {index + 1} of {exercises.length} · Set {Math.min(completedSets + 1, exercise.sets)} of {exercise.sets}</p>
      </div>
      <span className="rounded-xl bg-[#ff4d0a]/15 p-3 text-[#ff7040]"><Dumbbell size={22}/></span>
    </div>

    <div className="mt-5 rounded-2xl border border-white/8 bg-black/15 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-white/65">Workout queue</p>
          <p className="mt-1 text-[11px] text-white/40">Exercises stay in your plan order</p>
        </div>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-[#ff8659]">{record.sets.length}/{totalTargetSets} sets</span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-[#ff4d0a] transition-all" style={{ width: `${progressPercent}%` }}/>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {exercises.map((entry, idx) => {
          const doneCount = record.sets.filter((set) => set.exercise_id === entry.exercise_id).length
          const isDone = doneCount >= entry.sets
          const isCurrent = idx === index
          return (
            <button
              key={`${entry.exercise_id}-${idx}`}
              type="button"
              aria-current={isCurrent ? 'step' : undefined}
              aria-label={`Go to ${entry.exercise.name}, ${doneCount} of ${entry.sets} sets complete`}
              onClick={() => setIndex(idx)}
              className={`flex min-w-36 max-w-48 shrink-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                isCurrent
                  ? 'border-[#ff4d0a]/70 bg-[#ff4d0a]/10'
                  : isDone
                    ? 'border-emerald-500/25 bg-emerald-500/[.06]'
                    : 'border-white/8 bg-white/[.025] hover:border-white/20'
              }`}
            >
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                isDone ? 'bg-emerald-500/15 text-emerald-300' : isCurrent ? 'bg-[#ff4d0a]/20 text-[#ff8659]' : 'bg-white/[.07] text-white/50'
              }`}>
                {isDone ? <Check size={13}/> : idx + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-white/85">{entry.exercise.name}</span>
                <span className="mt-0.5 block text-[10px] tabular-nums text-white/40">{Math.min(doneCount, entry.sets)}/{entry.sets} sets</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>

    {restLeft > 0 && (
      <div className="mt-4 rounded-2xl border border-[#ff4d0a]/35 bg-[#ff4d0a]/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Timer size={18} className="text-[#ff7040]" />
            <div>
              <p className="text-xs uppercase tracking-wider text-[#ff7040]">Rest timer</p>
              <p className="text-xl font-bold tabular-nums">{formatMMSS(restLeft)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { setRestLeft((s) => s + 15); setRestTotal((t) => t + 15) }} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-white/80 hover:bg-white/5">+15s</button>
            <button type="button" onClick={() => setRestLeft(0)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20">Skip rest</button>
          </div>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded bg-white/10">
          <div className="h-full bg-[#ff4d0a] transition-all" style={{ width: `${restTotal > 0 ? (restLeft / restTotal) * 100 : 0}%` }} />
        </div>
      </div>
    )}

    <div className="mt-5 rounded-2xl bg-white/[.04] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/55">
          {exercise.target_reps
            ? `Target: ${exercise.target_reps} reps`
            : exercise.target_duration_seconds
              ? `Target: ${exercise.target_duration_seconds} seconds`
              : 'Log this set when you are ready.'}
          {exercise.rest_time_seconds ? ` · ${exercise.rest_time_seconds}s rest` : ''}
        </p>
        {isTimed && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums text-[#ff7040]">{formatMMSS(holdSeconds)}</span>
            <button
              type="button"
              onClick={() => setHoldRunning((r) => !r)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#ff7040]/40 px-2.5 py-1 text-xs font-semibold text-[#ff7040]"
            >
              {holdRunning ? <><Pause size={12}/>Pause</> : <><Play size={12}/>Start timer</>}
            </button>
            <button
              type="button"
              aria-label="Reset exercise timer"
              onClick={() => { setHoldRunning(false); setHoldSeconds(0); setDuration(exercise.target_duration_seconds != null ? String(exercise.target_duration_seconds) : '0') }}
              className="rounded-lg border border-white/10 p-1.5 text-white/55 hover:text-white"
            >
              <RotateCcw size={12}/>
            </button>
          </div>
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">{isTimed
        ? <label className="text-xs text-white/50">Duration (seconds)<input aria-label="Duration completed in seconds" type="number" min="0" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-lg text-white"/></label>
        : <label className="text-xs text-white/50">Reps<input aria-label="Repetitions completed" type="number" min="0" value={reps} onChange={(event) => setReps(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-lg text-white"/></label>}
      <label className="text-xs text-white/50">Weight (kg)<input aria-label="Weight used in kg" type="number" min="0" step="any" value={weight} onChange={(event) => setWeight(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-lg text-white"/></label></div>
      {exerciseSets.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/8 pt-3">
          {exerciseSets.map((s) => (
            <span key={s.id} className="rounded-md bg-white/[.06] px-2 py-1 text-[11px] text-white/70">
              Set {s.set_number}: {s.actual_reps != null ? `${s.actual_reps} reps` : `${s.actual_duration_seconds ?? 0}s`}{s.actual_weight != null ? ` @ ${s.actual_weight}kg` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
    {error && <ErrorNotice message={error}/>}
    <div className="mt-6 flex flex-wrap gap-3">
      <button disabled={busy} onClick={() => void endSession('abandoned')} className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white/70 hover:text-white disabled:opacity-50"><X className="mr-1 inline" size={15}/>Quit</button>
      <button disabled={busy} onClick={() => void endSession('completed')} className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-emerald-300 hover:border-emerald-400/50 disabled:opacity-50"><Check className="mr-1 inline" size={15}/>Finish early</button>
      <button disabled={busy} onClick={() => void logSet()} className="flex-1 rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black disabled:opacity-50">{busy ? 'Saving…' : completedSets + 1 < exercise.sets ? 'Log set' : index < exercises.length - 1 ? 'Log set & next' : 'Log set & finish'} <ArrowRight className="ml-1 inline" size={15}/></button>
    </div>
  </section>
}
