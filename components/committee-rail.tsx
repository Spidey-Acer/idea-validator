'use client'

import type { AgentKey, AgentState, AgentStatus } from '@/hooks/use-evaluation'

type RailKey = AgentKey | 'synthesis'

type RailItem = {
  numeral: string
  key: RailKey
  label: string
  role: string
}

const ITEMS: RailItem[] = [
  { numeral: 'I', key: 'vc', label: 'VC Partner', role: 'Market · Timing' },
  { numeral: 'II', key: 'cto', label: 'CTO', role: 'Feasibility' },
  { numeral: 'III', key: 'customer', label: 'First Customer', role: 'Price Truth' },
  { numeral: 'IV', key: 'execution', label: 'Execution Coach', role: 'Velocity' },
  { numeral: 'V', key: 'synthesis', label: 'Committee Chair', role: 'Final Verdict' },
]

type Props = {
  agents: Record<AgentKey, AgentState>
  synthesis: AgentState
  onJump: (id: RailKey) => void
}

export function CommitteeRail({ agents, synthesis, onJump }: Props) {
  return (
    <aside className="lg:sticky lg:top-8">
      <div className="mb-4 flex items-baseline justify-between border-b border-hairline pb-3">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
          Committee
        </span>
        <span className="font-mono text-[10px] tracking-widest text-muted">
          V.MMVI
        </span>
      </div>

      <ol className="space-y-1">
        {ITEMS.map((it) => {
          const state =
            it.key === 'synthesis' ? synthesis : agents[it.key as AgentKey]
          return (
            <li key={it.key}>
              <button
                type="button"
                onClick={() => onJump(it.key)}
                className="group flex w-full items-start gap-3 rounded-sm px-2 py-2 text-left transition hover:bg-paper/60"
              >
                <span
                  className={`numeral-display mt-0.5 w-6 shrink-0 text-right ${numeralTone(
                    state.status,
                  )}`}
                >
                  {it.numeral}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    className={`truncate text-[13px] leading-tight ${labelTone(
                      state.status,
                    )}`}
                  >
                    {it.label}
                  </span>
                  <span className="truncate font-mono text-[10px] uppercase tracking-widest text-muted">
                    {it.role}
                  </span>
                </span>
                <StatusGlyph status={state.status} />
              </button>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

function numeralTone(status: AgentStatus): string {
  if (status === 'streaming') return 'text-accent'
  if (status === 'complete') return 'text-ink'
  if (status === 'error') return 'text-kill'
  return 'text-muted'
}

function labelTone(status: AgentStatus): string {
  if (status === 'streaming') return 'text-ink'
  if (status === 'complete') return 'text-ink'
  if (status === 'error') return 'text-kill'
  return 'text-ink-soft'
}

function StatusGlyph({ status }: { status: AgentStatus }) {
  if (status === 'streaming') {
    return (
      <span
        aria-hidden
        className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
        style={{ boxShadow: '0 0 8px var(--accent)' }}
      />
    )
  }
  if (status === 'complete') {
    return (
      <span className="mt-0.5 font-mono text-[11px] text-go" aria-label="complete">
        ✓
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="mt-0.5 font-mono text-[11px] text-kill" aria-label="error">
        ✕
      </span>
    )
  }
  return (
    <span className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full border border-muted/60" />
  )
}
