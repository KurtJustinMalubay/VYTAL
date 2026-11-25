export type MuscleGroup =
  | 'chest'
  | 'abs'
  | 'obliques'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quads'
  | 'calves'
  | 'inner-thighs'

export type User = {
  firstName: string
}

export type Metric = {
  current: number
  goal: number
  unit: string
}

export type WeeklyProgress = {
  overallPercent: number
  calories: Metric
  progress: Metric
  train: Metric
}

export type AttendanceStatus = 'attended' | 'missed' | 'upcoming' | 'today' | 'rest'

export type AttendanceDay = {
  label: 'M' | 'T' | 'W' | 'TH' | 'F' | 'S'
  status: AttendanceStatus
}

export type Workout = {
  title: string
  focusLabel: string
  targetMuscles: MuscleGroup[]
  secondaryMuscles: MuscleGroup[]
  exerciseImages: string[]
  platformName: string
}

export type Insight = {
  title: string
  message: string
}

export type WeightPoint = {
  date: string
  kg: number
}

export type WeeklySummary = {
  explanation: string
  recommendations: string
}

export const dashboardUser: User = {
  firstName: 'Ben',
}

export const weeklyProgress: WeeklyProgress = {
  overallPercent: 89,
  calories: { current: 1240, goal: 2000, unit: 'kcal' },
  progress: { current: 1240, goal: 2000, unit: '%' },
  train: { current: 1240, goal: 2000, unit: 'sessions' },
}

export const attendanceDays: AttendanceDay[] = [
  { label: 'M', status: 'attended' },
  { label: 'T', status: 'attended' },
  { label: 'W', status: 'attended' },
  { label: 'TH', status: 'today' },
  { label: 'F', status: 'upcoming' },
  { label: 'S', status: 'rest' },
  { label: 'S', status: 'rest' },
]

export const workoutDay: Workout = {
  title: 'Full-body Strength',
  focusLabel: 'Tricep focus Session',
  targetMuscles: ['chest', 'abs', 'shoulders', 'triceps', 'quads'],
  secondaryMuscles: ['obliques', 'biceps', 'forearms', 'calves', 'inner-thighs'],
  exerciseImages: ['/exercise-start.svg', '/exercise-end.svg'],
  platformName: 'LYFTA',
}

export const restDay: Workout | null = null

export const insights: Insight[] = [
  {
    title: 'Insights for you',
    message: 'Your protein has been low for 3 days. Try adding eggs or yogurt at breakfast.',
  },
]

export const weightPoints: WeightPoint[] = [
  { date: '2026-10-14', kg: 73.8 },
  { date: '2026-10-21', kg: 72.2 },
  { date: '2026-10-28', kg: 71.5 },
  { date: '2026-11-04', kg: 70.4 },
  { date: '2026-11-11', kg: 69.8 },
  { date: '2026-11-18', kg: 69.1 },
]

export const weeklySummary: WeeklySummary = {
  explanation:
    'Your weight trend is moving gradually downward while you maintain consistent nutrition and training habits.',
  recommendations:
    'Keep a steady protein intake, prioritize recovery between sessions, and review your weekly averages rather than day-to-day changes.',
}
