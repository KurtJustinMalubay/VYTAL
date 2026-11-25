'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { ClipboardCheck, X } from 'lucide-react'
import {
  apiRequest,
  type AssessmentResponse,
  type Equipment,
  type FitnessLevel,
  type WorkoutStyle,
} from '@/lib/vytal-api'

const EQUIPMENT_OPTIONS: Equipment[] = [
  'gym_access', 'barbell', 'dumbbells', 'resistance_bands', 'pull_bar',
  'dip_bar', 'paralletes', 'gymnastic_rings', 'punching_bag', 'bike', 'none',
]

const STYLE_OPTIONS: WorkoutStyle[] = [
  'gym', 'calisthenics', 'cardio', 'parkour', 'cycling', 'martial_arts',
]

export function AssessmentModal({
  token,
  onClose,
  onSaved,
}: {
  token: string
  onClose: () => void
  onSaved: () => void
}) {
  const [latest, setLatest] = useState<AssessmentResponse | null>(null)
  const [history, setHistory] = useState<AssessmentResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)

  const [age, setAge] = useState('')
  const [weightKg, setWeightKg] = useState('')
  const [heightCm, setHeightCm] = useState('')
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner')
  const [daysPerWeek, setDaysPerWeek] = useState('3')
  const [equipment, setEquipment] = useState<Equipment[]>(['none'])
  const [workoutStyle, setWorkoutStyle] = useState<WorkoutStyle[]>(['gym'])
  const [injuries, setInjuries] = useState('')
  const [hasRedFlags, setHasRedFlags] = useState(false)
  const [safetyNotes, setSafetyNotes] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      apiRequest<AssessmentResponse>('/assessments/latest', token).catch(() => null),
      apiRequest<AssessmentResponse[]>('/assessments', token),
    ])
      .then(([latestItem, list]) => {
        if (!active) return
        setLatest(latestItem)
        setHistory(list)
        if (latestItem) {
          setAge(String(latestItem.age))
          setWeightKg(String(latestItem.weight_kg))
          setHeightCm(String(latestItem.height_cm))
          setFitnessLevel(latestItem.fitness_level)
          setDaysPerWeek(String(latestItem.days_per_week))
          setEquipment(latestItem.equipment.length ? latestItem.equipment : ['none'])
          setWorkoutStyle(latestItem.workout_style.length ? latestItem.workout_style : ['gym'])
          setInjuries(latestItem.injuries ?? '')
          setHasRedFlags(latestItem.safety_has_red_flags)
          setSafetyNotes(latestItem.safety_notes ?? '')
        }
        setError('')
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load assessments.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [token])

  const toggleItem = <T extends string>(list: T[], item: T, setList: (next: T[]) => void) => {
    if (list.includes(item)) {
      if (list.length > 1) setList(list.filter((entry) => entry !== item))
    } else {
      setList([...list, item])
    }
  }

  const submitReassessment = async (event: FormEvent) => {
    event.preventDefault()
    if (!acknowledged) {
      setError('Please acknowledge the safety screening statement before saving.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const created = await apiRequest<AssessmentResponse>('/assessments', token, {
        method: 'POST',
        body: {
          age: Math.round(Number(age)),
          weight_kg: Number(weightKg),
          height_cm: Number(heightCm),
          fitness_level: fitnessLevel,
          equipment,
          workout_style: workoutStyle,
          injuries: injuries.trim() || null,
          days_per_week: Math.round(Number(daysPerWeek)),
          safety_has_red_flags: hasRedFlags,
          safety_acknowledged: true,
          safety_notes: hasRedFlags ? safetyNotes.trim() || injuries.trim() || 'Reported safety concern.' : null,
        },
      })
      setLatest(created)
      setHistory((prev) => [created, ...prev])
      setEditing(false)
      setAcknowledged(false)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reassessment.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 bg-[#191919] p-6 text-white">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-[#ff4d0a]/15 p-2 text-[#ff7040]"><ClipboardCheck size={18} /></span>
            <div>
              <h2 className="text-lg font-bold">Fitness Assessment</h2>
              <p className="text-xs text-white/45">View your baseline or submit an updated reassessment</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close assessment" className="rounded-lg p-2 text-white/50 hover:bg-white/5 hover:text-white"><X size={18} /></button>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}

        {loading ? (
          <p className="mt-6 text-sm text-white/45">Loading assessment…</p>
        ) : editing ? (
          <form onSubmit={submitReassessment} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs text-white/60">Age<input required type="number" min={13} max={100} value={age} onChange={(e) => setAge(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
              <label className="text-xs text-white/60">Weight (kg)<input required type="number" min={1} max={500} step="any" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
              <label className="text-xs text-white/60">Height (cm)<input required type="number" min={50} max={300} step="any" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-white/60">Fitness level
                <select value={fitnessLevel} onChange={(e) => setFitnessLevel(e.target.value as FitnessLevel)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </label>
              <label className="text-xs text-white/60">Days per week (1–7)<input required type="number" min={1} max={7} value={daysPerWeek} onChange={(e) => setDaysPerWeek(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
            </div>
            <div>
              <p className="text-xs text-white/60">Equipment</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EQUIPMENT_OPTIONS.map((item) => (
                  <button key={item} type="button" onClick={() => toggleItem(equipment, item, setEquipment)} className={`rounded-lg border px-2.5 py-1 text-xs capitalize ${equipment.includes(item) ? 'border-[#ff7040] bg-[#ff4d0a]/15 text-[#ff7040]' : 'border-white/10 text-white/55'}`}>
                    {item.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs text-white/60">Workout style</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {STYLE_OPTIONS.map((item) => (
                  <button key={item} type="button" onClick={() => toggleItem(workoutStyle, item, setWorkoutStyle)} className={`rounded-lg border px-2.5 py-1 text-xs capitalize ${workoutStyle.includes(item) ? 'border-[#ff7040] bg-[#ff4d0a]/15 text-[#ff7040]' : 'border-white/10 text-white/55'}`}>
                    {item.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-xs text-white/60">Injuries / limitations (optional)<input maxLength={500} value={injuries} onChange={(e) => setInjuries(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
            <label className="flex items-center gap-2 text-xs text-white/75">
              <input type="checkbox" checked={hasRedFlags} onChange={(e) => setHasRedFlags(e.target.checked)} className="accent-[#ff4d0a]" />
              I have an exercise safety concern (chest pain, dizziness, or doctor-advised restriction)
            </label>
            {hasRedFlags && (
              <label className="block text-xs text-white/60">Safety notes<input maxLength={500} value={safetyNotes} onChange={(e) => setSafetyNotes(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
            )}
            <label className="flex items-start gap-2 text-xs text-white/75">
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-0.5 accent-[#ff4d0a]" />
              I acknowledge VYTAL provides fitness coaching, not medical diagnosis or treatment.
            </label>
            <div className="flex gap-3 pt-2">
              <button disabled={saving} className="rounded-xl bg-[#ff4d0a] px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">{saving ? 'Saving…' : 'Save reassessment'}</button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-white/65">Cancel</button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            {latest ? (
              <div className="rounded-2xl bg-white/[.04] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[#ff7040]">Latest assessment</p>
                    <p className="mt-1 text-xs text-white/40">{new Date(latest.created_at).toLocaleString()}</p>
                  </div>
                  <button onClick={() => setEditing(true)} className="rounded-xl bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black">Update assessment</button>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div><dt className="text-white/40">Age</dt><dd className="mt-0.5 font-semibold">{latest.age}</dd></div>
                  <div><dt className="text-white/40">Weight</dt><dd className="mt-0.5 font-semibold">{latest.weight_kg} kg</dd></div>
                  <div><dt className="text-white/40">Height</dt><dd className="mt-0.5 font-semibold">{latest.height_cm} cm</dd></div>
                  <div><dt className="text-white/40">Level</dt><dd className="mt-0.5 font-semibold capitalize">{latest.fitness_level}</dd></div>
                  <div><dt className="text-white/40">Days / week</dt><dd className="mt-0.5 font-semibold">{latest.days_per_week}</dd></div>
                  <div><dt className="text-white/40">Safety flag</dt><dd className="mt-0.5 font-semibold">{latest.safety_has_red_flags ? 'Yes' : 'No'}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-white/55">Equipment: {latest.equipment.join(', ')} · Style: {latest.workout_style.join(', ')}</p>
                {latest.injuries && <p className="mt-1 text-xs text-white/55">Injuries: {latest.injuries}</p>}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/[.04] p-4">
                <p className="text-sm text-white/60">No assessment recorded yet.</p>
                <button onClick={() => setEditing(true)} className="mt-3 rounded-xl bg-[#ff4d0a] px-4 py-2 text-xs font-bold text-black">Complete assessment</button>
              </div>
            )}

            {history.length > 1 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/45">History ({history.length})</h3>
                <ul className="mt-2 divide-y divide-white/8 text-xs">
                  {history.map((item) => (
                    <li key={item.id} className="flex justify-between py-2 text-white/65">
                      <span>{item.fitness_level} · {item.days_per_week}d/wk · {item.weight_kg} kg</span>
                      <span className="text-white/40">{new Date(item.created_at).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
