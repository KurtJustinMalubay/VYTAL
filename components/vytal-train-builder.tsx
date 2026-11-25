'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Edit3, History, Plus, Search, Trash2, X } from 'lucide-react'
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

const EXERCISE_TYPE_LABELS: Record<Exercise['exercise_type'], string> = {
  reps: 'Reps',
  timed: 'Timed',
  rep_failure: 'Reps to failure',
  timed_failure: 'Timed to failure',
}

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
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(() => routines[0]?.id ?? null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [addingToId, setAddingToId] = useState<string | null>(null)
  const [exerciseSearch, setExerciseSearch] = useState('')
  const [selectedExId, setSelectedExId] = useState('')
  const [sets, setSets] = useState('3')
  const [targetReps, setTargetReps] = useState('10')
  const [targetDuration, setTargetDuration] = useState('30')
  const [restSeconds, setRestSeconds] = useState('60')
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const filteredRoutines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return routines
    return routines.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.exercises.some((item) => item.exercise.name.toLowerCase().includes(q)),
    )
  }, [routines, searchQuery])

  const createRoutine = async (event: FormEvent) => {
    event.preventDefault()
    if (!newName.trim() || busyKey) return
    setBusyKey('create')
    onError('')
    try {
      const created = await apiRequest<Routine>('/routines', token, { method: 'POST', body: { name: newName.trim() } })
      setNewName('')
      if (created?.id) {
        setExpandedId(created.id)
        openAddExercise(created)
      }
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create routine.')
    } finally {
      setBusyKey(null)
    }
  }

  const renameRoutine = async (event: FormEvent, id: string) => {
    event.preventDefault()
    if (!renameText.trim() || busyKey) return
    setBusyKey(`rename-${id}`)
    onError('')
    try {
      await apiRequest(`/routines/${id}`, token, { method: 'PATCH', body: { name: renameText.trim() } })
      setRenamingId(null)
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not rename routine.')
    } finally {
      setBusyKey(null)
    }
  }

  const deleteRoutine = async (id: string) => {
    if (busyKey) return
    setBusyKey(`delete-${id}`)
    onError('')
    try {
      await apiRequest(`/routines/${id}`, token, { method: 'DELETE' })
      setConfirmDeleteId(null)
      if (expandedId === id) setExpandedId(null)
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete routine.')
    } finally {
      setBusyKey(null)
    }
  }

  const getAvailableExercises = (routine: Routine) => {
    const existingIds = new Set(routine.exercises.map((item) => item.exercise_id))
    return exercises.filter((ex) => !existingIds.has(ex.id))
  }

  const openAddExercise = (routine: Routine) => {
    const available = getAvailableExercises(routine)
    setExpandedId(routine.id)
    setAddingToId(routine.id)
    setExerciseSearch('')
    setSelectedExId(available[0]?.id ?? '')
  }

  const addExercise = async (event: FormEvent, routineId: string) => {
    event.preventDefault()
    if (busyKey) return
    const ex = exercises.find((item) => item.id === selectedExId)
    if (!ex) return
    const isTimed = ex.exercise_type === 'timed' || ex.exercise_type === 'timed_failure'
    setBusyKey(`add-${routineId}`)
    onError('')
    try {
      await apiRequest(`/routines/${routineId}/exercises`, token, {
        method: 'POST',
        body: {
          exercise_id: ex.id,
          sets: Math.max(1, Math.min(20, Math.round(Number(sets) || 3))),
          target_reps: isTimed ? null : Math.max(1, Math.round(Number(targetReps) || 10)),
          target_duration_seconds: isTimed ? Math.max(1, Math.round(Number(targetDuration) || 30)) : null,
          rest_time_seconds: Math.max(0, Math.min(600, Math.round(Number(restSeconds) || 60))),
        },
      })
      setAddingToId(null)
      setExerciseSearch('')
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not add exercise to routine.')
    } finally {
      setBusyKey(null)
    }
  }

  const bumpSets = async (routineId: string, item: RoutineExercise, delta: number) => {
    const nextSets = Math.max(1, Math.min(20, item.sets + delta))
    if (nextSets === item.sets || busyKey) return
    setBusyKey(`sets-${routineId}-${item.exercise_id}`)
    onError('')
    try {
      await apiRequest(`/routines/${routineId}/exercises/${item.exercise_id}`, token, {
        method: 'PATCH',
        body: { sets: nextSets },
      })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update exercise sets.')
    } finally {
      setBusyKey(null)
    }
  }

  const removeExercise = async (routineId: string, exerciseId: string) => {
    if (busyKey) return
    setBusyKey(`remove-${routineId}-${exerciseId}`)
    onError('')
    try {
      await apiRequest(`/routines/${routineId}/exercises/${exerciseId}`, token, { method: 'DELETE' })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove exercise.')
    } finally {
      setBusyKey(null)
    }
  }

  const moveExercise = async (routine: Routine, index: number, direction: -1 | 1) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= routine.exercises.length || busyKey) return
    const ordered = [...routine.exercises]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(targetIndex, 0, moved)
    setBusyKey(`move-${routine.id}`)
    onError('')
    try {
      await apiRequest(`/routines/${routine.id}/exercises/reorder`, token, {
        method: 'POST',
        body: { ordered_exercise_ids: ordered.map((item) => item.exercise_id) },
      })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not reorder exercises.')
    } finally {
      setBusyKey(null)
    }
  }

  const selectedEx = exercises.find((item) => item.id === selectedExId)
  const selectedIsTimed = selectedEx?.exercise_type === 'timed' || selectedEx?.exercise_type === 'timed_failure'

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#191919] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Routines</h2>
          <p className="text-xs text-white/45">Reusable workout templates you can attach to any plan day</p>
        </div>
        <form onSubmit={createRoutine} className="flex w-full gap-2 sm:w-auto">
          <input
            required
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New routine name (e.g. Push Day)"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-[#ff4d0a] sm:w-60"
          />
          <button
            disabled={busyKey === 'create' || !newName.trim()}
            className="shrink-0 rounded-lg bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black disabled:opacity-50"
          >
            <Plus className="mr-1 inline" size={14} />
            {busyKey === 'create' ? 'Creating…' : 'Create'}
          </button>
        </form>
      </div>

      {routines.length > 3 && (
        <div className="relative mt-4">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search routines or exercises…"
            className="w-full rounded-lg border border-white/10 bg-black/20 py-2 pl-9 pr-8 text-xs text-white outline-none focus:border-[#ff4d0a]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear routine search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {routines.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-black/15 p-6 text-center">
          <p className="text-sm font-medium text-white/75">No routines yet</p>
          <p className="mt-1 text-xs text-white/45">Create a routine above or ask VYTAL Coach to build a plan for you.</p>
        </div>
      ) : filteredRoutines.length === 0 ? (
        <p className="mt-4 text-sm text-white/45">No routines match &ldquo;{searchQuery}&rdquo;.</p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {filteredRoutines.map((routine) => {
            const isExpanded = expandedId === routine.id
            const totalSets = routine.exercises.reduce((sum, item) => sum + item.sets, 0)
            const muscleTags = Array.from(
              new Set(routine.exercises.flatMap((item) => item.exercise.muscle_groups ?? [])),
            ).slice(0, 3)
            const availableExercises = getAvailableExercises(routine)
            const exQuery = exerciseSearch.trim().toLowerCase()
            const filteredAvailable = exQuery
              ? availableExercises.filter(
                  (ex) =>
                    ex.name.toLowerCase().includes(exQuery) ||
                    ex.muscle_groups.some((m) => m.toLowerCase().includes(exQuery)),
                )
              : availableExercises

            return (
              <article
                key={routine.id}
                className={`rounded-xl border transition ${
                  isExpanded ? 'border-white/15 bg-white/[.045]' : 'border-white/5 bg-white/[.025] hover:border-white/12'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  {renamingId === routine.id ? (
                    <form onSubmit={(e) => void renameRoutine(e, routine.id)} className="flex flex-1 items-center gap-2">
                      <input
                        autoFocus
                        required
                        maxLength={100}
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Escape') setRenamingId(null) }}
                        className="flex-1 rounded-lg border border-[#ff4d0a]/50 bg-black/30 px-2.5 py-1.5 text-sm text-white outline-none"
                      />
                      <button
                        disabled={busyKey === `rename-${routine.id}`}
                        className="rounded-lg bg-[#ff4d0a] px-3 py-1.5 text-xs font-bold text-black disabled:opacity-50"
                      >
                        {busyKey === `rename-${routine.id}` ? 'Saving…' : 'Save'}
                      </button>
                      <button type="button" onClick={() => setRenamingId(null)} className="px-2 py-1 text-xs text-white/55 hover:text-white">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : routine.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[.06] text-white/60">
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-white/95">{routine.name}</h3>
                          <span className="text-xs text-white/45">
                            {routine.exercises.length} {routine.exercises.length === 1 ? 'exercise' : 'exercises'}
                            {totalSets > 0 ? ` · ${totalSets} sets` : ''}
                          </span>
                        </div>
                        {muscleTags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {muscleTags.map((m) => (
                              <span key={m} className="rounded bg-white/[.06] px-1.5 py-0.5 text-[10px] capitalize text-white/55">
                                {m.replace('_', ' ')}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  )}

                  {renamingId !== routine.id && (
                    <div className="flex items-center gap-1.5">
                      {confirmDeleteId === routine.id ? (
                        <>
                          <span className="text-xs text-red-300">Delete?</span>
                          <button
                            type="button"
                            disabled={busyKey === `delete-${routine.id}`}
                            onClick={() => void deleteRoutine(routine.id)}
                            className="rounded-lg bg-red-500/85 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {busyKey === `delete-${routine.id}` ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg px-2 py-1 text-xs text-white/55 hover:text-white"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => (addingToId === routine.id ? setAddingToId(null) : openAddExercise(routine))}
                            className="rounded-lg border border-white/10 px-2.5 py-1 text-xs font-medium text-[#ff7040] hover:border-[#ff4d0a]/40"
                          >
                            + Exercise
                          </button>
                          <button
                            type="button"
                            onClick={() => { setRenamingId(routine.id); setRenameText(routine.name); setConfirmDeleteId(null) }}
                            aria-label={`Rename ${routine.name}`}
                            title="Rename routine"
                            className="rounded-lg p-1.5 text-white/45 hover:bg-white/[.06] hover:text-white"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(routine.id)}
                            aria-label={`Delete ${routine.name}`}
                            title="Delete routine"
                            className="rounded-lg p-1.5 text-white/45 hover:bg-red-500/10 hover:text-red-300"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className="border-t border-white/8 px-4 pb-4 pt-3">
                    {addingToId === routine.id && (
                      <form onSubmit={(e) => void addExercise(e, routine.id)} className="mb-3 rounded-xl border border-[#ff4d0a]/30 bg-black/25 p-3.5">
                        {availableExercises.length === 0 ? (
                          <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                            <span>All exercises in your library are already in this routine.</span>
                            <button type="button" onClick={() => setAddingToId(null)} className="text-white/50 hover:text-white">Close</button>
                          </div>
                        ) : (
                          <div className="grid gap-2.5 sm:grid-cols-3">
                            <div className="space-y-2 sm:col-span-3">
                              <input
                                value={exerciseSearch}
                                onChange={(e) => {
                                  const next = e.target.value
                                  setExerciseSearch(next)
                                  const q = next.trim().toLowerCase()
                                  const firstMatch = availableExercises.find(
                                    (ex) => !q || ex.name.toLowerCase().includes(q) || ex.muscle_groups.some((m) => m.toLowerCase().includes(q)),
                                  )
                                  if (firstMatch) setSelectedExId(firstMatch.id)
                                }}
                                placeholder="Filter exercises by name or muscle…"
                                className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#ff4d0a]"
                              />
                              <select
                                value={selectedExId}
                                onChange={(e) => setSelectedExId(e.target.value)}
                                className="w-full rounded-lg border border-white/10 bg-[#222] px-2.5 py-2 text-xs text-white outline-none focus:border-[#ff4d0a]"
                              >
                                {filteredAvailable.length === 0 ? (
                                  <option value="">No matching exercises</option>
                                ) : (
                                  filteredAvailable.map((ex) => (
                                    <option key={ex.id} value={ex.id}>
                                      {ex.name} · {EXERCISE_TYPE_LABELS[ex.exercise_type]}
                                    </option>
                                  ))
                                )}
                              </select>
                            </div>
                            <label className="text-[11px] text-white/55">
                              Sets
                              <input type="number" min={1} max={20} value={sets} onChange={(e) => setSets(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white" />
                            </label>
                            {selectedIsTimed ? (
                              <label className="text-[11px] text-white/55">
                                Duration (sec)
                                <input type="number" min={1} value={targetDuration} onChange={(e) => setTargetDuration(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white" />
                              </label>
                            ) : (
                              <label className="text-[11px] text-white/55">
                                Target reps
                                <input type="number" min={1} value={targetReps} onChange={(e) => setTargetReps(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white" />
                              </label>
                            )}
                            <label className="text-[11px] text-white/55">
                              Rest (sec)
                              <input type="number" min={0} max={600} value={restSeconds} onChange={(e) => setRestSeconds(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-xs text-white" />
                            </label>
                            <div className="flex items-center gap-2 sm:col-span-3">
                              <button
                                disabled={!selectedEx || busyKey === `add-${routine.id}`}
                                className="rounded-lg bg-[#ff4d0a] px-3.5 py-1.5 text-xs font-bold text-black disabled:opacity-50"
                              >
                                {busyKey === `add-${routine.id}` ? 'Adding…' : 'Add to routine'}
                              </button>
                              <button type="button" onClick={() => setAddingToId(null)} className="px-2 py-1 text-xs text-white/55 hover:text-white">
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    )}

                    {routine.exercises.length === 0 ? (
                      <div className="flex items-center justify-between rounded-lg border border-dashed border-white/10 bg-black/15 px-3 py-3 text-xs text-white/50">
                        <span>No exercises in this routine yet.</span>
                        {addingToId !== routine.id && (
                          <button type="button" onClick={() => openAddExercise(routine)} className="font-semibold text-[#ff7040] hover:underline">
                            + Add first exercise
                          </button>
                        )}
                      </div>
                    ) : (
                      <ul className="space-y-1.5">
                        {routine.exercises.map((item, idx) => (
                          <li key={item.exercise_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/25 px-3 py-2 text-xs">
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              <span className="w-4 shrink-0 text-[11px] font-medium text-white/35">{idx + 1}.</span>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-white/90">{item.exercise.name}</p>
                                <p className="text-[11px] text-white/45">
                                  {item.sets} {item.sets === 1 ? 'set' : 'sets'}
                                  {item.target_reps ? ` × ${item.target_reps} reps` : item.target_duration_seconds ? ` × ${item.target_duration_seconds}s` : ''}
                                  {item.rest_time_seconds > 0 ? ` · ${item.rest_time_seconds}s rest` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <div className="inline-flex items-center rounded-md border border-white/10 bg-white/[.03]">
                                <button
                                  type="button"
                                  disabled={item.sets <= 1 || Boolean(busyKey)}
                                  onClick={() => void bumpSets(routine.id, item, -1)}
                                  aria-label="Decrease sets"
                                  title="Decrease sets"
                                  className="px-2 py-1 text-white/60 hover:text-white disabled:opacity-30"
                                >
                                  −
                                </button>
                                <span className="min-w-[1.25rem] text-center text-[11px] font-semibold text-white/80">{item.sets}</span>
                                <button
                                  type="button"
                                  disabled={item.sets >= 20 || Boolean(busyKey)}
                                  onClick={() => void bumpSets(routine.id, item, 1)}
                                  aria-label="Increase sets"
                                  title="Increase sets"
                                  className="px-2 py-1 text-white/60 hover:text-white disabled:opacity-30"
                                >
                                  +
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => void moveExercise(routine, idx, -1)}
                                disabled={idx === 0 || Boolean(busyKey)}
                                aria-label="Move up"
                                title="Move up"
                                className="rounded p-1 text-white/45 hover:bg-white/10 hover:text-white disabled:opacity-25"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void moveExercise(routine, idx, 1)}
                                disabled={idx === routine.exercises.length - 1 || Boolean(busyKey)}
                                aria-label="Move down"
                                title="Move down"
                                className="rounded p-1 text-white/45 hover:bg-white/10 hover:text-white disabled:opacity-25"
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => void removeExercise(routine.id, item.exercise_id)}
                                aria-label={`Remove ${item.exercise.name}`}
                                title="Remove exercise"
                                className="rounded p-1 text-white/45 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-30"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            )
          })}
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
