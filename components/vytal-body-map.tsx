'use client'

import { useEffect, useMemo, useState } from 'react'
import Model, { type IExerciseData, type IMuscleStats, type Muscle } from 'react-body-highlighter'

const MUSCLE_LABELS: Partial<Record<Muscle, string>> = {
  chest: 'Chest',
  'upper-back': 'Upper back',
  'lower-back': 'Lower back',
  trapezius: 'Traps',
  'front-deltoids': 'Front delts',
  'back-deltoids': 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearm: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  quadriceps: 'Quads',
  hamstring: 'Hamstrings',
  gluteal: 'Glutes',
  calves: 'Calves',
  adductor: 'Inner thighs',
  abductors: 'Outer hips',
  neck: 'Neck',
}

const BACKEND_GROUP_TO_MUSCLES: Record<string, Muscle[]> = {
  chest: ['chest'],
  back: ['upper-back', 'lower-back', 'trapezius'],
  shoulders: ['front-deltoids', 'back-deltoids'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  forearms: ['forearm'],
  core: ['abs', 'obliques'],
  abs: ['abs'],
  glutes: ['gluteal'],
  quads: ['quadriceps'],
  hamstrings: ['hamstring'],
  calves: ['calves'],
  neck: ['neck'],
  full_body: ['chest', 'upper-back', 'front-deltoids', 'abs', 'quadriceps', 'gluteal'],
  cardio: ['quadriceps', 'hamstring', 'calves', 'abs'],
}

const KEYWORD_MUSCLES: { pattern: RegExp; primary: Muscle[]; secondary?: Muscle[] }[] = [
  { pattern: /\b(bench|chest|pec|fly(?:es)?|flies|crossover|push[\s-]?ups?|dips?)\b/i, primary: ['chest'], secondary: ['front-deltoids', 'triceps'] },
  { pattern: /\b(pull[\s-]?ups?|chin[\s-]?ups?|lat|pulldowns?|rows?|pullovers?|face pulls?)\b/i, primary: ['upper-back'], secondary: ['biceps', 'back-deltoids', 'forearm'] },
  { pattern: /\b(deadlifts?|rdls?|good mornings?|back extensions?|hyperextensions?|kettlebell swings?)\b/i, primary: ['lower-back', 'hamstring'], secondary: ['gluteal', 'trapezius'] },
  { pattern: /\b(shoulders?|overhead|ohp|arnold|lateral raises?|front raises?|deltoids?|military press(?:es)?)\b/i, primary: ['front-deltoids', 'back-deltoids'], secondary: ['triceps', 'trapezius'] },
  { pattern: /\b(shrugs?|traps?|farmer)\b/i, primary: ['trapezius'], secondary: ['forearm'] },
  { pattern: /\b(biceps?|curls?|hammer|preacher)\b/i, primary: ['biceps'], secondary: ['forearm'] },
  { pattern: /\b(triceps?|skullcrushers?|pushdowns?|kickbacks?)\b/i, primary: ['triceps'] },
  { pattern: /\b(forearms?|wrists?)\b/i, primary: ['forearm'] },
  { pattern: /\b(squats?|leg press(?:es)?|leg extensions?|lunges?|split squats?|bulgarian|step[\s-]?ups?|goblet)\b/i, primary: ['quadriceps', 'gluteal'], secondary: ['hamstring', 'calves'] },
  { pattern: /\b(leg curls?|hamstrings?)\b/i, primary: ['hamstring'], secondary: ['calves'] },
  { pattern: /\b(hip thrusts?|glutes?|bridges?)\b/i, primary: ['gluteal'], secondary: ['hamstring'] },
  { pattern: /\b(calves|calf)\b/i, primary: ['calves'] },
  { pattern: /\b(planks?|crunch(?:es)?|sit[\s-]?ups?|abs?|leg raises?|hollow|core|dead[\s-]?bugs?|bird[\s-]?dogs?)\b/i, primary: ['abs'], secondary: ['obliques'] },
  { pattern: /\b(russian twists?|side planks?|obliques?|woodchops?)\b/i, primary: ['obliques'], secondary: ['abs'] },
  { pattern: /\b(burpees?|jumps?|running|run|sprints?|bike|cycling|erg|rowing)\b/i, primary: ['quadriceps', 'calves'], secondary: ['hamstring', 'gluteal', 'abs'] },
]

const POSTERIOR_MUSCLES = new Set<Muscle>([
  'upper-back',
  'lower-back',
  'trapezius',
  'back-deltoids',
  'triceps',
  'hamstring',
  'gluteal',
  'calves',
])

const ANTERIOR_MUSCLES = new Set<Muscle>([
  'chest',
  'abs',
  'obliques',
  'quadriceps',
  'biceps',
  'front-deltoids',
])

export type BodyMapExerciseInput = {
  id?: string
  name: string | null
  muscleGroups?: string[] | null
}

const RECOVERY_OR_MOBILITY_PATTERN = /\b(warm[\s-]?up|cool[\s-]?down|stretch(?:ing)?|mobility|recovery|foam roll)\b/i

export function inferMusclesForExercise(ex: BodyMapExerciseInput): { primary: Muscle[]; secondary: Muscle[] } {
  const primary = new Set<Muscle>()
  const secondary = new Set<Muscle>()
  const name = (ex.name ?? '').trim()
  const isMobilityOrStretch = Boolean(name && RECOVERY_OR_MOBILITY_PATTERN.test(name))

  // 1. Authoritative backend muscle_groups first
  for (const raw of ex.muscleGroups ?? []) {
    const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
    const mapped = BACKEND_GROUP_TO_MUSCLES[key]
    if (mapped) {
      if (key === 'full_body' && isMobilityOrStretch) {
        mapped.forEach((m) => secondary.add(m))
      } else {
        mapped.forEach((m) => primary.add(m))
      }
    }
  }

  // 2. Exercise name keywords for finer primary/secondary muscles & fallback
  if (name) {
    for (const rule of KEYWORD_MUSCLES) {
      if (rule.pattern.test(name)) {
        if (primary.size === 0) {
          rule.primary.forEach((m) => primary.add(m))
        } else {
          // If backend already gave broad group, add any extra keyword primary as secondary
          rule.primary.forEach((m) => {
            if (!primary.has(m)) secondary.add(m)
          })
        }
        rule.secondary?.forEach((m) => secondary.add(m))
      }
    }
  }

  for (const m of primary) secondary.delete(m)
  return { primary: Array.from(primary), secondary: Array.from(secondary) }
}

export function VytalBodyMap({
  exercises,
  selectedExerciseId,
  dayLabel,
  onClearSelection,
}: {
  exercises: BodyMapExerciseInput[]
  selectedExerciseId?: string | null
  dayLabel?: string | null
  onClearSelection?: () => void
}) {
  const [view, setView] = useState<'anterior' | 'posterior'>('anterior')
  const [clickedMuscle, setClickedMuscle] = useState<Muscle | null>(null)

  const selectedExercise = useMemo(
    () => (selectedExerciseId ? exercises.find((e) => (e.id ?? e.name) === selectedExerciseId) ?? null : null),
    [exercises, selectedExerciseId],
  )

  const activeExercises = useMemo(
    () => (selectedExercise ? [selectedExercise] : exercises),
    [exercises, selectedExercise],
  )

  const { data, primaryList, secondaryList } = useMemo(() => {
    const primary = new Set<Muscle>()
    const secondary = new Set<Muscle>()
    for (const ex of activeExercises) {
      const res = inferMusclesForExercise(ex)
      res.primary.forEach((m) => primary.add(m))
      res.secondary.forEach((m) => secondary.add(m))
    }
    for (const m of primary) secondary.delete(m)

    const items: IExerciseData[] = []
    if (primary.size > 0) {
      items.push({ name: 'Primary', muscles: Array.from(primary), frequency: 2 })
    }
    if (secondary.size > 0) {
      items.push({ name: 'Secondary', muscles: Array.from(secondary), frequency: 1 })
    }
    return {
      data: items,
      primaryList: Array.from(primary),
      secondaryList: Array.from(secondary),
    }
  }, [activeExercises])

  // Clear any previously clicked muscle chip when switching the isolated exercise
  useEffect(() => {
    setClickedMuscle(null)
  }, [selectedExerciseId])

  // Auto-orient Front / Back when an exercise (or session) primarily targets posterior vs anterior muscles
  useEffect(() => {
    if (primaryList.length === 0) return
    const hasPosterior = primaryList.some((m) => POSTERIOR_MUSCLES.has(m))
    const hasAnterior = primaryList.some((m) => ANTERIOR_MUSCLES.has(m))
    if (hasPosterior && !hasAnterior) {
      setView('posterior')
    } else if (hasAnterior && !hasPosterior) {
      setView('anterior')
    }
  }, [selectedExerciseId, primaryList])

  const matchingExercisesForClick = useMemo(() => {
    if (!clickedMuscle) return []
    return exercises
      .filter((ex) => {
        const { primary, secondary } = inferMusclesForExercise(ex)
        return primary.includes(clickedMuscle) || secondary.includes(clickedMuscle)
      })
      .map((ex) => ex.name)
      .filter((name): name is string => Boolean(name))
  }, [clickedMuscle, exercises])

  const isRest = exercises.length === 0 || data.length === 0
  const isFullBodyIsolated = Boolean(
    selectedExercise &&
      (selectedExercise.muscleGroups?.some((g) => g.trim().toLowerCase().replace(/[\s-]+/g, '_') === 'full_body') ||
        RECOVERY_OR_MOBILITY_PATTERN.test(selectedExercise.name ?? '')),
  )

  const handleMuscleClick = (stats: IMuscleStats) => {
    setClickedMuscle((prev) => (prev === stats.muscle ? null : stats.muscle))
  }

  return (
    <div className="flex flex-col items-center">
      <div className="flex w-full items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-xs uppercase tracking-wider text-white/40">Target muscles</p>
            {selectedExercise && (
              <span className="rounded-full bg-[#ff4d0a]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#ff8659]">
                Isolated
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <p className="truncate text-sm font-semibold text-white/90">
              {selectedExercise?.name || dayLabel || 'Rest / recovery'}
            </p>
            {selectedExercise && onClearSelection && (
              <button
                type="button"
                onClick={onClearSelection}
                className="shrink-0 text-[11px] font-medium text-white/45 underline-offset-2 hover:text-white hover:underline"
              >
                Show all
              </button>
            )}
          </div>
        </div>
        <div className="flex gap-1 rounded-lg bg-black/30 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setView('anterior')}
            className={`rounded-md px-2.5 py-1 font-semibold transition ${view === 'anterior' ? 'bg-[#e85d2a] text-white' : 'text-white/60 hover:text-white'}`}
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => setView('posterior')}
            className={`rounded-md px-2.5 py-1 font-semibold transition ${view === 'posterior' ? 'bg-[#e85d2a] text-white' : 'text-white/60 hover:text-white'}`}
          >
            Back
          </button>
        </div>
      </div>

      <div className="relative mt-3 flex h-[320px] w-full items-center justify-center rounded-2xl bg-black/20 p-3">
        <Model
          type={view}
          data={data}
          bodyColor={isRest ? '#57595e' : '#8b929e'}
          highlightedColors={['#6897bf', '#e85d2a']}
          onClick={handleMuscleClick}
          style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          svgStyle={{ width: '100%', height: '100%', maxWidth: '210px', cursor: 'pointer', filter: 'drop-shadow(0 12px 20px rgba(0,0,0,.55))' }}
        />
      </div>

      <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-white/65">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#e85d2a]" /> Primary
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#6897bf]" /> Secondary
          </span>
        </div>
        {clickedMuscle && (
          <span className="rounded-md bg-white/[.06] px-2 py-0.5 text-[11px] text-white/85">
            {MUSCLE_LABELS[clickedMuscle] ?? clickedMuscle.replace('-', ' ')}
            {matchingExercisesForClick.length > 0 ? `: ${matchingExercisesForClick.join(', ')}` : ''}
          </span>
        )}
      </div>

      {(primaryList.length > 0 || secondaryList.length > 0) && (
        <div className="mt-2.5 flex w-full flex-wrap gap-1.5">
          {primaryList.map((m) => (
            <span key={`p-${m}`} className="rounded-full bg-[#ff4d0a]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#ff8659]">
              {MUSCLE_LABELS[m] ?? m}
            </span>
          ))}
          {secondaryList.map((m) => (
            <span key={`s-${m}`} className="rounded-full bg-[#6f9fc7]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#8eb9de]">
              {MUSCLE_LABELS[m] ?? m}
            </span>
          ))}
        </div>
      )}
      {isFullBodyIsolated && (
        <p className="mt-2 w-full text-[11px] text-white/45">
          Full-body movement — activates all major muscle groups shown above.
        </p>
      )}
    </div>
  )
}
