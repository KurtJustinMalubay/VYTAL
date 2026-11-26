'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import OnboardingQuestionnaire from '@/components/onboarding-questionnaire'
import type { Answers } from '@/lib/onboarding-validation'
import {
  apiRequest,
  API_BASE_URL,
  ApiError,
  cachedApiRequest,
  clearApiCache,
  extractLocalOnlyPreferences,
  toAssessmentPayload,
  toOptionalSurveyMeasurements,
  type Goal,
  type MealLog,
  type Measurement,
  type NutritionSummary,
  type ProgressReport,
  type ReportPlan,
  type ReportPlanDay,
  type User,
  type WorkoutPlan,
  type WorkoutPlanDay,
  type WorkoutSessionRecord,
} from '@/lib/vytal-api'
import {
  ConnectedCoach,
  ConnectedEat,
  ConnectedProgress,
  ConnectedToday,
  ConnectedTrain,
  ConnectedWorkoutSession,
} from '@/components/vytal-connected-dashboard'
import {
  Activity, ArrowDown, ArrowLeft, ArrowRight, BarChart3, CalendarDays, Check,
  ChevronLeft, ChevronRight, CircleHelp, ClipboardCheck, Cpu, Dumbbell, Flame,
  HeartPulse, Leaf, MessageCircle, Plus, Send, Sparkles, Timer, Utensils,
  UserRound, UsersRound, Weight, X,
} from 'lucide-react'

type View = 'today' | 'train' | 'eat' | 'progress' | 'coach'
type OnboardingCapture = { answers: Answers; units: Record<string, string> }
type PendingAssessmentSetup = { email: string; survey: OnboardingCapture }
type ActiveWorkout = { record: WorkoutSessionRecord; plan: WorkoutPlan; day: WorkoutPlanDay }
type Meal = { name: string; calories: number; protein: number; carbs: number; fat: number }
const API = API_BASE_URL
const PENDING_ASSESSMENT_SETUP_KEY = 'vytal-pending-assessment-setup'
const navItems: { id: View; label: string; icon: typeof Activity }[] = [
  { id: 'today', label: 'Today', icon: Activity }, { id: 'train', label: 'Train', icon: Dumbbell },
  { id: 'eat', label: 'Eat', icon: Utensils }, { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'coach', label: 'Coach', icon: MessageCircle },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string')
}

function readPendingAssessmentSetup(): PendingAssessmentSetup | null {
  const saved = sessionStorage.getItem(PENDING_ASSESSMENT_SETUP_KEY)
  if (!saved) return null
  let value: unknown
  try {
    value = JSON.parse(saved)
  } catch {
    sessionStorage.removeItem(PENDING_ASSESSMENT_SETUP_KEY)
    return null
  }
  if (!isRecord(value) || typeof value.email !== 'string' || !isRecord(value.survey)
    || !isRecord(value.survey.answers) || !isStringRecord(value.survey.units)) {
    sessionStorage.removeItem(PENDING_ASSESSMENT_SETUP_KEY)
    return null
  }
  return {
    email: value.email,
    survey: { answers: value.survey.answers, units: value.survey.units },
  }
}

function storePendingAssessmentSetup(setup: PendingAssessmentSetup): boolean {
  try {
    sessionStorage.setItem(PENDING_ASSESSMENT_SETUP_KEY, JSON.stringify(setup))
    return true
  } catch {
    return false
  }
}

function clearPendingAssessmentSetup() {
  try {
    sessionStorage.removeItem(PENDING_ASSESSMENT_SETUP_KEY)
  } catch {
    return false
  }
  return true
}

function Brand({ dark = false }: { dark?: boolean }) {
  return <span className={`inline-flex items-center gap-2 text-[1.15rem] font-black tracking-[-.05em] ${dark ? 'text-white' : 'text-[#171717]'}`}>
    <span className="text-[#ff4d0a] text-2xl leading-none">✓</span>VYTAL
  </span>
}

function HowItWorks() {
  const steps = [
    { number: '01', title: 'You', description: 'Share your goals, level and limits.', image: '/images/how-you.webp', icon: UserRound, rotation: '-6deg', offset: '1.2%' },
    { number: '02', title: 'Our AI', description: 'Builds your plan around your preferences.', image: '/images/how-ai.webp', icon: Cpu, rotation: '-3deg', offset: '-0.6%' },
    { number: '03', title: 'Verify', description: 'The plan is thoroughly verified for safety.', image: '/images/how-verify.webp', icon: ClipboardCheck, rotation: '3deg', offset: '-0.6%' },
    { number: '04', title: 'Pro Approved', description: 'A professional reviews and approves the plan before it becomes accessible to the user.', image: '/images/how-approved.webp', icon: UsersRound, rotation: '6deg', offset: '1.2%' },
  ]

  return <section
    id="how"
    className="relative mx-auto aspect-[1728/1140] w-full max-w-[1728px] overflow-hidden bg-[#101010]"
    style={{ containerType: 'inline-size' }}
  >
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1728 1140" preserveAspectRatio="none">
        <path d="M500 180 810 400 1240 -55" fill="none" stroke="#32190f" strokeLinecap="round" strokeLinejoin="round" strokeWidth="105" opacity=".42" />
        <path d="M-45 270h470v715" fill="none" stroke="#2c170f" strokeLinecap="round" strokeLinejoin="round" strokeWidth="82" opacity=".4" />
        <path d="m1380 385 370 55" fill="none" stroke="#28150e" strokeLinecap="round" strokeWidth="60" opacity=".4" />
      </svg>
      <div className="absolute inset-x-0 top-0 h-[26%] bg-gradient-to-b from-[#101010] via-[#101010]/75 to-transparent" />
    </div>
    <p
      className="absolute left-1/2 top-[5%] -translate-x-1/2 whitespace-nowrap rounded-full border border-white/45 font-medium uppercase tracking-[.2em] text-[#ff4d0a]"
      style={{ fontSize: 'clamp(7px, .92cqw, 16px)', padding: 'clamp(5px, .8cqw, 14px) clamp(10px, 1.9cqw, 33px)' }}
    >
      How it works
    </p>
    <h2
      className="absolute left-1/2 top-[17.5%] w-[92%] -translate-x-1/2 text-center font-semibold leading-[1.12] tracking-[.04em] text-white"
      style={{ fontSize: 'clamp(14px, 3cqw, 52px)' }}
    >
      <strong className="font-bold">VYTAL</strong> Builds.<br />
      Real professionals approved.
    </h2>
    <div className="absolute inset-x-[2%] top-[34%] flex h-[46%] items-stretch justify-center gap-[3%]">
      {steps.map(({ number, title, description, image, icon: Icon, rotation, offset }) => (
        <article
          key={number}
          className="relative flex h-full min-w-0 flex-[0_0_22%] flex-col overflow-hidden border border-white/60 text-[#17110f] shadow-[0_12px_30px_rgba(0,0,0,.35),0_0_34px_4px_rgba(255,77,10,.3)] transition-all duration-300 ease-out hover:-translate-y-1 hover:scale-[1.01] hover:shadow-[0_18px_36px_rgba(0,0,0,.42),0_0_42px_6px_rgba(255,77,10,.42)]"
          style={{
            transform: `translateY(${offset}) rotate(${rotation})`,
            backgroundColor: '#f5e5dc',
            backgroundImage: `linear-gradient(180deg,rgba(255,247,241,.9) 0%,rgba(255,247,241,.56) 45%,rgba(255,238,229,.9) 72%,rgba(255,238,229,.98) 100%),url('${image}')`,
            backgroundPosition: 'center',
            backgroundSize: 'cover',
            borderRadius: 'clamp(9px, 1.5cqw, 26px)',
            padding: 'clamp(2px, 1.1cqw, 18px)',
          }}
        >
          <div className="relative flex items-center justify-between">
            <span
              className="inline-flex items-center rounded-full border border-[#ff4d0a]/25 bg-white/75 font-bold tracking-[.14em] text-[#7b2c10]"
              style={{ fontSize: 'clamp(6px, .8cqw, 14px)', padding: 'clamp(0px, .12cqw, 2px) clamp(4px, .75cqw, 12px)' }}
            >
              {number} / 04
            </span>
            <span
              className="flex items-center justify-center rounded-xl border border-[#ff4d0a]/20 bg-white/90 text-[#ff4d0a] shadow-sm"
              style={{ width: 'clamp(10px, 2.8cqw, 48px)', height: 'clamp(10px, 2.8cqw, 48px)' }}
            >
              <Icon aria-hidden="true" className="h-[58%] w-[58%]" />
            </span>
          </div>
          <div
            className="relative mx-auto mt-[4%] flex shrink-0 items-center justify-center rounded-full border border-[#ff4d0a]/20 bg-white/90 text-black shadow-[0_6px_18px_rgba(23,17,15,.12)]"
            style={{ width: 'clamp(14px, 5.3cqw, 84px)', aspectRatio: '1 / 1' }}
          >
            <Icon aria-hidden="true" className="h-[52%] w-[52%]" strokeWidth={1.7} />
            {number === '02' && (
              <span className="absolute -right-[4%] -top-[4%] flex size-[36%] items-center justify-center rounded-full bg-[#ff4d0a] text-white">
                <Check className="size-[60%]" />
              </span>
            )}
          </div>
          <div className="relative mt-auto flex shrink-0 flex-col text-center" style={{ height: 'max(51px, 6.4cqw)' }}>
            <h3 className="font-bold leading-tight tracking-tight text-[#17110f]" style={{ fontSize: 'clamp(8px, 1.55cqw, 27px)' }}>{title}</h3>
            <p className="mx-auto mt-[2%] max-w-[30ch] font-medium leading-[1.125] text-[#2b211d]" style={{ fontSize: 'clamp(5.8px, .92cqw, 16px)' }}>{description}</p>
          </div>
        </article>
      ))}
    </div>
    <p
      className="absolute inset-x-0 bottom-[3.5%] text-center text-white/85"
      style={{ fontSize: 'clamp(7px, .95cqw, 16px)' }}
    >
      Trusted by <strong className="font-extrabold text-amber-400">6,700</strong> users
    </p>
  </section>
}

function Landing({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return <main className="min-h-screen bg-[#101010] text-white">
    <section className="relative flex min-h-[680px] flex-col overflow-hidden bg-cover bg-center" style={{ backgroundImage: "linear-gradient(180deg,rgba(6,18,20,.42),rgba(15,10,8,.28) 45%,rgba(16,16,16,.75) 78%,#101010 100%),url('/images/vytal-hero.png')" }}>
      <header className="relative z-10 flex items-center justify-between px-5 py-5 sm:px-10 lg:px-14">
        <Brand dark />
        <nav className="hidden items-center gap-9 text-sm sm:flex"><a href="#how">How it works</a><a href="#coach">AI coach</a></nav>
        <div className="flex items-center gap-2">
          <button onClick={onSignIn} className="rounded-full border border-white/60 px-5 py-2.5 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10">Sign in</button>
          <button onClick={onStart} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-orange-100">Sign up</button>
        </div>
      </header>
      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 pb-24 text-center">
        <p className="mb-5 text-xs font-semibold uppercase tracking-[.3em] text-orange-200">Your training, with intention</p>
        <h1 className="max-w-3xl text-5xl font-extrabold leading-[.98] tracking-[-.055em] sm:text-7xl">Train smart.<br />Move with intention.</h1>
        <p className="mt-6 max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">A personal AI coach for workouts that fit your life, nutrition you can actually track, and progress you can feel.</p>
        <button onClick={onStart} className="mt-8 inline-flex items-center gap-3 rounded-full border border-white/70 px-6 py-3 text-sm font-semibold transition hover:border-[#ff4d0a] hover:bg-[#ff4d0a]">Build my free plan <ArrowRight size={16} /></button>
      </div>
      <a href="#how" aria-label="Scroll to how it works" className="absolute bottom-9 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/30 p-3 text-white/80"><ArrowDown size={18} /></a>
    </section>
    <HowItWorks />
    <section id="coach" className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8 sm:pb-24">
      <div className="flex flex-col gap-5 rounded-3xl border border-white/10 bg-gradient-to-br from-[#26170f] to-[#151515] p-7 sm:flex-row sm:items-center sm:justify-between sm:p-10">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-[#ff7040]"><Sparkles size={16}/> YOUR AI COACH</p>
          <h3 className="mt-3 text-2xl font-bold sm:text-3xl">More than a plan generator.</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/65">Ask questions, explore exercise swaps, and shape a draft together. You decide what becomes your plan.</p>
        </div>
        <button onClick={onStart} className="shrink-0 rounded-xl bg-[#ff4d0a] px-6 py-3 text-sm font-bold text-black hover:bg-[#ff7038]">Get started <ArrowRight className="ml-2 inline" size={16}/></button>
      </div>
      <p className="mt-12 text-center text-xs text-white/45">VYTAL supports your fitness journey — it is not a substitute for medical advice.</p>
    </section>
  </main>
}

function Auth({ survey, initialMode = 'register', initialPendingAssessmentRetry = false, initialEmail = '', onAuthenticated, onSetupPending, onBack, onCreateAccount, onDemo }: { survey: OnboardingCapture | null; initialMode?: 'register' | 'login'; initialPendingAssessmentRetry?: boolean; initialEmail?: string; onAuthenticated: (token: string, user: User) => void; onSetupPending: (setup: PendingAssessmentSetup | null) => void; onBack: () => void; onCreateAccount?: () => void; onDemo?: () => void }) {
  const [mode, setMode] = useState<'register' | 'login'>(initialMode)
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [name, setName] = useState(() => (typeof survey?.answers.preferredName === 'string' ? survey.answers.preferredName : ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pendingAssessmentRetry, setPendingAssessmentRetry] = useState(initialPendingAssessmentRetry)

  const switchMode = () => {
    setError('')
    if (mode === 'login' && onCreateAccount) {
      onCreateAccount()
      return
    }
    setMode(mode === 'register' ? 'login' : 'register')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    let accountCreated = false
    let assessmentSaved = false
    let setupAssessmentPending = false
    let pendingSetupStored = false
    try {
      if (mode === 'register' && !survey) {
        throw new Error('Complete the onboarding assessment before creating an account.')
      }
      const needsAssessment = (mode === 'register' || pendingAssessmentRetry) && Boolean(survey)
      const registrationAssessment = needsAssessment && survey
        ? toAssessmentPayload(survey.answers, survey.units)
        : null
      setupAssessmentPending = Boolean(registrationAssessment)
      assessmentSaved = !registrationAssessment
      if (mode === 'register') {
        await apiRequest<User>('/auth/register', undefined, {
          method: 'POST',
          body: { email, password, name },
        })
        accountCreated = true
        if (survey) {
          const setup = { email, survey }
          pendingSetupStored = storePendingAssessmentSetup(setup)
          onSetupPending(setup)
        }
      }
      const result = await apiRequest<{ access_token: string }>('/auth/login', undefined, {
        method: 'POST',
        body: { email, password },
      })
      const token = result.access_token
      if (typeof token !== 'string' || token.length === 0) {
        throw new Error('The sign-in response did not include a valid access token.')
      }
      if (registrationAssessment && survey) {
        await apiRequest('/assessments', token, {
          method: 'POST',
          body: registrationAssessment,
        })
        assessmentSaved = true
        setPendingAssessmentRetry(false)
        clearPendingAssessmentSetup()
        onSetupPending(null)
        const optionalMeasures = toOptionalSurveyMeasurements(survey.answers, survey.units)
        await Promise.allSettled(
          optionalMeasures.map((m) => apiRequest('/measurements', token, { method: 'POST', body: m })),
        )
        try {
          sessionStorage.setItem('vytal_local_preferences', JSON.stringify(extractLocalOnlyPreferences(survey.answers)))
        } catch {
          // Ignore storage errors; core assessment is already saved on the backend.
        }
      }
      const user = await apiRequest<User>('/auth/me', token)
      onAuthenticated(token, user)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to connect. Please try again.'
      if (accountCreated) setMode('login')
      const setupNeedsRetry = Boolean(setupAssessmentPending && survey && !assessmentSaved && (accountCreated || pendingAssessmentRetry))
      if (setupNeedsRetry && survey) {
        const setup = { email, survey }
        if (!pendingSetupStored) pendingSetupStored = storePendingAssessmentSetup(setup)
        onSetupPending(setup)
        setPendingAssessmentRetry(true)
        const accountMessage = accountCreated ? 'Your account was created, but setup did not finish:' : 'Setup did not finish:'
        const retryMessage = pendingSetupStored
          ? 'Sign in with this account to retry setup. Your survey is temporarily saved in this browser session.'
          : 'Keep this page open and retry; your browser could not save the pending assessment.'
        setError(`${accountMessage} ${message} ${retryMessage}`)
      } else if (accountCreated) {
        setPendingAssessmentRetry(false)
        setError(`Your account and assessment were saved, but sign-in could not finish: ${message} Sign in with this account to continue.`)
      } else {
        if (pendingAssessmentRetry && assessmentSaved) {
          setPendingAssessmentRetry(false)
          clearPendingAssessmentSetup()
          onSetupPending(null)
        }
        setError(message)
      }
    } finally {
      setBusy(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#111] px-5 py-10 text-white">
    <div className="w-full max-w-md">
      <button onClick={onBack} className="mb-8 inline-flex items-center gap-2 text-sm text-white/60 hover:text-white"><ArrowLeft size={16}/> Back</button>
      <div className="rounded-3xl border border-white/10 bg-[#191919] p-6 sm:p-9">
        <Brand dark />
        <p className="mt-8 text-xs font-semibold uppercase tracking-[.2em] text-[#ff7040]">Your next chapter</p>
        <h1 className="mt-2 text-3xl font-bold">{mode === 'register' ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-sm text-white/55">{mode === 'register' ? 'Your personalized fitness journey starts here.' : 'Sign in to pick up where you left off.'}</p>
        <form onSubmit={submit} className="mt-7 flex flex-col gap-4">
          {mode === 'register' && <label className="text-sm">Name<input required value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3 outline-none focus:border-[#ff4d0a]"/></label>}
          <label className="text-sm">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3 outline-none focus:border-[#ff4d0a]"/></label>
          <label className="text-sm">Password<input required type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3 outline-none focus:border-[#ff4d0a]"/></label>
          {error && <p role="alert" className="rounded-lg bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
          {mode === 'register' && survey && (
            <p className="rounded-lg border border-white/10 bg-white/[.03] p-3 text-xs leading-relaxed text-white/55">
              Your baseline metrics, training schedule, equipment, injuries, waist/chest measurements, and safety screening are saved to your VYTAL account. Additional lifestyle and diet preferences from the survey are kept locally in this browser session.
            </p>
          )}
          <button disabled={busy} className="mt-2 rounded-xl bg-[#ff4d0a] px-4 py-3 font-bold text-black disabled:opacity-50">{busy ? 'Connecting…' : pendingAssessmentRetry ? 'Retry setup' : mode === 'register' ? 'Create account' : 'Sign in'}</button>
        </form>
        {onDemo && <div className="mt-6 border-t border-white/10 pt-5">
          <p className="text-sm text-white/55">Want to explore without signing in?</p>
          <button type="button" onClick={onDemo} className="mt-3 w-full rounded-xl border border-[#ff7040]/50 px-4 py-3 text-sm font-semibold text-[#ff7040] transition hover:bg-[#ff4d0a]/10">Continue with demo account</button>
          <p className="mt-2 text-center text-xs text-white/35">Local sample data only. No account is created.</p>
        </div>}
        {pendingAssessmentRetry
          ? <p className="mt-5 text-center text-sm text-white/55">Sign in with this account to finish setup.</p>
          : <p className="mt-5 text-center text-sm text-white/55">{mode === 'register' ? 'Already have an account?' : 'New to VYTAL?'} <button type="button" onClick={switchMode} className="font-semibold text-white underline underline-offset-4">{mode === 'register' ? 'Sign in' : 'Create account'}</button></p>}
        <p className="mt-5 text-center text-xs text-white/35">Secure account access powered by the VYTAL API.</p>
      </div>
    </div>
  </main>
}

function Sidebar({ view, setView, onLogout, demoMode }: { view:View; setView:(v:View)=>void; onLogout:()=>void; demoMode: boolean }) {
  return <><aside className="fixed inset-y-0 left-0 z-20 hidden w-[228px] flex-col border-r border-white/8 bg-[#151515] px-5 py-7 lg:flex"><Brand dark/>{demoMode && <p className="mt-4 rounded-lg border border-[#ff7040]/25 bg-[#ff4d0a]/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[.14em] text-[#ff7040]">Local demo · sample data</p>}<p className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[.2em] text-white/35">Workspace</p><nav className="flex flex-col gap-1">{navItems.map(({id,label,icon:Icon})=><button key={id} onClick={()=>setView(id)} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${view===id?'bg-[#ff4d0a]/15 font-semibold text-[#ff7544]':'text-white/60 hover:bg-white/5 hover:text-white'}`}><Icon size={18}/>{label}</button>)}</nav><div className="mt-auto rounded-2xl border border-white/10 bg-white/[.035] p-4"><p className="text-xs font-semibold">Keep showing up.</p><p className="mt-1 text-xs leading-relaxed text-white/45">Small sessions add up. Your coach is here when you need it.</p><button onClick={()=>setView('coach')} className="mt-3 text-xs font-semibold text-[#ff7040]">Talk to your coach <ArrowRight className="ml-1 inline" size={13}/></button></div><button onClick={onLogout} className="mt-4 px-3 py-2 text-left text-xs text-white/45 hover:text-white">Log out</button></aside><nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-white/10 bg-[#151515]/95 px-1 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur lg:hidden">{navItems.map(({id,label,icon:Icon})=><button key={id} onClick={()=>setView(id)} className={`flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[10px] ${view===id?'text-[#ff7040]':'text-white/45'}`}><Icon size={19}/><span>{label}</span></button>)}</nav></>
}

function DemoToday({ setView, onStart, meals }: { setView:(v:View)=>void; onStart:()=>void; meals:Meal[] }) {
  const calories=meals.reduce((sum,m)=>sum+m.calories,1240), protein=meals.reduce((sum,m)=>sum+m.protein,80)
  return <><header className="mb-7"><p className="text-xs uppercase tracking-[.18em] text-white/40">Monday, November 16</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Good morning, Alex<span className="text-[#ff7040]">.</span></h1><p className="mt-2 text-sm text-white/50">One intentional session at a time.</p></header><div className="grid gap-4 xl:grid-cols-3"><article className="rounded-2xl border border-white/10 bg-[#191919] p-5"><div className="flex items-center justify-between"><div><p className="text-sm text-white/50">TODAY&apos;S SESSION</p><h2 className="mt-2 text-xl font-bold">Upper body</h2></div><span className="rounded-full bg-[#ff4d0a]/15 px-3 py-1 text-[10px] font-bold text-[#ff7040]">COACH PICK</span></div><p className="mt-2 text-sm text-white/55">45 min <span className="mx-1 text-white/25">·</span> 5 exercises</p><button onClick={onStart} className="mt-5 w-full rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black">Start workout <ArrowRight className="ml-2 inline" size={16}/></button></article><article className="rounded-2xl border border-white/10 bg-[#191919] p-5"><div className="flex items-center justify-between"><p className="text-sm text-white/50">DAILY FUEL</p><Utensils size={18} className="text-[#ff7040]"/></div><p className="mt-3 text-2xl font-bold">{calories.toLocaleString()} <span className="text-sm font-medium text-white/40">/ 2,000 kcal</span></p><div className="mt-3 h-2 rounded-full bg-white/10"><div className="h-full rounded-full bg-[#ff4d0a]" style={{width:`${Math.min(calories/20,100)}%`}}/></div><p className="mt-3 text-sm text-white/50">Protein {protein}g <span className="mx-1">·</span> Carbs 120g <span className="mx-1">·</span> Fat 40g</p><button onClick={()=>setView('eat')} className="mt-4 text-xs font-semibold text-[#ff7040]">Open meal log <ArrowRight className="ml-1 inline" size={13}/></button></article><article className="rounded-2xl border border-white/10 bg-[#191919] p-5"><div className="flex items-center justify-between"><p className="text-sm text-white/50">YOUR GOAL</p><Flame size={18} className="text-[#ff7040]"/></div><p className="mt-3 text-2xl font-bold">3 of 4 <span className="text-sm font-medium text-white/40">workouts this week</span></p><div className="mt-3 h-2 rounded-full bg-white/10"><div className="h-full w-3/4 rounded-full bg-[#ff4d0a]"/></div><p className="mt-3 text-sm text-white/50">One more to hit your weekly target.</p></article></div><div className="mt-5 grid gap-4 xl:grid-cols-[1.55fr_1fr]"><section className="rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="text-sm text-white/45">THIS WEEK</p><h2 className="mt-1 text-xl font-bold">Your rhythm</h2></div><button onClick={()=>setView('progress')} className="text-xs font-semibold text-[#ff7040]">See progress <ArrowRight className="ml-1 inline" size={13}/></button></div><div className="mt-6 grid grid-cols-7 gap-2">{['M','T','W','T','F','S','S'].map((d,i)=><div key={`${d}${i}`} className="text-center"><span className="text-[10px] text-white/35">{d}</span><div className={`mx-auto mt-2 flex size-9 items-center justify-center rounded-full text-xs ${i<3?'bg-[#ff4d0a] font-bold text-black':i===3?'border border-[#ff4d0a] text-[#ff7040]':'bg-white/5 text-white/45'}`}>{12+i}</div><span className="mt-2 block text-[9px] text-white/35">{i<3?'Done':i===3?'Today':'—'}</span></div>)}</div><div className="mt-6 flex items-center gap-3 rounded-xl bg-white/[.04] p-4"><span className="rounded-lg bg-[#ff4d0a]/15 p-2 text-[#ff7040]"><Sparkles size={18}/></span><p className="text-sm text-white/65">Consistency is built one day at a time. You&apos;re doing the work.</p></div></section><section className="rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="text-sm text-white/45">COACH CHECK-IN</p><h2 className="mt-1 text-xl font-bold">Need a hand?</h2></div><MessageCircle size={20} className="text-[#ff7040]"/></div><p className="mt-5 text-sm leading-relaxed text-white/55">Ask for a workout adjustment, a form cue, or a fresh perspective on your progress.</p><button onClick={()=>setView('coach')} className="mt-5 w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold hover:border-[#ff4d0a]">Chat with your coach <ArrowRight className="ml-2 inline" size={15}/></button></section></div></>
}

function DemoTrain({ onStart }: { onStart:()=>void }) {
  const [month,setMonth]=useState(0); const date=new Date(2026,10+month,1); const label=date.toLocaleString('en-US',{month:'long',year:'numeric'}); const days=new Date(date.getFullYear(),date.getMonth()+1,0).getDate(); const offset=(date.getDay()+6)%7
  return <><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-[.18em] text-white/40">Your training plan</p><h1 className="mt-2 text-3xl font-bold">Train with purpose</h1></div><button onClick={()=>alert('Tell your VYTAL coach what you want to train, and it can draft a plan for you.')} className="rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black"><Sparkles className="mr-2 inline" size={16}/>Build with AI</button></div><section className="mt-6 rounded-2xl border border-white/10 bg-[#191919] p-4 sm:p-6"><div className="flex items-center justify-between"><button aria-label="Previous month" onClick={()=>setMonth(month-1)} className="rounded-lg p-2 hover:bg-white/5"><ChevronLeft size={19}/></button><h2 className="font-semibold">{label}</h2><button aria-label="Next month" onClick={()=>setMonth(month+1)} className="rounded-lg p-2 hover:bg-white/5"><ChevronRight size={19}/></button></div><div className="mt-5 grid grid-cols-7 gap-1 text-center text-[10px] uppercase text-white/40">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=><span key={x} className="py-2">{x}</span>)}</div><div className="grid grid-cols-7 gap-1">{Array.from({length:offset},(_,i)=><span key={`empty${i}`}/>)}{Array.from({length:days},(_,i)=><button key={i} onClick={onStart} className={`min-h-12 rounded-lg text-xs sm:min-h-20 sm:text-sm ${(i+1)%3===0?'bg-[#ff4d0a]/10 text-[#ff7040] hover:bg-[#ff4d0a]/20':'text-white/65 hover:bg-white/5'}`}>{i+1}{(i+1)%3===0&&<span className="mt-1 block text-[8px] sm:text-[10px]">Workout</span>}</button>)}</div></section><section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5"><div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-widest text-white/40">Today · 45 min</p><h2 className="mt-1 text-xl font-bold">Upper body</h2></div><button onClick={onStart} className="rounded-xl bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black">Start session</button></div><div className="mt-5 grid gap-2 sm:grid-cols-2">{[['Dumbbell bench press','3 sets · 8–10 reps'],['Seated cable row','3 sets · 10–12 reps'],['Shoulder press','3 sets · 8–10 reps'],['Lat pulldown','3 sets · 10–12 reps']].map(([name,detail],i)=><div key={name} className="flex items-center gap-3 rounded-xl bg-white/[.035] p-3"><span className="flex size-8 items-center justify-center rounded-lg bg-white/5 text-xs text-white/55">0{i+1}</span><div><p className="text-sm font-semibold">{name}</p><p className="text-xs text-white/40">{detail}</p></div></div>)}</div></section></>
}

function DemoEat({ meals, setMeals }: { meals:Meal[]; setMeals:(v:Meal[])=>void }) {
 const [open,setOpen]=useState(false); const [name,setName]=useState(''); const [cal,setCal]=useState(''); const [protein,setProtein]=useState(''); const [kind,setKind]=useState('Lunch')
 const save=(e:FormEvent)=>{e.preventDefault();if(!name||!cal)return;setMeals([...meals,{name,calories:Number(cal),protein:Number(protein)||0,carbs:0,fat:0}]);setName('');setCal('');setProtein('');setOpen(false)}
 const total=meals.reduce((s,m)=>s+m.calories,1240)
 return <><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-[.18em] text-white/40">Nourish your progress</p><h1 className="mt-2 text-3xl font-bold">Today&apos;s food</h1></div><button onClick={()=>setOpen(!open)} className="rounded-xl bg-[#ff4d0a] px-4 py-3 text-sm font-bold text-black"><Plus className="mr-1 inline" size={16}/> Log a meal</button></div><section className="mt-6 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-7"><div className="flex items-end justify-between"><div><p className="text-sm text-white/45">CALORIES</p><p className="mt-2 text-4xl font-bold">{total.toLocaleString()}<span className="ml-2 text-sm font-normal text-white/40">/ 2,000 kcal</span></p></div><span className="rounded-full bg-[#ff4d0a]/15 p-3 text-[#ff7040]"><Flame size={21}/></span></div><div className="mt-5 h-2 rounded-full bg-white/10"><div className="h-full rounded-full bg-[#ff4d0a]" style={{width:`${Math.min(total/20,100)}%`}}/></div><div className="mt-6 grid grid-cols-3 gap-3">{[['Protein',`${meals.reduce((s,m)=>s+m.protein,80)}g`],['Carbs','120g'],['Fat','40g']].map(([a,b])=><div key={a} className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-white/45">{a}</p><p className="mt-1 font-bold">{b}</p></div>)}</div></section>{open&&<form onSubmit={save} className="mt-4 grid gap-3 rounded-2xl border border-[#ff4d0a]/35 bg-[#191919] p-5 sm:grid-cols-4"><label className="text-xs text-white/60 sm:col-span-2">Meal name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Chicken rice bowl" className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label><label className="text-xs text-white/60">Calories<input required type="number" min="0" value={cal} onChange={e=>setCal(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label><label className="text-xs text-white/60">Protein (g)<input type="number" min="0" value={protein} onChange={e=>setProtein(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"/></label><div className="flex items-center gap-3 sm:col-span-4"><select aria-label="Meal type" value={kind} onChange={e=>setKind(e.target.value)} className="rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm">{['Breakfast','Lunch','Dinner','Snack'].map(k=><option key={k}>{k}</option>)}</select><button className="rounded-lg bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black">Save meal</button><button type="button" onClick={()=>setOpen(false)} className="text-sm text-white/50">Cancel</button></div></form>}<section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5"><h2 className="font-semibold">Your meals</h2><div className="mt-4 flex flex-col divide-y divide-white/8">{[{name:'Greek yogurt & berries',calories:320,protein:24},{name:'Chicken rice bowl',calories:560,protein:38},{name:'Protein shake',calories:360,protein:18},...meals].map((m,i)=><div key={`${m.name}${i}`} className="flex items-center justify-between py-4"><div className="flex items-center gap-3"><span className="rounded-lg bg-white/5 p-2 text-[#ff7040]"><Utensils size={16}/></span><div><p className="text-sm font-medium">{m.name}</p><p className="text-xs text-white/40">{i<3?['Breakfast','Lunch','Snack'][i]:kind}</p></div></div><div className="text-right"><p className="text-sm font-semibold">{m.calories} kcal</p><p className="text-xs text-white/40">{m.protein}g protein</p></div></div>)}</div></section></>
}

function DemoProgress() {
 const [tab,setTab]=useState('Body'); return <><div><p className="text-xs uppercase tracking-[.18em] text-white/40">Your journey, in motion</p><h1 className="mt-2 text-3xl font-bold">Progress</h1></div><section className="mt-6 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-white/40">YOUR MOMENTUM</p><h2 className="mt-1 text-xl font-bold">You&apos;re building consistency</h2></div><div className="flex gap-2">{['Body','Workouts','Habits'].map(t=><button key={t} onClick={()=>setTab(t)} className={`rounded-lg px-3 py-2 text-xs ${tab===t?'bg-[#ff4d0a] font-bold text-black':'bg-white/5 text-white/60'}`}>{t}</button>)}</div></div><div className="mt-6 flex h-56 items-end gap-2 rounded-xl bg-white/[.035] p-4 sm:h-72">{[34,48,40,58,48,69,62,77,68,85,74,94].map((h,i)=><div key={i} className="flex flex-1 flex-col items-center justify-end gap-2"><div className={`w-full rounded-t-md ${i===11?'bg-[#ff4d0a]':'bg-[#ff4d0a]/40'}`} style={{height:`${h}%`}}/><span className="text-[9px] text-white/30">{i+1}</span></div>)}</div><p className="mt-3 text-xs text-white/40">{tab==='Body'?'Body measurements over the last 12 weeks':`${tab} activity over the last 12 weeks`}</p></section><div className="mt-4 grid gap-4 sm:grid-cols-3">{[['Workouts','12','This month'],['Current streak','3 days','Keep it going'],['Body weight','70.0 kg','Last logged today']].map(([a,b,c])=><article key={a} className="rounded-2xl border border-white/10 bg-[#191919] p-5"><p className="text-sm text-white/45">{a}</p><p className="mt-2 text-2xl font-bold">{b}</p><p className="mt-1 text-xs text-white/40">{c}</p></article>)}</div></>
}

function DemoCoach({ token, demoMode }: { token: string; demoMode: boolean }) {
 const [messages,setMessages]=useState<{role:'assistant'|'user';content:string}[]>([{role:'assistant',content:'Hey Alex! What would you like to work on today? I can help shape a workout plan, find exercise alternatives, or talk through your progress.'}]);const [text,setText]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('')
 const send=async(e:FormEvent)=>{e.preventDefault();if(demoMode){setError('Live coaching is unavailable in the local demo. Sign in to chat with your coach.');return}if(!text.trim()||busy)return;const message=text.trim();setMessages([...messages,{role:'user',content:message}]);setText('');setBusy(true);setError('');try{const response=await fetch(`${API}/chat`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({message})});if(!response.ok)throw new Error('Could not reach your coach. Please try again.');const reader=response.body?.getReader();if(!reader)throw new Error('Streaming is unavailable.');const decoder=new TextDecoder();let buffer='';let answer='';setMessages(prev=>[...prev,{role:'assistant',content:''}]);while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const events=buffer.split('\n\n');buffer=events.pop()||'';for(const ev of events){const type=ev.match(/^event: (.+)$/m)?.[1];const data=ev.match(/^data: (.*)$/m)?.[1];if(type==='token'&&data){try{answer+=JSON.parse(data)}catch{answer+=data}setMessages(prev=>{const copy=[...prev];copy[copy.length-1]={role:'assistant',content:answer};return copy})}}}}catch(err){setError(err instanceof Error?err.message:'Something went wrong.');setMessages(prev=>prev.slice(0,-(prev.at(-1)?.content===''?1:0)))}finally{setBusy(false)}}
 return <div className="flex min-h-[70vh] flex-col rounded-2xl border border-white/10 bg-[#191919]"><header className="flex items-center gap-3 border-b border-white/8 p-5"><span className="rounded-xl bg-[#ff4d0a]/15 p-2 text-[#ff7040]"><Sparkles size={19}/></span><div><h1 className="font-bold">VYTAL Coach</h1><p className="text-xs text-white/40">{demoMode ? 'Demo preview · live coaching requires an account' : 'Personalized to your goals and training'}</p></div></header><div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">{messages.map((m,i)=><div key={i} className={`max-w-[88%] rounded-2xl p-4 text-sm leading-relaxed ${m.role==='user'?'ml-auto bg-[#ff4d0a] text-black':'bg-white/[.06] text-white/85'}`}>{m.content||'Thinking…'}</div>)}{error&&<p role={demoMode?'status':'alert'} className={`text-sm ${demoMode?'text-white/55':'text-red-300'}`}>{error}</p>}{busy&&<p className="text-xs text-white/40">Your coach is thinking…</p>}</div><div className="border-t border-white/8 p-4"><div className="mb-3 flex flex-wrap gap-2">{['Build me a 3-day plan','What can replace push-ups?','How am I progressing?'].map(s=><button key={s} onClick={()=>setText(s)} className="rounded-full border border-white/10 px-3 py-2 text-xs text-white/55 hover:border-[#ff4d0a]/60">{s}</button>)}</div><form onSubmit={send} className="flex gap-2"><label htmlFor="coach-input" className="sr-only">Message your coach</label><input id="coach-input" value={text} onChange={e=>setText(e.target.value)} placeholder="Ask your coach anything…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none placeholder:text-white/35 focus:border-[#ff4d0a]"/><button disabled={busy||!text.trim()} aria-label="Send message" className="rounded-xl bg-[#ff4d0a] px-4 text-black disabled:opacity-40"><Send size={17}/></button></form></div></div>
}

function DemoWorkoutSession({ onExit }: { onExit:()=>void }) {
 const exercises=['Dumbbell bench press','Seated cable row','Shoulder press','Lat pulldown','Cable fly'];const [index,setIndex]=useState(0);const [done,setDone]=useState(false);const [timer,setTimer]=useState(false)
 if(done)return <div className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#191919] p-8 text-center"><span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#ff4d0a]/15 text-[#ff7040]"><Check size={26}/></span><h1 className="mt-5 text-2xl font-bold">Session complete.</h1><p className="mt-2 text-sm text-white/55">Nice work showing up for yourself today.</p><button onClick={onExit} className="mt-6 rounded-xl bg-[#ff4d0a] px-5 py-3 font-bold text-black">Back to today</button></div>
 return <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-[#191919] p-6 sm:p-9"><button onClick={onExit} className="text-sm text-white/50"><X className="mr-1 inline" size={15}/> End session</button><div className="mt-7 flex items-center justify-between"><div><p className="text-xs uppercase tracking-widest text-white/40">Exercise {index+1} of {exercises.length}</p><h1 className="mt-2 text-2xl font-bold">{exercises[index]}</h1></div><span className="rounded-xl bg-[#ff4d0a]/15 p-3 text-[#ff7040]"><Dumbbell size={22}/></span></div><div className="mt-7 rounded-2xl bg-white/[.04] p-5"><p className="text-sm text-white/55">Set {index+1} <span className="mx-2">·</span> 8–10 reps</p><div className="mt-4 grid grid-cols-2 gap-3"><label className="text-xs text-white/50">Reps<input aria-label="Repetitions completed" type="number" placeholder="0" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-lg text-white"/></label><label className="text-xs text-white/50">Weight (kg)<input aria-label="Weight used in kg" type="number" placeholder="0" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-lg text-white"/></label></div></div>{timer&&<p className="mt-4 flex items-center gap-2 text-sm text-[#ff7040]"><Timer size={16}/> Rest timer running · 01:30</p>}<div className="mt-6 flex gap-3"><button onClick={()=>setTimer(true)} className="flex-1 rounded-xl border border-white/15 py-3 text-sm font-semibold">Rest timer</button><button onClick={()=>index<exercises.length-1?setIndex(index+1):setDone(true)} className="flex-1 rounded-xl bg-[#ff4d0a] py-3 text-sm font-bold text-black">{index<exercises.length-1?'Log set & next':'Finish workout'} <ArrowRight className="ml-1 inline" size={15}/></button></div><div className="mt-5 h-1 overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-[#ff4d0a]" style={{width:`${((index+1)/exercises.length)*100}%`}}/></div></section>
}

export default function VytalApp() {
  const [stage, setStage] = useState<'landing' | 'survey' | 'auth' | 'app'>('landing')
  const [survey, setSurvey] = useState<OnboardingCapture | null>(null)
  const [pendingSetup, setPendingSetup] = useState<PendingAssessmentSetup | null>(null)
  const [token, setToken] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [view, setView] = useState<View>('today')
  const [authReturnTo, setAuthReturnTo] = useState<'landing' | 'survey'>('survey')
  const [demoMode, setDemoMode] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [authRestoreError, setAuthRestoreError] = useState('')
  const [dashboardActionError, setDashboardActionError] = useState('')
  const [sessionOpen, setSessionOpen] = useState(false)
  const [workout, setWorkout] = useState<ActiveWorkout | null>(null)
  const [demoMeals, setDemoMeals] = useState<Meal[]>([])
  const [coachPrompt, setCoachPrompt] = useState('')
  const [greeting, setGreeting] = useState('Welcome')

  useEffect(() => {
    setGreeting(new Date().getHours() < 12 ? 'Good morning' : 'Good evening')
  }, [])

  useEffect(() => {
    let active = true
    let savedToken = ''
    try {
      savedToken = sessionStorage.getItem('vytal_access_token') || ''
    } catch {
      if (active) setAuthRestoreError('This browser blocked session storage. You can still sign in for this tab.')
      setAuthReady(true)
      return
    }

    if (!savedToken) {
      try {
        const pending = readPendingAssessmentSetup()
        if (pending) {
          setPendingSetup(pending)
          setSurvey(pending.survey)
          setAuthReturnTo('survey')
          setStage('auth')
        }
      } catch (restoreError) {
        setAuthRestoreError(restoreError instanceof Error ? restoreError.message : 'Could not restore the pending setup.')
      }
      setAuthReady(true)
      return () => { active = false }
    }

    apiRequest<User>('/auth/me', savedToken).then((restoredUser) => {
      if (!active) return
      setToken(savedToken)
      setUser(restoredUser)
      setStage('app')
    }).catch((restoreError: unknown) => {
      if (!active) return
      if (restoreError instanceof ApiError && restoreError.status === 401) {
        try { sessionStorage.removeItem('vytal_access_token') } catch {
          setAuthRestoreError('Your saved session expired. Sign in again to continue.')
        }
        setAuthRestoreError('Your saved session expired. Sign in again to continue.')
      } else {
        setAuthRestoreError(restoreError instanceof Error ? restoreError.message : 'Could not restore your sign-in session.')
      }
    }).finally(() => {
      if (active) setAuthReady(true)
    })

    return () => { active = false }
  }, [])

  useEffect(() => {
    if (stage !== 'app' || demoMode || !token) return
    let active = true
    Promise.all([
      apiRequest<WorkoutPlan[]>('/workout-plans', token),
      apiRequest<WorkoutSessionRecord | null>('/sessions/active', token),
    ]).then(([plans, activeSession]) => {
      if (!active) return
      if (!activeSession) {
        setWorkout(null)
        return
      }
      const plan = plans.find((item) => item.id === activeSession.plan_id)
      const day = plan?.days.find((item) => item.routine.id === activeSession.routine_id)
      if (!plan || !day) {
        setDashboardActionError('An active workout was found, but its plan could not be loaded. Open Train to check your plans.')
        return
      }
      setWorkout({ record: activeSession, plan, day })
    }).catch((loadError: unknown) => {
      if (active) setDashboardActionError(loadError instanceof Error ? loadError.message : 'Could not restore an active workout.')
    })
    return () => { active = false }
  }, [demoMode, stage, token])

  const startWorkout = async (plan: WorkoutPlan, day: WorkoutPlanDay) => {
    setDashboardActionError('')
    try {
      const record = await apiRequest<WorkoutSessionRecord>('/sessions', token, {
        method: 'POST',
        body: { plan_id: plan.id, routine_id: day.routine.id },
      })
      setWorkout({ record, plan, day })
      setSessionOpen(true)
    } catch (requestError) {
      setDashboardActionError(requestError instanceof Error ? requestError.message : 'Could not start this workout.')
    }
  }

  const startReportWorkout = async (reportPlan: ReportPlan, reportDay: ReportPlanDay) => {
    setDashboardActionError('')
    try {
      const plans = await cachedApiRequest<WorkoutPlan[]>('/workout-plans', token)
      const fullPlan = plans.find((item) => item.code === reportPlan.code)
      const fullDay = fullPlan?.days.find((item) => item.routine.id === reportDay.routine_id)
      if (!fullPlan || !fullDay) {
        setDashboardActionError('Could not load the full workout plan details. Open Train to start this session.')
        return
      }
      await startWorkout(fullPlan, fullDay)
    } catch (requestError) {
      setDashboardActionError(requestError instanceof Error ? requestError.message : 'Could not start this workout.')
    }
  }

  const authenticate = (accessToken: string, authenticatedUser: User) => {
    clearApiCache()
    clearPendingAssessmentSetup()
    setPendingSetup(null)
    try {
      sessionStorage.setItem('vytal_access_token', accessToken)
    } catch {
      setDashboardActionError('Signed in for this tab, but the browser could not save your session.')
    }
    setDemoMode(false)
    setToken(accessToken)
    setUser(authenticatedUser)
    setSurvey(null)
    setStage('app')
  }

  const logout = async () => {
    let logoutError = ''
    if (!demoMode && token) {
      try {
        await apiRequest('/auth/logout', token, { method: 'POST' })
      } catch (requestError) {
        logoutError = requestError instanceof Error ? `Signed out locally, but backend logout failed: ${requestError.message}` : 'Signed out locally, but backend logout failed.'
      }
    }
    try {
      sessionStorage.removeItem('vytal_access_token')
      sessionStorage.removeItem('vytal_local_preferences')
    } catch {
      logoutError = logoutError || 'The browser could not clear the saved session. Close this tab to end the local session.'
    }
    clearApiCache()
    setToken('')
    setUser(null)
    setWorkout(null)
    setSessionOpen(false)
    setDemoMode(false)
    setCoachPrompt('')
    setAuthRestoreError(logoutError)
    setDashboardActionError('')
    setStage('landing')
  }

  if (!authReady) {
    return <main className="flex min-h-screen items-center justify-center bg-[#101010] text-sm text-white/55">Restoring your VYTAL session…</main>
  }

  if (stage === 'landing') {
    return <div>
      {authRestoreError && <p role="status" className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl rounded-xl border border-amber-400/20 bg-[#191919] p-4 text-sm text-amber-100">{authRestoreError}</p>}
      <Landing onStart={() => setStage('survey')} onSignIn={() => { setAuthReturnTo('landing'); setStage('auth') }}/>
    </div>
  }

  if (stage === 'survey') {
    return <OnboardingQuestionnaire
      onBack={() => setStage('landing')}
      onDone={(answers, units) => {
        setSurvey({ answers, units })
        setAuthReturnTo('survey')
        setStage('auth')
      }}
    />
  }

  if (stage === 'auth') {
    return <Auth
      survey={survey}
      initialMode={pendingSetup ? 'login' : authReturnTo === 'landing' ? 'login' : 'register'}
      initialPendingAssessmentRetry={pendingSetup !== null}
      initialEmail={pendingSetup?.email ?? ''}
      onSetupPending={setPendingSetup}
      onBack={() => setStage(pendingSetup ? 'landing' : authReturnTo)}
      onCreateAccount={authReturnTo === 'landing' ? () => { setAuthReturnTo('survey'); setStage('survey') } : undefined}
      onDemo={process.env.NODE_ENV !== 'production' ? () => {
        setDemoMode(true)
        setToken('')
        setUser(null)
        setWorkout(null)
        setView('today')
        setSessionOpen(false)
        setDemoMeals([])
        setStage('app')
      } : undefined}
      onAuthenticated={authenticate}
    />
  }

  return <div className="min-h-screen bg-[#101010] text-white">
    <Sidebar view={view} setView={(nextView) => { setView(nextView); setSessionOpen(false) }} onLogout={() => void logout()} demoMode={demoMode}/>
    <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/8 bg-[#101010]/95 px-5 py-3 backdrop-blur lg:hidden">
      <Brand dark/>
      {demoMode
        ? <span className="rounded-full border border-[#ff7040]/25 bg-[#ff4d0a]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#ff7040]">Local demo</span>
        : <span className="text-xs text-white/45">{greeting}, {user?.name || 'there'}</span>}
    </header>
    <main className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 sm:px-7 lg:ml-[228px] lg:px-10 lg:py-9">
      {dashboardActionError && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-950/30 p-4 text-sm text-red-200">{dashboardActionError}</p>}
      {sessionOpen
        ? demoMode
          ? <DemoWorkoutSession onExit={() => { setSessionOpen(false); setView('today') }}/>
          : workout
            ? <ConnectedWorkoutSession
                key={workout.record.id}
                token={token}
                workout={workout}
                onExit={() => { setWorkout(null); setSessionOpen(false); setView('today') }}
                onComplete={() => setDashboardActionError('')}
                onStartNextWorkout={startWorkout}
              />
            : <p className="text-sm text-white/50">Loading your active workout…</p>
        : demoMode
          ? view === 'today'
            ? <DemoToday setView={setView} onStart={() => setSessionOpen(true)} meals={demoMeals}/>
            : view === 'train'
              ? <DemoTrain onStart={() => setSessionOpen(true)}/>
              : view === 'eat'
                ? <DemoEat meals={demoMeals} setMeals={setDemoMeals}/>
                : view === 'progress'
                  ? <DemoProgress/>
                  : <DemoCoach token={token} demoMode/>
          : view === 'today'
            ? <ConnectedToday token={token} user={user} setView={setView} onStart={startReportWorkout} onResume={() => setSessionOpen(true)} activeWorkout={workout?.record.status === 'active'}/>
            : view === 'train'
              ? <ConnectedTrain token={token} onStart={startWorkout} onResume={() => setSessionOpen(true)} onBuildAI={() => { setCoachPrompt('Create a workout plan tailored to my assessment, goals, schedule, and available equipment. Save it as a draft for me to review.'); setView('coach') }} activeWorkout={workout?.record.status === 'active'}/>
              : view === 'eat'
                ? <ConnectedEat token={token}/>
                : view === 'progress'
                  ? <ConnectedProgress token={token}/>
                  : <ConnectedCoach token={token} initialPrompt={coachPrompt} onPromptUsed={() => setCoachPrompt('')} onPlansChanged={() => setView('train')}/>}
    </main>
  </div>
}
