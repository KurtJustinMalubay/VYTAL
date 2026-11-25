'use client'

import type { Metric } from '@/lib/dashboard-data'

type ProgressRingProps = {
  percent: number
  size?: number
  label?: string
}

export function ProgressRing({ percent, size = 140, label = 'Progress for this week' }: ProgressRingProps) {
  const clamped = Math.min(100, Math.max(0, percent))
  const radius = 48
  const circumference = 2 * Math.PI * radius
  const stroke = size > 160 ? 18 : 16
  const offset = circumference - (clamped / 100) * circumference

  return (
    <div
      role="img"
      aria-label={`${clamped}% ${label}`}
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 112 112" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="56" cy="56" r={radius} fill="none" stroke="#f1dcdd" strokeWidth={stroke} />
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="#ff4f62"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <strong className="text-xl leading-none" style={{ fontSize: size > 160 ? '1.85rem' : '1.15rem' }}>
          {clamped}%
        </strong>
        <span className="mt-1 max-w-[68px] text-[8px] leading-tight text-white/75">{label}</span>
      </div>
    </div>
  )
}

export type MetricBarProps = {
  label: string
  metric: Metric
  color: 'purple' | 'coral' | 'green'
  compact?: boolean
}

const colors = {
  purple: '#6e55b8',
  coral: '#c95a49',
  green: '#74a36b',
}

export function MetricBar({ label, metric, color, compact = false }: MetricBarProps) {
  const fill = Math.min(100, Math.max(0, (metric.current / metric.goal) * 100))

  return (
    <div
      role="progressbar"
      aria-label={`${label}: ${metric.current} of ${metric.goal} ${metric.unit}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fill)}
    >
      <div className="mb-1.5 flex items-end justify-between">
        <span className={`${compact ? 'text-[13px]' : 'text-sm'} font-bold`}>{label}</span>
      </div>
      <div className="flex items-end justify-between text-[9px] font-semibold">
        <span>{metric.current.toLocaleString()}</span>
        <span className="text-white/65">of {metric.goal.toLocaleString()} {metric.unit}</span>
      </div>
      <div className="mt-1 h-3 overflow-hidden rounded-full bg-[#777]/90">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${fill}%`, backgroundColor: colors[color] }}
        />
      </div>
    </div>
  )
}
