'use client'

import Model, { type IExerciseData } from 'react-body-highlighter'
import type { MuscleGroup, Workout } from '@/lib/dashboard-data'
import { muscleNameMap } from './muscleMap'

type BodyMapProps = {
  workout: Workout | null
  view: 'front' | 'back'
  gender?: 'male' | 'female'
}

export type BodyVisualizerProps = {
  primary: MuscleGroup[]
  secondary: MuscleGroup[]
  view: 'anterior' | 'posterior'
  gender: 'male' | 'female'
  rest: boolean
}

export function getMuscleColors(workout: Workout | null): Record<MuscleGroup, string> {
  const base = '#c8cbd0'
  if (!workout) {
    return {
      chest: '#8b8d91',
      abs: '#8b8d91',
      obliques: '#8b8d91',
      shoulders: '#8b8d91',
      biceps: '#8b8d91',
      triceps: '#8b8d91',
      forearms: '#8b8d91',
      quads: '#8b8d91',
      calves: '#8b8d91',
      'inner-thighs': '#8b8d91',
    }
  }

  const target = new Set(workout.targetMuscles)
  const secondary = new Set(workout.secondaryMuscles)
  const groups: MuscleGroup[] = ['chest', 'abs', 'obliques', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'calves', 'inner-thighs']
  return groups.reduce((colors, group) => {
    colors[group] = target.has(group) ? '#dc5b45' : secondary.has(group) ? '#6f9fc7' : base
    return colors
  }, {} as Record<MuscleGroup, string>)
}

function toExerciseData(primary: MuscleGroup[], secondary: MuscleGroup[], rest: boolean): IExerciseData[] {
  if (rest) return []
  const primaryMuscles = new Set(primary.flatMap((group) => muscleNameMap[group]))
  const secondaryMuscles = new Set(secondary.flatMap((group) => muscleNameMap[group]))
  const data: IExerciseData[] = []

  if (primaryMuscles.size) {
    data.push({ name: 'Primary muscles', muscles: Array.from(primaryMuscles), frequency: 2 })
  }
  if (secondaryMuscles.size) {
    data.push({ name: 'Secondary muscles', muscles: Array.from(secondaryMuscles), frequency: 1 })
  }
  return data
}

function BodyVisualizer({ primary, secondary, view, rest }: BodyVisualizerProps) {
  const data = toExerciseData(primary, secondary, rest)
  const bodyLabel = rest
    ? 'Rest day, no muscles targeted'
    : `Today's workout targets ${primary.join(', ')}${secondary.length ? `; secondary: ${secondary.join(', ')}` : ''}`

  return (
    <div
      role="img"
      aria-label={bodyLabel}
      className="body-visualizer relative flex h-[620px] w-full max-w-[420px] items-center justify-center sm:h-[720px] lg:h-[850px]"
    >
      <div className="body-visualizer-vignette absolute inset-0" aria-hidden="true" />
      <Model
        type={view === 'posterior' ? 'posterior' : 'anterior'}
        data={data}
        bodyColor={rest ? '#7d7f82' : '#cbd0d3'}
        highlightedColors={['#669bc7', '#e05d43']}
        style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        svgStyle={{ width: '100%', height: '100%', maxWidth: '420px', filter: 'drop-shadow(0 16px 24px rgba(0,0,0,.62))', transition: 'opacity 500ms ease, fill 500ms ease' }}
      />
    </div>
  )
}

export function BodyMap({ workout, view }: BodyMapProps) {
  const posteriorOnly = new Set<MuscleGroup>(['triceps', 'calves'])
  const primary = workout?.targetMuscles ?? []
  const secondary = workout?.secondaryMuscles ?? []
  const backPreferred =
    primary.length > 0 &&
    primary.some((group) => posteriorOnly.has(group)) &&
    !primary.some((group) => ['chest', 'abs', 'obliques', 'quads', 'biceps', 'shoulders'].includes(group))

  return (
    <BodyVisualizer
      primary={primary}
      secondary={secondary}
      view={view === 'back' || backPreferred ? 'posterior' : 'anterior'}
      gender="male"
      rest={!workout}
    />
  )
}
