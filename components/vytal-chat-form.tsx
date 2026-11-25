'use client'

import { useEffect, useState, type FormEvent } from 'react'

export type FormField = {
  name: string
  label: string
  field_type: string
  required?: boolean
  options?: ({ label?: string; value?: string } | string)[] | null
  min?: number | null
  max?: number | null
  step?: number | null
  placeholder?: string | null
  default?: unknown
  help_text?: string | null
  visible_if?: { field?: string; equals?: unknown; in?: unknown[] } | null
}

export type ChatForm = {
  type: 'questionnaire_form'
  form_id: string
  context: string
  template?: string | null
  title: string
  description?: string | null
  fields: FormField[]
  submit_label?: string | null
  prefill?: Record<string, unknown> | null
}

function isFieldVisible(field: FormField, values: Record<string, unknown>): boolean {
  const cond = field.visible_if
  if (!cond || typeof cond !== 'object') return true
  const dep = cond.field
  if (!dep) return true
  const depVal = values[dep]
  if (Object.prototype.hasOwnProperty.call(cond, 'equals')) {
    return String(depVal ?? '') === String(cond.equals ?? '')
  }
  if (Array.isArray(cond.in)) {
    return cond.in.map(String).includes(String(depVal ?? ''))
  }
  return true
}

function buildInitialValues(form: ChatForm): Record<string, unknown> {
  const initial: Record<string, unknown> = {}
  const prefill = form.prefill ?? {}
  for (const field of form.fields) {
    const pre = prefill[field.name]
    const raw = pre !== undefined && pre !== null ? pre : field.default
    if (raw !== undefined && raw !== null) {
      initial[field.name] = raw
    } else if (field.field_type === 'multiselect') {
      initial[field.name] = []
    } else if (field.field_type === 'checkbox') {
      initial[field.name] = (field.options?.length ?? 0) <= 1 ? false : []
    } else {
      initial[field.name] = ''
    }
  }
  return initial
}

function optionParts(opt: { label?: string; value?: string } | string) {
  if (typeof opt === 'string') return { value: opt, label: opt }
  const value = String(opt.value ?? opt.label ?? '')
  const label = String(opt.label ?? opt.value ?? '')
  return { value, label }
}

export function ChatFormCard({
  form,
  busy,
  onSubmit,
}: {
  form: ChatForm
  busy: boolean
  onSubmit: (values: Record<string, unknown>) => void
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => buildInitialValues(form))
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    setValues(buildInitialValues(form))
    setValidationError('')
  }, [form])

  const setField = (name: string, nextVal: unknown) => {
    setValues((current) => {
      const updated = { ...current, [name]: nextVal }
      for (const field of form.fields) {
        if (!isFieldVisible(field, updated)) {
          updated[field.name] = field.field_type === 'multiselect'
            ? []
            : field.field_type === 'checkbox' && (field.options?.length ?? 0) <= 1
              ? false
              : ''
        }
      }
      return updated
    })
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setValidationError('')
    const collected: Record<string, unknown> = {}
    const errors: string[] = []

    for (const field of form.fields) {
      if (!isFieldVisible(field, values)) continue
      const label = field.label || field.name
      const type = (field.field_type || 'text').toLowerCase()
      const raw = values[field.name]

      if (type === 'multiselect') {
        const arr = Array.isArray(raw) ? raw.map(String) : []
        if (field.required && arr.length === 0) errors.push(`${label} is required.`)
        collected[field.name] = arr
      } else if (type === 'checkbox') {
        const isSingle = (field.options?.length ?? 0) <= 1
        if (isSingle) {
          const checked = raw === true
          if (field.required && !checked) errors.push(`${label} is required.`)
          collected[field.name] = checked
        } else {
          const arr = Array.isArray(raw) ? raw.map(String) : []
          if (field.required && arr.length === 0) errors.push(`${label} is required.`)
          collected[field.name] = arr
        }
      } else if (type === 'number' || type === 'integer') {
        const str = raw === null || raw === undefined ? '' : String(raw).trim()
        if (str === '') {
          if (field.required) errors.push(`${label} is required.`)
          collected[field.name] = null
        } else {
          const num = Number(str)
          if (!Number.isFinite(num)) {
            errors.push(`${label} must be a number.`)
          } else {
            if (field.min != null && num < Number(field.min)) errors.push(`${label} must be >= ${field.min}.`)
            if (field.max != null && num > Number(field.max)) errors.push(`${label} must be <= ${field.max}.`)
            if ((type === 'integer' || (field.step != null && Number.isInteger(Number(field.step)) && Number(field.step) >= 1)) && !Number.isInteger(num)) {
              errors.push(`${label} must be a whole number.`)
            }
          }
          collected[field.name] = Number.isFinite(num) ? num : str
        }
      } else if (type === 'date') {
        const str = raw === null || raw === undefined ? '' : String(raw).trim()
        if (str === '') {
          if (field.required) errors.push(`${label} is required.`)
          collected[field.name] = null
        } else {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) errors.push(`${label} must be a valid date (YYYY-MM-DD).`)
          collected[field.name] = str
        }
      } else {
        const str = raw === null || raw === undefined ? '' : String(raw).trim()
        if (str === '') {
          if (field.required) errors.push(`${label} is required.`)
          collected[field.name] = null
        } else {
          collected[field.name] = str
        }
      }
    }

    if (errors.length > 0) {
      setValidationError(errors[0])
      return
    }
    onSubmit(collected)
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-white/10 bg-black/20 p-4">
      <h2 className="font-semibold">{form.title}</h2>
      {form.description && <p className="mt-1 text-xs text-white/50">{form.description}</p>}
      <div className="mt-4 space-y-3">
        {form.fields.map((field) => {
          if (!isFieldVisible(field, values)) return null
          const type = (field.field_type || 'text').toLowerCase()
          const val = values[field.name]
          const options = field.options ?? []

          return (
            <div key={field.name} className="block text-xs text-white/60">
              <label className="block">
                <span>{field.label}{field.required ? ' *' : ''}</span>
                {type === 'select' ? (
                  <select
                    required={field.required}
                    value={String(val ?? '')}
                    onChange={(e) => setField(field.name, e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#222] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="">Select…</option>
                    {options.map((opt) => {
                      const { value, label } = optionParts(opt)
                      return <option key={value} value={value}>{label}</option>
                    })}
                  </select>
                ) : type === 'radio' ? (
                  <div className="mt-1.5 flex flex-wrap gap-3">
                    {options.map((opt) => {
                      const { value, label } = optionParts(opt)
                      return (
                        <label key={value} className="inline-flex items-center gap-1.5 text-sm text-white/80">
                          <input
                            type="radio"
                            name={field.name}
                            value={value}
                            checked={String(val ?? '') === value}
                            onChange={() => setField(field.name, value)}
                            className="accent-[#ff4d0a]"
                          />
                          {label}
                        </label>
                      )
                    })}
                  </div>
                ) : type === 'multiselect' ? (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {options.map((opt) => {
                      const { value, label } = optionParts(opt)
                      const selected = Array.isArray(val) && val.map(String).includes(value)
                      return (
                        <label key={value} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-xs text-white/80">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={(e) => {
                              const current = Array.isArray(val) ? val.map(String) : []
                              const next = e.target.checked
                                ? [...current, value]
                                : current.filter((item) => item !== value)
                              setField(field.name, next)
                            }}
                            className="accent-[#ff4d0a]"
                          />
                          {label}
                        </label>
                      )
                    })}
                  </div>
                ) : type === 'checkbox' ? (
                  (options.length <= 1 ? (
                    <span className="ml-2 inline-flex items-center">
                      <input
                        type="checkbox"
                        checked={val === true}
                        onChange={(e) => setField(field.name, e.target.checked)}
                        className="accent-[#ff4d0a]"
                      />
                    </span>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {options.map((opt) => {
                        const { value, label } = optionParts(opt)
                        const selected = Array.isArray(val) && val.map(String).includes(value)
                        return (
                          <label key={value} className="inline-flex items-center gap-1.5 text-xs text-white/80">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(e) => {
                                const current = Array.isArray(val) ? val.map(String) : []
                                const next = e.target.checked
                                  ? [...current, value]
                                  : current.filter((item) => item !== value)
                                setField(field.name, next)
                              }}
                              className="accent-[#ff4d0a]"
                            />
                            {label}
                          </label>
                        )
                      })}
                    </div>
                  ))
                ) : type === 'textarea' ? (
                  <textarea
                    required={field.required}
                    placeholder={field.placeholder ?? undefined}
                    value={String(val ?? '')}
                    onChange={(e) => setField(field.name, e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white"
                  />
                ) : (
                  <input
                    required={field.required}
                    type={type === 'number' || type === 'integer' ? 'number' : type === 'date' ? 'date' : type === 'email' ? 'email' : 'text'}
                    min={field.min ?? undefined}
                    max={field.max ?? undefined}
                    step={field.step ?? (type === 'number' ? 'any' : undefined)}
                    placeholder={field.placeholder ?? undefined}
                    value={String(val ?? '')}
                    onChange={(e) => setField(field.name, e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white"
                  />
                )}
              </label>
              {field.help_text && <p className="mt-1 text-[11px] text-white/40">{field.help_text}</p>}
            </div>
          )
        })}
      </div>
      {validationError && <p role="alert" className="mt-3 text-xs text-red-300">{validationError}</p>}
      <button disabled={busy} className="mt-4 rounded-lg bg-[#ff4d0a] px-3.5 py-2 text-xs font-bold text-black disabled:opacity-50">
        {busy ? 'Submitting…' : form.submit_label || 'Submit'}
      </button>
    </form>
  )
}
