'use client'

import { useCallback, useState } from 'react'
import { ApiKeyInput } from '@/components/api-key-input'
import { IdeaForm } from '@/components/idea-form'
import { AgentPanel } from '@/components/agent-panel'
import { SynthesisPanel } from '@/components/synthesis-panel'
import { ErrorBanner } from '@/components/error-banner'
import { CommitteeRail } from '@/components/committee-rail'
import { useEvaluation, type AgentKey } from '@/hooks/use-evaluation'

type AgentMeta = {
  key: AgentKey
  numeral: string
  label: string
  role: string
}

const AGENT_META: AgentMeta[] = [
  { key: 'vc', numeral: 'I', label: 'The VC Partner', role: 'Market · Timing · Defensibility' },
  { key: 'cto', numeral: 'II', label: 'The CTO', role: 'Feasibility · MVP · Hidden Risk' },
  { key: 'customer', numeral: 'III', label: 'The First Customer', role: 'Real User · Price Truth' },
  { key: 'execution', numeral: 'IV', label: 'The Execution Coach', role: 'Velocity · Focus · Commitment' },
]

export default function Page() {
  const [apiKey, setApiKey] = useState('')
  const [idea, setIdea] = useState('')
  const [weeklyUpdate, setWeeklyUpdate] = useState('')
  const { status, agents, synthesis, globalError, start, cancel, reset } =
    useEvaluation()

  const isRunning = status === 'submitting' || status === 'streaming'
  const hasResults =
    status === 'done' || status === 'error' || status === 'cancelled'
  const showPanels = isRunning || hasResults

  const trimmedKey = apiKey.trim()
  const keyOk = trimmedKey === '' || trimmedKey.startsWith('sk-')
  const canSubmit =
    keyOk && idea.trim().length >= 20 && weeklyUpdate.trim().length >= 20

  function onSubmit() {
    start({
      apiKey: trimmedKey || undefined,
      idea: idea.trim(),
      weeklyUpdate: weeklyUpdate.trim(),
    })
  }

  const onJump = useCallback((id: string) => {
    if (typeof document === 'undefined') return
    const el = document.getElementById(`panel-${id}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  return (
    <main className="grain relative min-h-screen">
      <div className="relative z-10 mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14 lg:px-12">
        {/* ─── Masthead ─── */}
        <header className="mb-12 lg:mb-16">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-5">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
                No. 001
              </span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
                MMVI
              </span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
              A Committee of Five
            </span>
          </div>

          <div className="mt-8 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <h1
                className="font-display leading-[0.85] text-ink"
                style={{
                  fontSize: 'clamp(56px, 11vw, 152px)',
                  fontVariationSettings: "'opsz' 144, 'SOFT' 30",
                  letterSpacing: '-0.045em',
                }}
              >
                Panel<span className="text-accent">.</span>
              </h1>
              <p className="mt-5 max-w-xl font-display italic text-ink-soft text-[18px] leading-snug sm:text-[20px]">
                Four advisors stress-test your idea and the work you shipped
                this week. A fifth chair delivers the verdict.
              </p>
            </div>
            <div className="hidden font-mono text-[10px] uppercase tracking-widest text-muted lg:block">
              <div>VC · CTO · Customer</div>
              <div>Coach · Chair</div>
            </div>
          </div>
        </header>

        {/* ─── Top section: form on left, key on right (stacked on mobile) ─── */}
        <section className="grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-16">
          <div className="space-y-8">
            <IdeaForm
              idea={idea}
              weeklyUpdate={weeklyUpdate}
              onIdeaChange={setIdea}
              onWeeklyChange={setWeeklyUpdate}
              onSubmit={onSubmit}
              onCancel={cancel}
              onReset={reset}
              isRunning={isRunning}
              hasResults={hasResults}
              canSubmit={canSubmit}
            />
          </div>

          <aside className="lg:pt-1">
            <ApiKeyInput value={apiKey} onChange={setApiKey} />
            <p className="mt-6 font-mono text-[10.5px] uppercase leading-relaxed tracking-widest text-muted">
              Stateless. No database. <br />
              Streams from Anthropic with the key in use.
            </p>
          </aside>
        </section>

        {globalError && (
          <div className="mt-8">
            <ErrorBanner message={globalError} onDismiss={reset} />
          </div>
        )}

        {/* ─── Panels: committee rail on the left, columns on the right ─── */}
        {showPanels && (
          <section className="mt-16 grid gap-12 border-t border-hairline pt-10 lg:grid-cols-[220px_1fr] lg:gap-16">
            <CommitteeRail
              agents={agents}
              synthesis={synthesis}
              onJump={onJump}
            />

            <div className="space-y-16">
              {AGENT_META.map((a) => (
                <AgentPanel
                  key={a.key}
                  id={`panel-${a.key}`}
                  numeral={a.numeral}
                  agentKey={a.key}
                  label={a.label}
                  role={a.role}
                  status={agents[a.key].status}
                  content={agents[a.key].content}
                  error={agents[a.key].error}
                />
              ))}
              <SynthesisPanel
                id="panel-synthesis"
                status={synthesis.status}
                content={synthesis.content}
                error={synthesis.error}
              />
            </div>
          </section>
        )}

        {/* ─── Colophon ─── */}
        <footer className="mt-24 border-t border-hairline pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3 font-mono text-[10px] uppercase tracking-widest text-muted">
            <span>Composed in Fraunces &amp; Instrument Sans</span>
            <span>Verdicts streamed from Anthropic</span>
            <span>Built on Vercel</span>
          </div>
        </footer>
      </div>
    </main>
  )
}
