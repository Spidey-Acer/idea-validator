'use client'

import type { AgentKey, AgentStatus } from '@/hooks/use-evaluation'
import { AgentProse } from './agent-prose'
import { extractAgentVerdict, type Verdict } from '@/lib/parse-verdict'

type Props = {
  id: string
  numeral: string
  agentKey: AgentKey
  label: string
  role: string
  status: AgentStatus
  content: string
  error: string | null
}

export function AgentPanel({
  id,
  numeral,
  agentKey,
  label,
  role,
  status,
  content,
  error,
}: Props) {
  const verdict =
    status === 'complete' || status === 'streaming'
      ? extractAgentVerdict(content, agentKey)
      : null

  return (
    <article
      id={id}
      className={`relative scroll-mt-8 ${
        status !== 'pending' ? 'panel-reveal' : ''
      }`}
    >
      <header className="mb-5 grid grid-cols-[auto_1fr_auto] items-baseline gap-4">
        <span
          className={`numeral-display text-[34px] leading-none ${
            status === 'pending' ? 'text-muted' : 'text-accent'
          }`}
        >
          {numeral}
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[18px] font-medium tracking-tight text-ink">
            {label}
          </h2>
          <div className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-muted">
            {role}
          </div>
        </div>
        {verdict && <VerdictStamp verdict={verdict} />}
      </header>

      <hr className="rule" />

      <div className="pt-5">
        {status === 'pending' && (
          <p className="font-mono text-[12px] uppercase tracking-widest text-muted">
            Awaiting the floor —
          </p>
        )}

        {status === 'error' && (
          <div className="rounded-sm border border-kill/40 bg-kill/[0.08] px-3 py-2 font-mono text-[12.5px] text-kill">
            {error || 'Something went wrong.'}
          </div>
        )}

        {(status === 'streaming' || status === 'complete') && (
          <div>
            <AgentProse text={content} />
            {status === 'streaming' && (
              <span className="live-cursor mt-2 inline-block" aria-hidden />
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function VerdictStamp({ verdict }: { verdict: Verdict }) {
  const toneClass =
    verdict.tone === 'positive'
      ? 'text-go'
      : verdict.tone === 'negative'
        ? 'text-kill'
        : 'text-pivot'

  // Compress long phrases ("Yes, today" → "YES, TODAY", "Maybe, if…" stays)
  const display = verdict.word.length > 18 ? verdict.word.slice(0, 18) : verdict.word

  return (
    <span className={`verdict-stamp ${toneClass}`} aria-label={`Verdict: ${display}`}>
      {display}
    </span>
  )
}
