import type { Muscle } from 'react-body-highlighter/dist/component/metadata'
import type { MuscleGroup } from '@/lib/dashboard-data'

export const muscleNameMap: Record<MuscleGroup, Muscle[]> = {
  chest: ['chest'],
  abs: ['abs'],
  obliques: ['obliques'],
  shoulders: ['front-deltoids', 'back-deltoids'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  forearms: ['forearm'],
  quads: ['quadriceps'],
  calves: ['calves'],
  'inner-thighs': ['adductor'],
}
