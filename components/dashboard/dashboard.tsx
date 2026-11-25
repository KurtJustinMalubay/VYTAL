'use client'

import { useEffect, useState, type KeyboardEvent } from 'react'
import {
  attendanceDays,
  dashboardUser,
  insights,
  restDay,
  weeklyProgress,
  weeklySummary,
  weightPoints,
  workoutDay,
  type WeightPoint,
} from '@/lib/dashboard-data'
import { BodyMap } from './body-map'
import { MetricBar, ProgressRing } from './progress'

function Brand() {
  return (
    <span className="inline-flex items-center text-[30px] font-black tracking-tight">
      <span className="mr-2 text-[#ff4d0a] text-[38px] leading-none">✓</span>
      VYTAL
    </span>
  )
}

function DashboardHeader() {
  return (
    <header className="mx-auto flex h-20 w-full max-w-[1280px] items-center px-5 sm:px-8">
      <Brand />
      <nav aria-label="Primary navigation" className="ml-auto flex items-center gap-8 text-sm font-semibold">
        <button className="border-b-2 border-[#ff4d0a] pb-1 text-[#ff4d0a]" aria-current="page">Home</button>
        <button className="pb-1 text-white/55 hover:text-white">AI Coach</button>
        <button className="pb-1 text-white/55 hover:text-white">My Plan</button>
      </nav>
    </header>
  )
}

function ViewToggle({
  active,
  onChange,
}: {
  active: 'physique' | 'plans'
  onChange: (value: 'physique' | 'plans') => void
}) {
  const tabs = [
    { id: 'physique' as const, label: 'My Physique' },
    { id: 'plans' as const, label: 'My Plans' },
  ]

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length
    onChange(tabs[next].id)
    document.getElementById(`dashboard-tab-${tabs[next].id}`)?.focus()
  }

  return (
    <div role="tablist" aria-label="Dashboard view" className="mx-auto flex w-[450px] max-w-full rounded-full bg-white p-1.5 text-base font-bold shadow-[0_12px_40px_rgba(0,0,0,.2)]">
      {tabs.map((tab, index) => (
        <button
          id={`dashboard-tab-${tab.id}`}
          key={tab.id}
          role="tab"
          aria-selected={active === tab.id}
          tabIndex={active === tab.id ? 0 : -1}
          onKeyDown={(event) => onKeyDown(event, index)}
          onClick={() => onChange(tab.id)}
          className={`flex-1 rounded-full px-5 py-3.5 transition ${active === tab.id ? 'bg-[#6b2308] text-white' : 'text-[#343434] hover:bg-black/5'}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

function WeeklyProgressCard() {
  return (
    <section className="vytal-glass vytal-glass-brown rounded-[24px] p-6" aria-labelledby="weekly-progress-title">
      <h2 id="weekly-progress-title" className="mb-5 text-[16px] font-medium text-white/95">Weekly Progress</h2>
      <div className="flex justify-center">
        <ProgressRing percent={weeklyProgress.overallPercent} />
      </div>
      <div className="mt-6 space-y-5">
        <MetricBar label="Calories" metric={weeklyProgress.calories} color="purple" compact />
        <MetricBar label="Progress" metric={weeklyProgress.progress} color="coral" compact />
        <MetricBar label="Train" metric={weeklyProgress.train} color="green" compact />
      </div>
    </section>
  )
}

function InsightsCard() {
  const insight = insights[0]
  return (
    <aside className="rounded-[22px] border-[1.5px] border-dashed border-[#ff7446]/80 bg-[#5a2818]/15 p-5" aria-label="Fitness insights">
      <h2 className="text-[16px] font-medium">{insight.title}</h2>
      <p className="mt-2 text-[13px] leading-[1.45] text-white/78">{insight.message}</p>
    </aside>
  )
}

function AttendanceCard() {
  const attended = attendanceDays.filter((day) => day.status === 'attended').length

  return (
    <section className="vytal-glass vytal-glass-red rounded-[24px] p-6" aria-labelledby="attendance-title">
      <h2 id="attendance-title" className="text-[16px] font-medium">Attendance this week:</h2>
      <div className="mt-5 grid grid-cols-5 gap-2">
        {attendanceDays.slice(0, 5).map((day, index) => (
          <AttendanceChip key={`top-${day.label}-${index}`} label={day.label} status={day.status} />
        ))}
      </div>
      <div className="mt-2 grid grid-cols-5 gap-2">
        {attendanceDays.slice(5).map((day, index) => (
          <AttendanceChip key={`bottom-${day.label}-${index}`} label={day.label} status={day.status} />
        ))}
      </div>
      <p className="mt-4 text-xs text-white/45">{attended} of 7 days on track</p>
    </section>
  )
}

function AttendanceChip({ label, status }: { label: string; status: typeof attendanceDays[number]['status'] }) {
  const style = status === 'attended'
    ? 'border border-[#f24e0f]/80 bg-[#f24e0f] text-white'
    : status === 'today'
      ? 'border-2 border-[#ff7040] bg-black/20 text-white'
      : status === 'rest'
        ? 'border border-white/8 bg-black/20 text-white/38'
        : 'border border-white/8 bg-black/20 text-white/55'

  return (
    <span
      role="status"
      aria-label={`${label}: ${status}`}
      className={`mx-auto flex size-[54px] items-center justify-center rounded-full text-xs font-semibold ${style}`}
    >
      {label}
    </span>
  )
}

function TodayWorkoutCard({ restDayState }: { restDayState: boolean }) {
  if (restDayState) {
    return (
      <section className="vytal-glass rounded-[22px] p-5" aria-labelledby="today-workout-rest">
        <h2 id="today-workout-rest" className="text-sm font-bold">Today's Workout</h2>
        <p className="mt-8 text-xl font-bold text-[#ff7040]">Rest day</p>
        <p className="mt-2 text-xs leading-relaxed text-white/65">Hydrate, take a light walk, and give your muscles time to recover.</p>
      </section>
    )
  }

  const goToSession = () => {
    // TODO: Wire Go to Session to the LYFTA workout flow.
    console.log('Go to Session')
  }

  return (
    <section className="vytal-glass vytal-glass-red rounded-[24px] p-6" aria-labelledby="today-workout-title">
      <div className="grid grid-cols-[1fr_auto] items-start gap-4">
        <div>
          <h2 id="today-workout-title" className="text-[16px] font-medium">Today's Workout</h2>
          <p className="mt-1 text-[12px] text-white/58">Start Session in LYFTA</p>
        </div>
        <div className="border-l border-white/15 pl-4">
          <p className="max-w-[100px] text-[12px] leading-tight text-[#ff7040]">{workoutDay.focusLabel}</p>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        {workoutDay.exerciseImages.map((image, index) => (
          <div key={image + index} className="flex h-36 items-end justify-center overflow-hidden rounded-xl border border-white/8 bg-[#a72f17]/12">
            <img
              src={image}
              alt={index === 0 ? 'Exercise start position with triceps highlighted red' : 'Exercise end position with triceps highlighted red'}
              className="h-full w-full object-contain"
              onError={(event) => {
                event.currentTarget.src = '/exercise-fallback.svg'
              }}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={goToSession}
        className="mt-5 w-full rounded-full bg-[#f24e0f] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#ff6630] active:scale-[.98]"
      >
        Go to Session
      </button>
      <p className="mt-2 text-center text-[11px] text-[#ffb397]">Start Session in LYFTA</p>
    </section>
  )
}

function WeightChart({ points }: { points: WeightPoint[] }) {
  const width = 390
  const height = 180
  const padding = 12
  const values = points.map((point) => point.kg)
  const min = Math.min(...values) - 0.5
  const max = Math.max(...values) + 0.5
  const x = (index: number) => padding + (index / (points.length - 1)) * (width - padding * 2)
  const y = (value: number) => padding + ((max - value) / (max - min)) * (height - padding * 2)
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.kg)}`).join(' ')

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Weight trend line chart" className="h-44 w-full">
      <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="rgba(255,255,255,.12)" />
      <path d={path} fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function WeeklySummaryCard() {
  const [expanded, setExpanded] = useState(true)

  return (
    <section className="vytal-glass vytal-glass-brown rounded-[24px] px-8 py-8 sm:px-12" aria-labelledby="summary-title">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="weekly-summary-body"
        onClick={() => setExpanded((value) => !value)}
        className="mx-auto flex items-center gap-2 rounded-lg py-1 text-[16px] font-medium"
      >
        <span className={`transition-transform ${expanded ? '' : '-rotate-90'}`}>⌄</span>
        <span id="summary-title">Weekly Progress</span>
      </button>
      <div
        id="weekly-summary-body"
        className={`grid overflow-hidden transition-all duration-300 md:grid-cols-[.65fr_1.35fr] ${expanded ? 'mt-8 max-h-[700px] opacity-100' : 'max-h-0 opacity-0'}`}
      >
        <div className="grid grid-cols-[180px_1fr] items-start gap-4 sm:grid-cols-[220px_1fr] md:block">
          <div className="mx-auto md:w-fit">
            <ProgressRing percent={weeklyProgress.overallPercent} size={240} />
          </div>
          <div className="mt-5 space-y-4">
            <MetricBar label="Calories" metric={weeklyProgress.calories} color="purple" />
            <MetricBar label="Progress" metric={weeklyProgress.progress} color="coral" />
            <MetricBar label="Train" metric={weeklyProgress.train} color="green" />
          </div>
        </div>
        <div className="mt-6 md:mt-0 md:pl-6">
          <h3 className="text-[16px] font-medium">Weight trend</h3>
          <WeightChart points={weightPoints} />
          <div className="space-y-5 text-[13px] leading-[1.55] text-white/70">
            <div>
              <h4 className="font-semibold text-white/90">What this weighted graph says:</h4>
              <p className="mt-1">{weeklySummary.explanation}</p>
            </div>
            <div>
              <h4 className="font-semibold text-white/90">Recommendations:</h4>
              <p className="mt-1">{weeklySummary.recommendations}</p>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-7 text-center">
        <button
          type="button"
          onClick={() => {
            // TODO: Wire Request Professional Advice to the professional advice flow.
            console.log('Request Professional Advice')
          }}
          className="rounded-full bg-[#f24e0f] px-7 py-4 text-sm font-bold text-white transition hover:bg-[#ff6630] active:scale-[.98]"
        >
          Request Professional Advice
        </button>
        <p className="mt-2 text-[10px] text-white/45">Have any concerns? Request for advice from our professionals.</p>
      </div>
    </section>
  )
}

export default function Dashboard() {
  const [restDayState, setRestDayState] = useState(false)
  const [activeView, setActiveView] = useState<'physique' | 'plans'>('physique')
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const toggleRestDay = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() === 'r' && event.altKey) setRestDayState((value) => !value)
    }
    window.addEventListener('keydown', toggleRestDay)
    return () => window.removeEventListener('keydown', toggleRestDay)
  }, [])
  const now = new Date()
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const dateParts = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).formatToParts(now)
  const dateValue = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value ?? ''
  const formattedDate = `${dateValue('weekday')} | ${dateValue('month')} ${dateValue('day')}, ${dateValue('year')}`

  return (
    <div className="vytal-dashboard min-h-screen overflow-hidden text-white">
      <DashboardHeader />
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-10 sm:px-8">
        <ViewToggle active={activeView} onChange={setActiveView} />
        {activeView === 'plans' && (
          <section className="vytal-glass mx-auto mt-5 max-w-2xl rounded-[22px] p-8 text-center" aria-label="My Plans placeholder">
            <h2 className="text-lg font-bold">My Plans</h2>
            <p className="mt-2 text-sm text-white/55">Personalized workout plans will appear here.</p>
          </section>
        )}
        {activeView === 'physique' && (
          <>
            <header className="mt-6 text-center">
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{greeting}, {dashboardUser.firstName}!</h1>
              <p className="mt-1 text-[13px] text-white/68">{formattedDate}</p>
            </header>

            <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-[300px_minmax(380px,1fr)_300px] lg:items-stretch">
              <div className="order-4 space-y-5 md:order-4 lg:order-1">
                <WeeklyProgressCard />
                <InsightsCard />
              </div>
              <section className="order-1 relative flex min-h-[520px] items-center justify-center overflow-hidden md:col-span-2 lg:order-2 lg:col-span-1" aria-label="Interactive muscle map">
                <BodyMap workout={restDayState ? restDay : workoutDay} view="front" />
              </section>
              <div className="order-2 grid content-start gap-5 md:order-2 lg:order-3">
                <AttendanceCard />
                <TodayWorkoutCard restDayState={restDayState} />
              </div>
            </div>

            <div className="my-8 h-px bg-white/55" />
            <WeeklySummaryCard />
          </>
        )}
      </main>
      <footer className="mt-12 border-t border-white/10">
        <div className="mx-auto flex h-28 w-full max-w-[1280px] items-center justify-between px-5 sm:px-8">
          <Brand />
          <p className="text-[15px] text-white/58">copyright @ {new Date().getFullYear()}</p>
        </div>
      </footer>
    </div>
  )
}
