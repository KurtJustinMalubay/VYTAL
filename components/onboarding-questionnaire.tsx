'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { onboardingQuestions, type Question } from '@/lib/onboarding-questions'
import { applyMultiSelectExclusivity, calculateProgress, validateAnswer, type Answers } from '@/lib/onboarding-validation'

const STORAGE_KEY = 'vytal-onboarding'

function Brand() {
  return <span className="inline-flex items-center gap-2 text-[1.15rem] font-black tracking-[-.05em]"><span className="text-[#ff4d0a] text-2xl leading-none">✓</span>VYTAL</span>
}

export function submitAssessment(answers: Answers) {
  // TODO: Replace this stub with the future AI assessment API call.
  console.info('VYTAL assessment submitted', answers)
}

export function onAssessmentReady() {
  // TODO: Plug the AI-generated follow-up-questions screen in here.
  console.info('VYTAL placeholder assessment ready')
}

function LoadingAssessment({ answers }: { answers: Answers }) {
  useEffect(() => {
    submitAssessment(answers)
    // Placeholder timer for the AI follow-up-question flow.
    const timer = window.setTimeout(onAssessmentReady, 3000)
    return () => window.clearTimeout(timer)
  }, [answers])

  return <main className="flex min-h-screen flex-col bg-[#0f0f0f] px-5 py-6 text-white" aria-live="polite">
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
      <Brand />
      <nav className="hidden items-center gap-8 text-sm sm:flex" aria-label="Primary navigation">
        <a className="border-b border-[#ff4d0a] pb-1 text-[#ff7040]" href="#home">Home</a>
        <a className="text-white/75" href="#coach">AI Coach</a>
        <a className="text-white/75" href="#plan">My Plan</a>
      </nav>
    </header>
    <div className="mx-auto mt-8 w-full max-w-5xl">
      <p className="mb-2 text-right text-sm text-[#ff7040]" aria-live="polite">100%</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full w-full rounded-full bg-[#ff4d0a]" /></div>
    </div>
    <section className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="vytal-loader" aria-label="Finalizing assessment"><span className="vytal-loader-check">✓</span></div>
      <h1 className="mt-8 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">Wait as VYTAL is finalizing your assessment</h1>
      <p className="mt-3 text-sm text-white/55">We are bringing your answers together.</p>
    </section>
  </main>
}

export default function OnboardingQuestionnaire({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Answers>({})
  const [units, setUnits] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}')
      if (saved.answers) setAnswers(saved.answers)
      if (Number.isInteger(saved.index)) setIndex(saved.index)
      if (saved.units) setUnits(saved.units)
    } catch {}
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ index, answers, units })) } catch {}
  }, [index, answers, units, hydrated])

  const question = onboardingQuestions[index]
  const answer = answers[question?.id]
  const error = useMemo(() => question ? validateAnswer(question, answer) : null, [question, answer])
  const progress = loading ? 100 : calculateProgress(index, onboardingQuestions.length)

  const setAnswer = (value: unknown) => setAnswers((current) => ({ ...current, [question.id]: value }))

  if (loading) return <LoadingAssessment answers={answers} />
  if (!question) return null

  const continueAnswer = () => {
    if (validateAnswer(question, answer)) return
    if (index === onboardingQuestions.length - 1) {
      setLoading(true)
      return
    }
    setIndex((current) => current + 1)
  }

  const unit = units[question.id] || question.units?.[0] || ''
  const setUnit = (value: string) => setUnits((current) => ({ ...current, [question.id]: value }))

  const renderOptions = (q: Question) => q.type === 'multi-select'
    ? <div className="grid gap-3 sm:grid-cols-2">{q.options?.map((option) => {
        const selected = (answer as string[] | undefined)?.includes(option) ?? false
        return <button key={option} type="button" aria-pressed={selected} onClick={() => {
          const next = applyMultiSelectExclusivity((answer as string[] | undefined) || [], option)
          setAnswer(next)
          if (option === 'Other' && !next.includes('Other')) {
            setAnswers((current) => ({ ...current, [`${question.id}Other`]: '' }))
          }
        }} className={`min-h-20 rounded-xl border px-5 py-4 text-left text-sm font-semibold transition ${selected ? 'border-[#ff7040] bg-[#4a1a08] text-[#ffb18f] shadow-[inset_0_0_0_1px_rgba(255,112,64,.15)]' : 'border-white/15 bg-[#1e1e1e] text-white hover:border-white/40'}`}>{option}{selected && <Check className="float-right text-[#ff7040]" size={18} />}</button>
      })}</div>
    : <div className="grid gap-3 sm:grid-cols-2">{q.options?.map((option, optionIndex) => {
        const selected = answer === option
        return <button key={option} type="button" aria-pressed={selected} onClick={() => setAnswer(option)} className={`min-h-20 rounded-xl border px-5 py-4 text-left text-sm font-semibold transition ${selected ? 'border-[#ff7040] bg-[#4a1a08] text-[#ffb18f]' : 'border-white/15 bg-[#1e1e1e] text-white hover:border-white/40'} ${q.options && q.options.length === 5 && optionIndex === 4 ? 'sm:col-span-2 sm:w-[calc(50%-6px)]' : ''}`}>{option}{selected && <Check className="float-right text-[#ff7040]" size={18} />}</button>
      })}</div>

  const renderCurrent = () => {
    if (question.type === 'single-select' || question.type === 'multi-select') return renderOptions(question)
    if (question.type === 'text') return <textarea aria-label={question.title} value={(answer as string) || ''} onChange={(event) => setAnswer(event.target.value)} placeholder={question.placeholder} className="min-h-36 w-full resize-y rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base text-white outline-none placeholder:text-white/35 focus:border-[#ff7040]" />
    if (question.type === 'consent') return <label className="flex cursor-pointer gap-4 rounded-2xl border border-white/15 bg-[#1e1e1e] p-5"><input type="checkbox" checked={answer === true} onChange={(event) => setAnswer(event.target.checked)} className="mt-1 size-5 shrink-0 accent-[#ff4d0a]" /><span className="text-sm leading-relaxed text-white/80">{question.consentText}</span></label>
    if (question.type === 'number') return <div><div className="mb-4 flex w-fit rounded-lg border border-white/15 p-1">{question.units?.map((unitOption) => <button key={unitOption} type="button" onClick={() => setUnit(unitOption)} className={`rounded-md px-3 py-2 text-xs font-bold ${unit === unitOption ? 'bg-[#ff4d0a] text-black' : 'text-white/60'}`}>{unitOption}</button>)}</div><input aria-label={question.title} type="number" inputMode="decimal" value={(answer as string | number) || ''} onChange={(event) => setAnswer(event.target.value)} placeholder={question.placeholder} className="w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base text-white outline-none focus:border-[#ff7040]" /></div>
    if (question.type === 'composite') {
      const composite = (answer as Record<string, unknown>) || {}
      const updateField = (fieldId: string, value: unknown) => setAnswer({ ...composite, [fieldId]: value })
      return <div className="grid gap-4 sm:grid-cols-2">{question.units && <div className="sm:col-span-2 flex w-fit rounded-lg border border-white/15 p-1">{question.units.map((unitOption) => <button key={unitOption} type="button" onClick={() => setUnit(unitOption)} className={`rounded-md px-3 py-2 text-xs font-bold ${unit === unitOption ? 'bg-[#ff4d0a] text-black' : 'text-white/60'}`}>{unitOption}</button>)}</div>}{
        question.fields?.map((field) => field.type === 'sex'
          ? <fieldset key={field.id} className="sm:col-span-2"><legend className="mb-3 text-sm font-semibold">{field.label}</legend><div className="grid gap-3 sm:grid-cols-3">{['Male', 'Female', 'Prefer not to say'].map((sex) => <button type="button" key={sex} aria-pressed={composite.sex === sex} onClick={() => updateField('sex', sex)} className={`rounded-xl border px-4 py-4 text-sm font-semibold ${composite.sex === sex ? 'border-[#ff7040] bg-[#4a1a08] text-[#ffb18f]' : 'border-white/15 bg-[#1e1e1e] text-white'}`}>{sex}</button>)}</div></fieldset>
          : field.id === 'height' && unit === 'ft-in'
            ? <div key={field.id} className="grid grid-cols-2 gap-3"><label className="text-sm font-semibold">Feet<input type="number" inputMode="decimal" value={(composite.feet as string) || ''} onChange={(event) => updateField('feet', event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base font-normal text-white outline-none focus:border-[#ff7040]" /></label><label className="text-sm font-semibold">Inches<input type="number" inputMode="decimal" value={(composite.inches as string) || ''} onChange={(event) => updateField('inches', event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base font-normal text-white outline-none focus:border-[#ff7040]" /></label></div>
          : field.type === 'number'
            ? <label key={field.id} className="text-sm font-semibold">{field.label}<input type="number" inputMode="decimal" value={(composite[field.id] as string) || ''} onChange={(event) => updateField(field.id, event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base font-normal text-white outline-none focus:border-[#ff7040]" /></label>
            : <label key={field.id} className="text-sm font-semibold">{field.label}<input type="text" value={(composite[field.id] as string) || ''} onChange={(event) => updateField(field.id, event.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 text-base font-normal text-white outline-none focus:border-[#ff7040]" /></label>)}
      </div>
    }
    return null
  }

  const selectedList = (answer as string[] | undefined) || []
  const needsOtherText = question.otherTextField && selectedList.includes('Other')
  const clinicalPain = /(?:pain|injury|injuries|chronic|avoid|surgery|doctor|physician|physical therapist)/i.test(String(answer || ''))

  return <main className="flex min-h-screen flex-col bg-[#0f0f0f] px-5 pb-6 pt-5 text-white sm:px-10 sm:pt-8">
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
      <header className="flex items-center justify-between"><Brand /><nav className="hidden items-center gap-8 text-sm sm:flex" aria-label="Primary navigation"><a className="border-b border-[#ff4d0a] pb-1 text-[#ff7040]" href="#home">Home</a><a className="text-white/75" href="#coach">AI Coach</a><a className="text-white/75" href="#plan">My Plan</a></nav></header>
      <div className="mt-8 flex items-center justify-between"><button type="button" onClick={() => index === 0 ? onBack() : setIndex((current) => current - 1)} className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm hover:bg-white/5"><ArrowLeft size={16} /> Back</button><span className="text-xs text-white/45">Step {index + 1} of {onboardingQuestions.length}</span></div>
      <div className="mt-5"><p className="mb-2 text-right text-sm text-[#ff7040]" aria-live="polite">{progress}%</p><div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#ff4d0a] transition-[width] duration-500" style={{ width: `${progress}%` }} /></div></div>
      <section className="mt-8 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#ff7040]">{question.step}</p>
        <h1 className="mt-3 max-w-4xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{question.title}</h1>
        {question.subtitle && <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#ff7040]">{question.subtitle}</p>}
        {question.type === 'consent' && <p className="mt-5 max-w-3xl text-sm leading-relaxed text-white/65">VYTAL provides AI-generated workout and nutrition drafts. You have the option to submit these plans for review and approval by qualified fitness professionals before carrying a professional endorsement. Do you consent to VYTAL processing your physical measurements, workout logs, and nutritional data to generate personalized recommendations under these terms?</p>}
        <div className="mt-8">{renderCurrent()}</div>
        {needsOtherText && <label className="mt-4 block text-sm font-semibold">Please specify<input type="text" value={(answers[`${question.id}Other`] as string) || ''} onChange={(event) => setAnswers((current) => ({ ...current, [`${question.id}Other`]: event.target.value }))} className="mt-2 w-full rounded-xl border border-white/15 bg-[#1e1e1e] px-4 py-4 font-normal text-white outline-none focus:border-[#ff7040]" /></label>}
        {clinicalPain && question.id === 'avoidedMovements' && <p role="note" className="mt-4 rounded-xl border border-[#ff7040]/30 bg-[#ff4d0a]/10 p-4 text-sm text-[#ffc3ad]">This may need professional oversight. Consider discussing this limitation with a qualified healthcare professional for guidance. This notice is informational only.</p>}
        {error && answer !== undefined && <p role="alert" aria-live="polite" className="mt-4 text-sm text-red-300">{error}</p>}
      </section>
      <footer className="mt-9 flex items-center justify-end border-t border-white/10 pt-5"><button type="button" disabled={!!validateAnswer(question, answer)} onClick={continueAnswer} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#ff4d0a] px-5 py-3 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto">{index === onboardingQuestions.length - 1 ? 'Finish' : 'Continue'}<ArrowRight size={16} /></button></footer>
    </div>
  </main>
}
