'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Edit3, History, Plus, Trash2 } from 'lucide-react'
import {
  apiRequest,
  cachedApiRequest,
  getCachedApi,
  type Equipment,
  type Exercise,
  type PaginatedResponse,
  type Routine,
  type RoutineExercise,
  type WorkoutSessionRecord,
} from '@/lib/vytal-api'

const MUSCLE_GROUPS = [
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms',
  'core', 'glutes', 'quads', 'hamstrings', 'calves', 'full_body', 'cardio', 'neck',
]

const EQUIPMENT_LIST: Equipment[] = [
  'none', 'dumbbells', 'barbell', 'resistance_bands', 'gym_access',
  'pull_bar', 'dip_bar', 'paralletes', 'gymnastic_rings', 'punching_bag', 'bike',
]

const EXERCISE_TYPES: Exercise['exercise_type'][] = ['reps', 'timed', 'rep_failure', 'timed_failure']

export function RoutinesPanel({
  token,
  routines,
  exercises,
  onChanged,
  onError,
}: {
  token: string
  routines: Routine[]
  exercises: Exercise[]
  onChanged: () => void
  onError: (message: string) => void
}) {
  const [newName, setNewName] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [addingToId, setAddingToId] = useState<string | null>(null)
  const [selectedExId, setSelectedExId] = useState('')
  const [sets, setSets] = useState('3')
  const [targetReps, setTargetReps] = useState('10')
  const [targetDuration, setTargetDuration] = useState('30')
  const [restSeconds, setRestSeconds] = useState('60')

  const createRoutine = async (event: FormEvent) => {
    event.preventDefault()
    if (!newName.trim()) return
    try {
      await apiRequest('/routines', token, { method: 'POST', body: { name: newName.trim() } })
      setNewName('')
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create routine.')
    }
  }

  const renameRoutine = async (id: string) => {
    if (!renameText.trim()) return
    try {
      await apiRequest(`/routines/${id}`, token, { method: 'PATCH', body: { name: renameText.trim() } })
      setRenamingId(null)
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not rename routine.')
    }
  }

  const deleteRoutine = async (id: string) => {
    try {
      await apiRequest(`/routines/${id}`, token, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete routine.')
    }
  }

  const addExercise = async (event: FormEvent, routineId: string) => {
    event.preventDefault()
    const ex = exercises.find((item) => item.id === selectedExId)
    if (!ex) return
    const isTimed = ex.exercise_type === 'timed' || ex.exercise_type === 'timed_failure'
    try {
      await apiRequest(`/routines/${routineId}/exercises`, token, {
        method: 'POST',
        body: {
          exercise_id: ex.id,
          sets: Math.max(1, Math.min(20, Math.round(Number(sets)))),
          target_reps: isTimed ? null : Math.max(1, Math.round(Number(targetReps) || 10)),
          target_duration_seconds: isTimed ? Math.max(1, Math.round(Number(targetDuration) || 30)) : null,
          rest_time_seconds: Math.max(0, Math.min(600, Math.round(Number(restSeconds) || 60))),
        },
      })
      setAddingToId(null)
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not add exercise to routine.')
    }
  }

  const bumpSets = async (routineId: string, item: RoutineExercise, delta: number) => {
    const nextSets = Math.max(1, Math.min(20, item.sets + delta))
    if (nextSets === item.sets) return
    try {
      await apiRequest(`/routines/${routineId}/exercises/${item.exercise_id}`, token, {
        method: 'PATCH',
        body: { sets: nextSets },
      })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update exercise sets.')
    }
  }

  const removeExercise = async (routineId: string, exerciseId: string) => {
    try {
      await apiRequest(`/routines/${routineId}/exercises/${exerciseId}`, token, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove exercise.')
    }
  }

  const moveExercise = async (routine: Routine, index: number, direction: -1 | 1) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= routine.exercises.length) return
    const ordered = [...routine.exercises]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(targetIndex, 0, moved)
    try {
      await apiRequest(`/routines/${routine.id}/exercises/reorder`, token, {
        method: 'POST',
        body: { ordered_exercise_ids: ordered.map((item) => item.exercise_id) },
      })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not reorder exercises.')
    }
  }

  const selectedEx = exercises.find((item) => item.id === selectedExId)
  const selectedIsTimed = selectedEx?.exercise_type === 'timed' || selectedEx?.exercise_type === 'timed_failure'

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Routines</h2>
          <p className="text-xs text-white/45">Build reusable workout routines and attach them to draft plans</p>
        </div>
        <form onSubmit={createRoutine} className="flex gap-2">
          <input required maxLength={100} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New routine name" className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-[#ff4d0a]" />
          <button className="rounded-lg bg-[#ff4d0a] px-3 py-2 text-xs font-bold text-black"><Plus className="mr-1 inline" size={14} />Create</button>
        </form>
      </div>

      {routines.length === 0 ? (
        <p className="mt-4 text-sm text-white/45">No routines yet. Create one above or ask VYTAL Coach to draft a plan.</p>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {routines.map((routine) => (
            <article key={routine.id} className="rounded-xl bg-white/[.035] p-4">
              <div className="flex items-center justify-between gap-2">
                {renamingId === routine.id ? (
                  <div className="flex flex-1 gap-2">
                    <input value={renameText} onChange={(e) => setRenameText(e.target.value)} className="flex-1 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1 text-sm text-white" />
                    <button onClick={() => void renameRoutine(routine.id)} className="rounded-lg bg-[#ff4d0a] px-2.5 py-1 text-xs font-bold text-black">Save</button>
                    <button onClick={() => setRenamingId(null)} className="text-xs text-white/50">Cancel</button>
                  </div>
                ) : (
                  <h3 className="text-sm font-semibold">{routine.name} <span className="text-xs font-normal text-white/40">({routine.exercises.length})</span></h3>
                )}
                <div className="flex items-center gap-1">
                  <button onClick={() => { setAddingToId(addingToId === routine.id ? null : routine.id); setSelectedExId(exercises[0]?.id ?? '') }} className="rounded-lg border border-white/10 px-2 py-1 text-xs text-[#ff7040]">+ Exercise</button>
                  <button onClick={() => { setRenamingId(routine.id); setRenameText(routine.name) }} aria-label={`Rename ${routine.name}`} className="rounded-lg p-1.5 text-white/45 hover:text-white"><Edit3 size={14} /></button>
                  <button onClick={() => void deleteRoutine(routine.id)} aria-label={`Delete ${routine.name}`} className="rounded-lg p-1.5 text-white/45 hover:text-red-300"><Trash2 size={14} /></button>
                </div>
              </div>

              {addingToId === routine.id && (
                <form onSubmit={(e) => void addExercise(e, routine.id)} className="mt-3 grid gap-2 rounded-lg border border-[#ff4d0a]/30 bg-black/25 p-3 sm:grid-cols-2">
                  <select value={selectedExId} onChange={(e) => setSelectedExId(e.target.value)} className="rounded-lg border border-white/10 bg-[#222] px-2.5 py-1.5 text-xs text-white sm:col-span-2">
                    {exercises.map((ex) => <option key={ex.id} value={ex.id}>{ex.name} ({ex.exercise_type})</option>)}
                  </select>
                  <label className="text-[11px] text-white/55">Sets<input type="number" min={1} max={20} value={sets} onChange={(e) => setSets(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 text-xs text-white" /></label>
                  {selectedIsTimed
                    ? <label className="text-[11px] text-white/55">Duration (sec)<input type="number" min={1} value={targetDuration} onChange={(e) => setTargetDuration(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 text-xs text-white" /></label>
                    : <label className="text-[11px] text-white/55">Target reps<input type="number" min={1} value={targetReps} onChange={(e) => setTargetReps(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 text-xs text-white" /></label>}
                  <label className="text-[11px] text-white/55">Rest (sec)<input type="number" min={0} max={600} value={restSeconds} onChange={(e) => setRestSeconds(e.target.value)} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1 text-xs text-white" /></label>
                  <div className="flex items-end gap-2">
                    <button className="rounded-lg bg-[#ff4d0a] px-3 py-1.5 text-xs font-bold text-black">Add</button>
                    <button type="button" onClick={() => setAddingToId(null)} className="text-xs text-white/50">Cancel</button>
                  </div>
                </form>
              )}

              {routine.exercises.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {routine.exercises.map((item, idx) => (
                    <li key={item.exercise_id} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                      <span className="truncate text-white/80">
                        {item.exercise.name} <span className="text-white/40">· {item.sets} sets{item.target_reps ? ` × ${item.target_reps}` : item.target_duration_seconds ? ` × ${item.target_duration_seconds}s` : ''}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button onClick={() => void bumpSets(routine.id, item, -1)} aria-label="Decrease sets" className="rounded px-1.5 text-white/50 hover:bg-white/10">-</button>
                        <button onClick={() => void bumpSets(routine.id, item, 1)} aria-label="Increase sets" className="rounded px-1.5 text-white/50 hover:bg-white/10">+</button>
                        <button onClick={() => void moveExercise(routine, idx, -1)} disabled={idx === 0} aria-label="Move up" className="p-0.5 text-white/45 hover:text-white disabled:opacity-25"><ArrowUp size={12} /></button>
                        <button onClick={() => void moveExercise(routine, idx, 1)} disabled={idx === routine.exercises.length - 1} aria-label="Move down" className="p-0.5 text-white/45 hover:text-white disabled:opacity-25"><ArrowDown size={12} /></button>
                        <button onClick={() => void removeExercise(routine.id, item.exercise_id)} aria-label={`Remove ${item.exercise.name}`} className="p-0.5 text-white/45 hover:text-red-300"><Trash2 size={12} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export function ExerciseLibraryPanel({
  token,
  exercises,
  onChanged,
  onError,
}: {
  token: string
  exercises: Exercise[]
  onChanged: () => void
  onError: (message: string) => void
}) {
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [muscleFilter, setMuscleFilter] = useState('')
  const [equipFilter, setEquipFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [muscleGroup, setMuscleGroup] = useState('chest')
  const [equipment, setEquipment] = useState<Equipment>('dumbbells')
  const [exerciseType, setExerciseType] = useState<Exercise['exercise_type']>('reps')
  const [notes, setNotes] = useState('')

  const filtered = exercises.filter((ex) => {
    const q = search.trim().toLowerCase()
    if (q && !ex.name.toLowerCase().includes(q) && !ex.muscle_groups.some((m) => m.toLowerCase().includes(q))) return false
    if (muscleFilter && !ex.muscle_groups.includes(muscleFilter)) return false
    if (equipFilter && !ex.equipment_required.includes(equipFilter as Equipment)) return false
    if (typeFilter && ex.exercise_type !== typeFilter) return false
    return true
  })

  const startEdit = (ex: Exercise) => {
    setEditingId(ex.id)
    setName(ex.name)
    setMuscleGroup(ex.muscle_groups[0] ?? 'chest')
    setEquipment(ex.equipment_required[0] ?? 'none')
    setExerciseType(ex.exercise_type)
    setNotes(ex.notes ?? '')
    setFormOpen(true)
  }

  const saveExercise = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    try {
      const body = {
        name: name.trim(),
        muscle_groups: [muscleGroup],
        equipment_required: [equipment],
        exercise_type: exerciseType,
        notes: notes.trim() || null,
      }
      if (editingId) {
        await apiRequest(`/exercises/${editingId}`, token, { method: 'PATCH', body })
      } else {
        await apiRequest('/exercises', token, { method: 'POST', body })
      }
      setFormOpen(false)
      setEditingId(null)
      setName('')
      setNotes('')
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save custom exercise.')
    }
  }

  const deleteExercise = async (id: string) => {
    try {
      await apiRequest(`/exercises/${id}`, token, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete exercise.')
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Exercise library ({filtered.length})</h2>
        <button onClick={() => { setEditingId(null); setName(''); setNotes(''); setFormOpen(!formOpen) }} className="rounded-lg border border-[#ff7040]/40 px-3 py-2 text-xs font-semibold text-[#ff7040]">
          <Plus className="mr-1 inline" size={14} />Custom exercise
        </button>
      </div>

      {formOpen && (
        <form onSubmit={saveExercise} className="mt-4 grid gap-3 rounded-xl border border-[#ff4d0a]/30 bg-black/25 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-white/60 sm:col-span-2">Name<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
          <label className="text-xs text-white/60">Muscle group
            <select value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
              {MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/60">Equipment
            <select value={equipment} onChange={(e) => setEquipment(e.target.value as Equipment)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
              {EQUIPMENT_LIST.map((eq) => <option key={eq} value={eq}>{eq.replace('_', ' ')}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/60">Type
            <select value={exerciseType} onChange={(e) => setExerciseType(e.target.value as Exercise['exercise_type'])} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
              {EXERCISE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/60 sm:col-span-2 lg:col-span-3">Notes (optional)<input value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" /></label>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
            <button className="rounded-lg bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black">{editingId ? 'Update exercise' : 'Save exercise'}</button>
            <button type="button" onClick={() => setFormOpen(false)} className="text-xs text-white/50">Cancel</button>
          </div>
        </form>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search exercises" placeholder="Search exercises or muscle group" className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm outline-none focus:border-[#ff4d0a]" />
        <button type="button" onClick={() => setFiltersOpen((v) => !v)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:text-white">
          {filtersOpen ? 'Hide filters' : 'Filters'}
        </button>
      </div>
      {filtersOpen && (
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <select aria-label="Filter by muscle group" value={muscleFilter} onChange={(e) => setMuscleFilter(e.target.value)} className="rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
            <option value="">All muscle groups</option>
            {MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
          </select>
          <select aria-label="Filter by equipment" value={equipFilter} onChange={(e) => setEquipFilter(e.target.value)} className="rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
            <option value="">All equipment</option>
            {EQUIPMENT_LIST.map((eq) => <option key={eq} value={eq}>{eq.replace('_', ' ')}</option>)}
          </select>
          <select aria-label="Filter by exercise type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-white/10 bg-[#222] px-3 py-2 text-sm text-white">
            <option value="">All types</option>
            {EXERCISE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {filtered.slice(0, 24).map((ex) => (
          <article key={ex.id} className="flex items-start justify-between gap-2 rounded-xl bg-white/[.035] p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{ex.name} {!ex.is_verified && <span className="ml-1 rounded bg-[#ff4d0a]/15 px-1.5 py-0.5 text-[10px] text-[#ff7040]">Personal</span>}</p>
              <p className="mt-1 text-xs text-white/40">{ex.muscle_groups.join(', ')} · {ex.equipment_required.join(', ')} · {ex.exercise_type}</p>
            </div>
            {!ex.is_verified && (
              <div className="flex shrink-0 gap-1">
                <button onClick={() => startEdit(ex)} aria-label={`Edit ${ex.name}`} className="rounded p-1.5 text-white/45 hover:text-white"><Edit3 size={14} /></button>
                <button onClick={() => void deleteExercise(ex.id)} aria-label={`Delete ${ex.name}`} className="rounded p-1.5 text-white/45 hover:text-red-300"><Trash2 size={14} /></button>
              </div>
            )}
          </article>
        ))}
      </div>
      {exercises.length === 0 && <p className="mt-3 text-sm text-white/45">No exercises are available yet.</p>}
    </section>
  )
}

export function SessionHistoryPanel({ token }: { token: string }) {
  const [sessions, setSessions] = useState<WorkoutSessionRecord[]>(
    () => getCachedApi<PaginatedResponse<WorkoutSessionRecord>>('/sessions?page=1&page_size=20', token)?.data.data ?? [],
  )
  const [selected, setSelected] = useState<WorkoutSessionRecord | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    cachedApiRequest<PaginatedResponse<WorkoutSessionRecord>>('/sessions?page=1&page_size=20', token)
      .then((res) => { if (active) setSessions(res.data) })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Could not load session history.') })
    return () => { active = false }
  }, [token])

  const inspectSession = async (id: string) => {
    if (selected?.id === id) { setSelected(null); return }
    try {
      const detail = await apiRequest<WorkoutSessionRecord>(`/sessions/${id}`, token)
      setSelected(detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load session details.')
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5">
      <div className="flex items-center gap-2"><History size={18} className="text-[#ff7040]" /><h2 className="text-lg font-semibold">Recent sessions</h2></div>
      {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
      {sessions.length === 0 ? (
        <p className="mt-3 text-sm text-white/45">No workout sessions recorded yet.</p>
      ) : (
        <div className="mt-3 divide-y divide-white/8">
          {sessions.map((s) => (
            <div key={s.id} className="py-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium capitalize">{s.status}</span>
                  <span className="ml-2 text-xs text-white/45">{new Date(s.started_at).toLocaleString()}</span>
                </div>
                <button onClick={() => void inspectSession(s.id)} className="text-xs font-semibold text-[#ff7040]">
                  {selected?.id === s.id ? 'Hide sets' : `${s.sets.length} sets · Inspect`}
                </button>
              </div>
              {selected?.id === s.id && (
                <ul className="mt-2 space-y-1 rounded-lg bg-black/25 p-3 text-xs text-white/65">
                  {selected.sets.length === 0 ? <li>No sets logged in this session.</li> : selected.sets.map((set) => (
                    <li key={set.id}>
                      Set {set.set_number}: {set.actual_reps !== null ? `${set.actual_reps} reps` : `${set.actual_duration_seconds ?? 0}s`}{set.actual_weight !== null ? ` @ ${set.actual_weight} kg` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
