export type FitnessLevel = 'beginner' | 'intermediate' | 'advanced'
export type Equipment =
  | 'dumbbells'
  | 'barbell'
  | 'resistance_bands'
  | 'gym_access'
  | 'pull_bar'
  | 'dip_bar'
  | 'paralletes'
  | 'gymnastic_rings'
  | 'punching_bag'
  | 'bike'
  | 'none'
export type WorkoutStyle = 'calisthenics' | 'gym' | 'cardio' | 'parkour' | 'cycling' | 'martial_arts'

export type User = {
  id: string
  email: string
  name: string
  created_at: string
}

export type AssessmentCreate = {
  age: number
  weight_kg: number
  height_cm: number
  fitness_level: FitnessLevel
  equipment: Equipment[]
  workout_style: WorkoutStyle[]
  injuries: string | null
  days_per_week: number
  safety_has_red_flags: boolean
  safety_acknowledged: true
  safety_notes: string | null
}

export type AssessmentResponse = AssessmentCreate & {
  id: string
  user_id: string
  created_at: string
}

export type WorkoutPlanCode = {
  code: string
  name: string
  status: 'draft' | 'active' | 'archived'
}

export type PaginatedResponse<T> = {
  data: T[]
  pagination: {
    page: number
    page_size: number
    total: number
    total_pages: number
    has_next: boolean
    has_prev: boolean
  }
}

export type Exercise = {
  id: string
  name: string
  muscle_groups: string[]
  equipment_required: Equipment[]
  exercise_type: 'reps' | 'timed' | 'rep_failure' | 'timed_failure'
  notes: string | null
  is_verified: boolean
}

export type RoutineExercise = {
  exercise_id: string
  sets: number
  target_reps: number | null
  target_duration_seconds: number | null
  rest_time_seconds: number
  order: number
  exercise: Exercise
}

export type Routine = {
  id: string
  name: string
  exercises: RoutineExercise[]
}

export type WorkoutPlanDay = {
  day_number: number
  label: string
  routine: Routine
}

export type WorkoutPlan = {
  id: string
  code: string
  name: string
  description: string | null
  status: 'draft' | 'active' | 'archived'
  created_at: string
  days: WorkoutPlanDay[]
}

export type MealLog = {
  id: string
  user_id: string
  meal_name: string
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  calories: number
  protein_g: number
  carbs_g: number
  fats_g: number
  is_estimated: boolean
  timestamp: string
  notes: string | null
}

export type NutritionSummary = {
  date: string
  total_calories: number
  total_protein_g: number
  total_carbs_g: number
  total_fats_g: number
  meal_count: number
  estimated_meal_count: number
}

export type WorkoutSessionRecord = {
  id: string
  plan_id: string
  routine_id: string
  status: 'active' | 'completed' | 'abandoned'
  started_at: string
  completed_at: string | null
  sets: {
    id: string
    exercise_id: string
    set_number: number
    actual_reps: number | null
    actual_duration_seconds: number | null
    actual_weight: number | null
    logged_at: string
  }[]
}

export type GoalType = 'weight' | 'strength' | 'consistency' | 'body_measure' | 'nutrition'
export type MeasurementMetric = 'weight' | 'waist' | 'chest' | 'arms' | 'body_fat' | 'legs' | 'calves' | 'forearms'

export type Goal = {
  id: string
  goal_type: GoalType
  target_value: number
  current_value: number | null
  deadline: string | null
  exercise_name?: string | null
  target_reps?: number | null
  body_part?: string | null
  target_workouts_per_week?: number | null
  protein_target_g?: number | null
  status: 'active' | 'achieved' | 'abandoned'
  notes: string | null
}

export type GoalCreatePayload = {
  goal_type: GoalType
  target_value: number
  deadline?: string | null
  exercise_name?: string | null
  target_reps?: number | null
  body_part?: string | null
  target_workouts_per_week?: number | null
  protein_target_g?: number | null
  notes?: string | null
}

export type Measurement = {
  id: string
  metric: MeasurementMetric
  value: number
  unit: string
  logged_at: string
}

// Flattened shape returned by GET /reports/generate (via _serialize_plan)
export type ReportPlanExercise = {
  exercise_id: string
  name: string | null
  sets: number
  target_reps: number | null
  target_duration_seconds: number | null
  rest_time_seconds: number
  order: number
}

export type ReportPlanDay = {
  day_number: number
  label: string
  routine_id: string
  routine_name: string | null
  exercises: ReportPlanExercise[]
}

export type ReportPlan = {
  code: string
  name: string
  description: string | null
  status: string
  days: ReportPlanDay[]
  ai_label?: string | null
}

export type ProgressReport = {
  latest_assessment: AssessmentCreate | null
  active_plans: ReportPlan[]
  goals: {
    id: string
    goal_type: string
    status: string
    target_value: number
    current_value: number | null
    deadline: string | null
    progress: number | null
  }[]
  nutrition_summary_30_days: {
    days: number
    total_calories: number
    avg_daily_calories: number
    total_protein_g: number
    total_carbs_g: number
    total_fats_g: number
    meal_count: number
  }
  session_history_30_days: {
    id: string
    status: string
    started_at: string | null
    completed_at: string | null
  }[]
  measurement_history: Measurement[]
}

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim()
export const API_BASE_URL = (configuredApiUrl || (
  process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8010' : ''
)).replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

type CacheEntry = { data: unknown; ts: number }
const apiCache = new Map<string, CacheEntry>()

function cacheKey(path: string, token?: string) {
  return `${token ? token.slice(-16) : 'anon'}:${path}`
}

export function getCachedApi<T>(path: string, token?: string): { data: T; ageMs: number } | undefined {
  const entry = apiCache.get(cacheKey(path, token))
  if (!entry) return undefined
  return { data: entry.data as T, ageMs: Date.now() - entry.ts }
}

export function setCachedApi<T>(path: string, token: string | undefined, data: T): void {
  apiCache.set(cacheKey(path, token), { data, ts: Date.now() })
}

export function invalidateApiCache(prefixes?: string[]): void {
  if (!prefixes || prefixes.length === 0) {
    apiCache.clear()
    return
  }
  for (const key of apiCache.keys()) {
    const pathPart = key.slice(key.indexOf(':') + 1)
    if (prefixes.some((prefix) => pathPart.startsWith(prefix))) {
      apiCache.delete(key)
    }
  }
}

export function clearApiCache(): void {
  apiCache.clear()
}

function invalidateForMutation(path: string): void {
  if (path.startsWith('/workout-plans')) invalidateApiCache(['/workout-plans', '/reports'])
  else if (path.startsWith('/routines')) invalidateApiCache(['/routines', '/workout-plans', '/reports'])
  else if (path.startsWith('/exercises')) invalidateApiCache(['/exercises', '/routines', '/workout-plans'])
  else if (path.startsWith('/sessions')) invalidateApiCache(['/sessions', '/reports'])
  else if (path.startsWith('/nutrition')) invalidateApiCache(['/nutrition', '/reports'])
  else if (path.startsWith('/goals')) invalidateApiCache(['/goals', '/reports'])
  else if (path.startsWith('/measurements')) invalidateApiCache(['/measurements', '/reports'])
  else if (path.startsWith('/assessments')) invalidateApiCache(['/assessments', '/reports'])
  else if (path.startsWith('/chat')) invalidateApiCache(['/chat'])
}

export async function apiRequest<T>(
  path: string,
  token?: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('Set NEXT_PUBLIC_API_URL to your VYTAL backend URL.')
  }

  const method = options.method ?? 'GET'
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new Error(`Could not reach the VYTAL backend at ${API_BASE_URL} while requesting ${method} ${path}. Check that the URL is correct, the API is running, and it allows this frontend origin.`)
  }

  if (response.status === 204) {
    if (method !== 'GET') invalidateForMutation(path)
    return undefined as T
  }

  const responseText = await response.text()
  let payload: unknown = null
  if (responseText) {
    try {
      payload = JSON.parse(responseText)
    } catch {
      payload = responseText
    }
  }

  if (!response.ok) {
    const body = payload && typeof payload === 'object' ? payload as Record<string, unknown> : null
    const errorBody = body?.error && typeof body.error === 'object'
      ? body.error as Record<string, unknown>
      : body
    const message = typeof errorBody?.message === 'string'
      ? errorBody.message
      : typeof errorBody?.detail === 'string'
        ? errorBody.detail
        : typeof payload === 'string' && payload
          ? payload
          : `Request failed (${response.status} ${response.statusText}).`
    const code = typeof errorBody?.code === 'string' ? errorBody.code : undefined
    throw new ApiError(message, response.status, code)
  }

  if (method === 'GET') {
    setCachedApi(path, token, payload)
  } else {
    invalidateForMutation(path)
  }
  return payload as T
}

export async function cachedApiRequest<T>(
  path: string,
  token: string,
  ttlMs = 60_000,
): Promise<T> {
  const cached = getCachedApi<T>(path, token)
  if (cached && cached.ageMs < ttlMs) {
    return cached.data
  }
  return apiRequest<T>(path, token)
}

const asRecord = (value: unknown) =>
  value && typeof value === 'object' ? value as Record<string, unknown> : {}

const asNumber = (value: unknown, label: string) => {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) throw new Error(`Please provide a valid ${label} in your assessment.`)
  return number
}

export function toAssessmentPayload(
  answers: Record<string, unknown>,
  units: Record<string, string>,
): AssessmentCreate {
  const demographics = asRecord(answers.demographics)
  const limitations = Array.isArray(answers.limitations) ? answers.limitations.filter((item): item is string => typeof item === 'string') : []
  const weight = asNumber(answers.weight, 'weight')
  const heightCm = units.demographics === 'ft-in'
    ? (() => {
        const feet = Number(demographics.feet)
        const inches = Number(demographics.inches ?? 0)
        if (!Number.isFinite(feet) || feet <= 0 || !Number.isFinite(inches) || inches < 0 || inches >= 12) {
          throw new Error('Enter a valid height in feet and inches.')
        }
        return feet * 30.48 + inches * 2.54
      })()
    : asNumber(demographics.height, 'height')
  const weightKg = units.weight === 'lbs' ? weight / 2.2046226218 : weight
  const fitnessAnswer = String(answers.experience ?? '')
  const fitnessLevel: FitnessLevel = fitnessAnswer.startsWith('Intermediate')
    ? 'intermediate'
    : fitnessAnswer.startsWith('Fitness Enthusiast')
      ? 'advanced'
      : fitnessAnswer.startsWith('Fitness Beginner')
        ? 'beginner'
        : (() => { throw new Error('Choose a fitness experience level before continuing.') })()
  const workoutLocation = String(answers.workoutLocation ?? '')
  const trainingSplit = String(answers.trainingSplit ?? '')
  const equipment: Equipment[] = workoutLocation.startsWith('Full Commercial Gym')
    ? ['gym_access', 'barbell', 'dumbbells']
    : workoutLocation.startsWith('Home Gym')
      ? ['dumbbells', 'resistance_bands', 'pull_bar']
      : workoutLocation.startsWith('Bodyweight')
        ? ['none']
        : (() => { throw new Error('Choose your workout location before continuing.') })()
  const workoutStyle: WorkoutStyle[] = trainingSplit.startsWith('Cardio & Conditioning')
    ? ['cardio']
    : workoutLocation.startsWith('Bodyweight')
      ? ['calisthenics']
      : ['gym']
  const daysAnswer = String(answers.trainingDays ?? '')
  const daysPerWeek = daysAnswer.startsWith('2 ')
    ? 2
    : daysAnswer.startsWith('3 ')
      ? 3
      : daysAnswer.startsWith('4 ')
        ? 4
        : daysAnswer.startsWith('5+')
          ? 5
          : 0
  if (!daysPerWeek) throw new Error('Choose how many days per week you can train.')

  const injuryDetails = [
    ...limitations.filter((item) => item !== 'None'),
    typeof answers.limitationsOther === 'string' ? answers.limitationsOther.trim() : '',
    typeof answers.avoidedMovements === 'string' && answers.avoidedMovements.trim().toLowerCase() !== 'none'
      ? `Movements to avoid: ${answers.avoidedMovements.trim()}`
      : '',
  ].filter(Boolean).join('; ').slice(0, 500)
  const safetyAnswer = typeof answers.safetyRedFlags === 'string'
    ? answers.safetyRedFlags.trim().toLowerCase()
    : ''
  const hasRedFlags = safetyAnswer === 'yes'

  const age = asNumber(demographics.age, 'age')
  if (age < 13 || age > 100) throw new Error('Age must be between 13 and 100.')
  if (safetyAnswer !== 'yes' && safetyAnswer !== 'no') {
    throw new Error('Complete the safety screening before creating your assessment.')
  }
  if (answers.consent !== true) throw new Error('Consent is required before creating your assessment.')
  if (!heightCm || heightCm < 100 || heightCm > 300) throw new Error('Enter a valid height in your assessment.')
  if (weightKg < 0.1 || weightKg > 500) throw new Error('Enter a valid weight in your assessment.')

  return {
    age: Math.round(age),
    weight_kg: weightKg,
    height_cm: heightCm,
    fitness_level: fitnessLevel,
    equipment,
    workout_style: workoutStyle,
    injuries: injuryDetails || null,
    days_per_week: daysPerWeek,
    safety_has_red_flags: hasRedFlags,
    safety_acknowledged: true,
    safety_notes: hasRedFlags ? injuryDetails || 'User reported at least one listed safety concern.' : null,
  }
}

export function toKg(value: number, unit: 'kg' | 'lbs'): number {
  return unit === 'lbs' ? Number((value / 2.2046226218).toFixed(2)) : value
}

export function toCm(value: number, unit: 'cm' | 'in' | 'inches'): number {
  return unit === 'in' || unit === 'inches' ? Number((value * 2.54).toFixed(2)) : value
}

export function toOptionalSurveyMeasurements(
  answers: Record<string, unknown>,
  units: Record<string, string>,
): { metric: 'chest' | 'waist'; value: number; unit: 'cm' }[] {
  const raw = asRecord(answers.measurements)
  const measureUnit = units.measurements === 'inches' ? 'inches' : 'cm'
  const out: { metric: 'chest' | 'waist'; value: number; unit: 'cm' }[] = []
  for (const metric of ['chest', 'waist'] as const) {
    const val = Number(raw[metric])
    if (raw[metric] !== '' && raw[metric] != null && Number.isFinite(val) && val > 0) {
      out.push({ metric, value: toCm(val, measureUnit), unit: 'cm' })
    }
  }
  return out
}

const LOCAL_PREFERENCE_KEYS = [
  'preferredName', 'mainGoal', 'targetMetric', 'sessionLength', 'dailySchedule',
  'sleep', 'stress', 'obstacle', 'favoriteMovements', 'avoidExercises',
  'trainingSplit', 'strengthBenchmark', 'dietPreference', 'foodRestrictions',
  'foodRestrictionsOther', 'mealCount', 'trackingExperience', 'eatingPattern',
  'nutritionGoal', 'hydration', 'bodyResponse', 'progressIndicator',
] as const

export function extractLocalOnlyPreferences(answers: Record<string, unknown>): Record<string, unknown> {
  const demographics = asRecord(answers.demographics)
  const measurements = asRecord(answers.measurements)
  const prefs: Record<string, unknown> = {}
  for (const key of LOCAL_PREFERENCE_KEYS) {
    if (answers[key] !== undefined && answers[key] !== '') {
      prefs[key] = answers[key]
    }
  }
  if (typeof demographics.sex === 'string' && demographics.sex) {
    prefs.sex = demographics.sex
  }
  const extraMeasures: Record<string, unknown> = {}
  for (const k of ['neck', 'hips', 'thighs']) {
    if (measurements[k] !== undefined && measurements[k] !== '') extraMeasures[k] = measurements[k]
  }
  if (Object.keys(extraMeasures).length > 0) prefs.extraMeasurements = extraMeasures
  return prefs
}
