import type { Question } from './onboarding-questions'

export type Answers = Record<string, unknown>

export function calculateProgress(completedIndex: number, total: number) {
  if (total <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((completedIndex / total) * 100)))
}

export function applyMultiSelectExclusivity(current: string[], value: string, exclusive: string = 'None') {
  if (value === exclusive) return [exclusive]
  const withoutExclusive = current.filter((item) => item !== exclusive)
  return withoutExclusive.includes(value)
    ? withoutExclusive.filter((item) => item !== value)
    : [...withoutExclusive, value]
}

export function validateAnswer(question: Question, answer: unknown): string | null {
  if (question.optional) return null
  if (question.type === 'consent') return answer === true ? null : 'Consent is required to continue.'

  if (question.type === 'text') {
    if (typeof answer !== 'string' || !answer.trim()) return 'Please add an answer to continue.'
  }

  if (question.type === 'single-select') {
    if (typeof answer !== 'string' || !answer) return 'Please select one option.'
  }

  if (question.type === 'multi-select') {
    if (!Array.isArray(answer) || answer.length === 0) return 'Please select at least one option.'
  }

  if (question.type === 'number') {
    const value = Number(answer)
    if (!answer || !Number.isFinite(value)) return 'Please enter a value.'
  }

  if (question.type === 'composite') {
    const value = answer as Record<string, unknown> | undefined
    if (!value) return 'Please complete this question.'
    for (const field of question.fields ?? []) {
      if (field.id === 'sex' && typeof value.sex !== 'string') return 'Please select your biological sex.'
      if (field.type === 'number' && (question.id === 'demographics' || question.id === 'measurements')) {
        if (field.id === 'age') {
          const age = Number(value.age)
          if (!age || age < 13 || age > 100) return 'Enter a valid age from 13 to 100.'
        }
        if (field.id === 'height') {
          const height = Number(value.height)
            const feet = Number(value.feet)
            const inches = Number(value.inches)
            const convertedHeight = feet ? (feet * 30.48) + (inches || 0) * 2.54 : height
            if (!convertedHeight || convertedHeight < 100 || convertedHeight > 250) return 'Enter a valid height (100–250 cm or 3 ft 3 in–8 ft 2 in).'
        }
        if (question.id === 'measurements') {
          const measurement = Number(value[field.id])
          if (value[field.id] !== '' && value[field.id] != null && (!Number.isFinite(measurement) || measurement < 10 || measurement > 300)) {
            return `${field.label} must be from 10 to 300 cm/inches.`
          }
        }
      }
    }
  }

  if (question.id === 'weight') {
    const weight = Number(answer)
    if (!Number.isFinite(weight) || weight < 25 || weight > 500) return 'Enter a weight from 25 to 500 kg or 55 to 1102 lbs.'
  }

  if (question.id === 'demographics') {
    const value = answer as Record<string, unknown>
    if (!value?.sex) return 'Please select your biological sex.'
  }

  return null
}
