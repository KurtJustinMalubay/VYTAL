'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Play } from 'lucide-react'
import type { WorkoutPlan, WorkoutPlanDay, WorkoutSessionRecord } from '@/lib/vytal-api'

function toLocalYmd(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getMondayIndex(date: Date) {
  return (date.getDay() + 6) % 7
}

export function TrainingCalendar({
  activePlan,
  sessions,
  activeWorkout,
  onStartDay,
  onResume,
}: {
  activePlan?: WorkoutPlan
  sessions: WorkoutSessionRecord[]
  activeWorkout: boolean
  onStartDay: (plan: WorkoutPlan, day: WorkoutPlanDay) => Promise<void>
  onResume: () => void
}) {
  const [todayYmd, setTodayYmd] = useState('')
  const [viewDate, setViewDate] = useState<{ year: number; month: number } | null>(null)
  const [selectedYmd, setSelectedYmd] = useState('')
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    const now = new Date()
    const ymd = toLocalYmd(now)
    setTodayYmd(ymd)
    setSelectedYmd((prev) => prev || ymd)
    setViewDate((prev) => prev ?? { year: now.getFullYear(), month: now.getMonth() })
  }, [])

  const completedByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of sessions) {
      if (s.status !== 'completed') continue
      const iso = s.completed_at || s.started_at
      if (!iso) continue
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) continue
      const ymd = toLocalYmd(d)
      map.set(ymd, (map.get(ymd) ?? 0) + 1)
    }
    return map
  }, [sessions])

  const sortedDays = useMemo(
    () => (activePlan ? [...activePlan.days].sort((a, b) => a.day_number - b.day_number) : []),
    [activePlan],
  )

  const dayForDate = (date: Date): WorkoutPlanDay | undefined => {
    if (!sortedDays.length) return undefined
    const weekday = getMondayIndex(date) // 0=Mon .. 6=Sun
    // Match day_number 1..7 to Mon..Sun, or cycle across available days if >7 days
    const direct = sortedDays.find((d) => ((d.day_number - 1) % 7) === weekday)
    return direct
  }

  if (!viewDate) {
    return (
      <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5">
        <div className="flex items-center gap-2 text-sm text-white/45">
          <CalendarDays size={16} className="text-[#ff7040]" />
          Loading training calendar…
        </div>
      </section>
    )
  }

  const firstOfMonth = new Date(viewDate.year, viewDate.month, 1)
  const monthLabel = firstOfMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' })
  const daysInMonth = new Date(viewDate.year, viewDate.month + 1, 0).getDate()
  const leadingEmpty = getMondayIndex(firstOfMonth)

  const shiftMonth = (delta: number) => {
    const next = new Date(viewDate.year, viewDate.month + delta, 1)
    setViewDate({ year: next.getFullYear(), month: next.getMonth() })
  }

  const selectedDateObj = selectedYmd
    ? new Date(`${selectedYmd}T12:00:00`)
    : new Date(viewDate.year, viewDate.month, 1)
  const selectedPlanDay = dayForDate(selectedDateObj)
  const selectedCompletedCount = selectedYmd ? (completedByDate.get(selectedYmd) ?? 0) : 0

  const handleStartSelected = async () => {
    if (!activePlan || !selectedPlanDay || starting) return
    setStarting(true)
    try {
      await onStartDay(activePlan, selectedPlanDay)
    } finally {
      setStarting(false)
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-[#ff4d0a]/15 p-2 text-[#ff7040]">
            <CalendarDays size={17} />
          </span>
          <div>
            <h2 className="text-base font-bold">{monthLabel}</h2>
            <p className="text-xs text-white/45">
              {activePlan ? `${activePlan.name} · click any day to inspect or train` : 'Activate a plan to map workouts onto your calendar'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
            className="rounded-lg border border-white/10 p-2 text-white/70 hover:bg-white/5 hover:text-white"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date()
              setViewDate({ year: now.getFullYear(), month: now.getMonth() })
              setSelectedYmd(toLocalYmd(now))
            }}
            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/65 hover:bg-white/5 hover:text-white"
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
            className="rounded-lg border border-white/10 p-2 text-white/70 hover:bg-white/5 hover:text-white"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[10px] uppercase tracking-wider text-white/40">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <span key={d} className="py-1.5">{d}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: leadingEmpty }, (_, i) => (
          <span key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const dayNum = i + 1
          const cellDate = new Date(viewDate.year, viewDate.month, dayNum)
          const ymd = toLocalYmd(cellDate)
          const isToday = ymd === todayYmd
          const isSelected = ymd === selectedYmd
          const completedCount = completedByDate.get(ymd) ?? 0
          const plannedDay = dayForDate(cellDate)

          return (
            <button
              key={ymd}
              type="button"
              onClick={() => setSelectedYmd(ymd)}
              className={`relative flex min-h-12 flex-col items-center justify-between rounded-xl border p-1.5 text-xs transition sm:min-h-16 sm:p-2 ${
                isSelected
                  ? 'border-[#ff4d0a] bg-[#ff4d0a]/15 text-white'
                  : plannedDay
                    ? 'border-white/5 bg-white/[.03] text-white/85 hover:border-white/20 hover:bg-white/[.06]'
                    : 'border-transparent text-white/50 hover:bg-white/5'
              }`}
            >
              <span className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                isToday ? 'bg-[#ff4d0a] text-black' : ''
              }`}>
                {dayNum}
              </span>
              <div className="flex w-full items-center justify-center gap-1">
                {completedCount > 0 && (
                  <span title={`${completedCount} completed`} className="inline-flex size-4 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                    <Check size={10} />
                  </span>
                )}
                {plannedDay && (
                  <span className="hidden truncate text-[10px] font-medium text-[#ff7040] sm:inline">
                    {plannedDay.label}
                  </span>
                )}
                {plannedDay && completedCount === 0 && (
                  <span className="size-1.5 rounded-full bg-[#ff7040] sm:hidden" />
                )}
              </div>
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/25 px-4 py-3">
        <div>
          <p className="text-xs text-white/45">
            {selectedDateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
            {selectedCompletedCount > 0 ? ` · ${selectedCompletedCount} completed` : ''}
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            {selectedPlanDay
              ? `Day ${selectedPlanDay.day_number} · ${selectedPlanDay.label} (${selectedPlanDay.routine.exercises.length} exercises)`
              : activePlan
                ? 'Rest / recovery day'
                : 'No active plan selected'}
          </p>
        </div>
        {activePlan && selectedPlanDay && (
          activeWorkout ? (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black"
            >
              <Play size={13} /> Resume workout
            </button>
          ) : (
            <button
              type="button"
              disabled={starting}
              onClick={() => void handleStartSelected()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black disabled:opacity-50"
            >
              <Play size={13} /> {starting ? 'Starting…' : 'Start session'}
            </button>
          )
        )}
      </div>
    </section>
  )
}
