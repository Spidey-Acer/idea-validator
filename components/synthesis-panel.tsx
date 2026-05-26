'use client'

import type { AgentStatus } from '@/hooks/use-evaluation'
import { AgentProse } from './agent-prose'
import { extractSynthesisSignal, type Verdict } from '@/lib/parse-verdict'

type Props = {
  id: string
  status: AgentStatus
  content: string
  error: string | null
}

export function SynthesisPanel({ id, status, content, error }: Props) {
  const signal =
    status === 'streaming' || status === 'complete'
      ? extractSynthesisSignal(content)
      : null

  // Strip the PANEL SIGNAL block out of the body — we render it as a hero.
  // Match from "## PANEL SIGNAL" up to either the next "## " heading or end of string.
  const body = signal
    ? content.replace(/##\s*PANEL\s*SIGNAL[\s\S]*?(?=\n##\s|$)/i, '').trim()
    : content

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
          V
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[18px] font-medium tracking-tight text-ink">
            The Chair
          </h2>
          <div className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-muted">
            Final Verdict
          </div>
        </div>
        {status === 'streaming' && !signal && (
          <span className="font-mono text-[10px] uppercase tracking-widest text-accent">
            Deliberating
          </span>
        )}
      </header>

      <hr className="rule" />

      <div className="pt-6">
        {status === 'pending' && (
          <p className="font-mono text-[12px] uppercase tracking-widest text-muted">
            Awaiting the four advisors —
          </p>
        )}

        {status === 'error' && (
          <div className="rounded-sm border border-kill/40 bg-kill/[0.08] px-3 py-2 font-mono text-[12.5px] text-kill">
            {error || 'The chair could not deliver a verdict.'}
          </div>
        )}

        {signal && <VerdictHero signal={signal} />}

        {(status === 'streaming' || status === 'complete') && body && (
          <div className={signal ? 'mt-10' : ''}>
            <AgentProse text={body} variant="synthesis" />
            {status === 'streaming' && (
              <span className="live-cursor mt-2 inline-block" aria-hidden />
            )}
          </div>
        )}
      </div>
    </article>
  )
}

function VerdictHero({ signal }: { signal: Verdict }) {
  const toneClass =
    signal.tone === 'positive'
      ? 'text-go'
      : signal.tone === 'negative'
        ? 'text-kill'
        : 'text-pivot'

  const subline =
    signal.word === 'GO'
      ? 'The panel says proceed.'
      : signal.word === 'KILL'
        ? 'The panel says stop.'
        : 'The panel says change shape.'

  return (
    <div className="panel-reveal mt-2">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted">
        Panel Signal
      </div>
      <div
        className={`font-display ${toneClass} mt-3 leading-none`}
        style={{
          fontSize: 'clamp(72px, 14vw, 168px)',
          fontVariationSettings: "'opsz' 144, 'SOFT' 30",
          letterSpacing: '-0.045em',
        }}
      >
        {signal.word}
        <span className="text-muted">.</span>
      </div>
      <div className="mt-3 max-w-md font-display italic text-ink-soft text-[15px] leading-snug">
        {subline}
      </div>
    </div>
  )
}
