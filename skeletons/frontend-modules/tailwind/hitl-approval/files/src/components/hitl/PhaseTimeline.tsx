import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface PhaseDef {
  key: string
  label: string
}

// Generic default pipeline. Override via the `phases` prop to match the app's
// backend workflow steps (the keys must line up with the `phase` values your
// pipeline emits).
export const DEFAULT_PHASES: PhaseDef[] = [
  { key: 'intake', label: 'Intake' },
  { key: 'research', label: 'Research' },
  { key: 'design', label: 'Design' },
  { key: 'validation', label: 'Validation' },
  { key: 'generating', label: 'Generate' },
  { key: 'qa', label: 'Ready' },
]

interface Props {
  phase: string
  loading: boolean
  block?: number
  totalBlocks?: number
  phases?: PhaseDef[]
  /** Phase keys treated as the "intake" step (shows block x/y counter). */
  intakeKeys?: string[]
}

export function PhaseTimeline({
  phase,
  loading,
  block,
  totalBlocks,
  phases = DEFAULT_PHASES,
  intakeKeys = ['intake'],
}: Props) {
  const activeIdx = (() => {
    const i = phases.findIndex((p) => p.key === phase)
    return i === -1 ? 0 : i
  })()
  const isIntake = intakeKeys.includes(phase)

  return (
    <div className="flex items-center gap-1 overflow-x-auto px-6 py-3">
      {phases.map((p, idx) => {
        const done = idx < activeIdx
        const active = idx === activeIdx
        const isLast = idx === phases.length - 1

        return (
          <div key={p.key} className="flex shrink-0 items-center">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'flex size-6 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                  done && 'bg-chart-2 text-white',
                  active && 'bg-primary text-primary-foreground',
                  !done && !active && 'bg-muted text-muted-foreground'
                )}
              >
                {done ? (
                  <Check className="size-3.5" />
                ) : active && loading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  idx + 1
                )}
              </div>
              <span
                className={cn(
                  'text-xs font-medium whitespace-nowrap',
                  active ? 'text-foreground' : 'text-muted-foreground'
                )}
              >
                {p.label}
                {active && isIntake && block && totalBlocks ? (
                  <span className="ml-1 text-muted-foreground">
                    {block}/{totalBlocks}
                  </span>
                ) : null}
              </span>
            </div>
            {!isLast && (
              <div
                className={cn(
                  'mx-2 h-px w-6 transition-colors',
                  done ? 'bg-chart-2' : 'bg-border'
                )}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
