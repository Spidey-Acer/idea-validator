'use client'

type Props = {
  idea: string
  weeklyUpdate: string
  onIdeaChange: (v: string) => void
  onWeeklyChange: (v: string) => void
  onSubmit: () => void
  onCancel: () => void
  onReset: () => void
  isRunning: boolean
  hasResults: boolean
  canSubmit: boolean
}

export function IdeaForm({
  idea,
  weeklyUpdate,
  onIdeaChange,
  onWeeklyChange,
  onSubmit,
  onCancel,
  onReset,
  isRunning,
  hasResults,
  canSubmit,
}: Props) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (canSubmit && !isRunning) onSubmit()
      }}
      className="space-y-7"
    >
      <Field
        index="01"
        title="The proposal"
        hint="What you're building and for whom"
        count={idea.length}
        max={2000}
      >
        <textarea
          id="panel-idea"
          value={idea}
          onChange={(e) => onIdeaChange(e.target.value)}
          placeholder="A CRM for solo financial advisors managing 50–200 clients who currently live in spreadsheets and HubSpot trials…"
          rows={4}
          maxLength={2000}
          disabled={isRunning}
          className="editorial-textarea disabled:opacity-60"
        />
      </Field>

      <Field
        index="02"
        title="What you shipped this week"
        hint="Be specific — artifacts, conversations, numbers"
        count={weeklyUpdate.length}
        max={2000}
      >
        <textarea
          id="panel-weekly"
          value={weeklyUpdate}
          onChange={(e) => onWeeklyChange(e.target.value)}
          placeholder="Talked to 4 advisors. Shipped the contact-import flow. Wrote landing copy. Didn't get to billing yet…"
          rows={4}
          maxLength={2000}
          disabled={isRunning}
          className="editorial-textarea disabled:opacity-60"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={!canSubmit || isRunning}
          className="group relative inline-flex items-center gap-2.5 rounded-sm border border-accent bg-accent px-5 py-2.5 text-[13px] font-medium tracking-wide text-[var(--accent-on)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:border-edge disabled:bg-paper disabled:text-muted"
        >
          <span className="font-mono text-[10px] uppercase tracking-widest opacity-80">
            {isRunning ? 'In Session' : 'Begin'}
          </span>
          <span className="text-[14px]">
            {isRunning ? 'Panel deliberating…' : 'Convene the committee'}
          </span>
        </button>

        {isRunning && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-sm border border-hairline px-4 py-2.5 text-[13px] text-ink-soft transition hover:border-edge hover:text-ink"
          >
            Adjourn
          </button>
        )}

        {hasResults && !isRunning && (
          <button
            type="button"
            onClick={onReset}
            className="rounded-sm border border-hairline px-4 py-2.5 text-[13px] text-ink-soft transition hover:border-edge hover:text-ink"
          >
            New session
          </button>
        )}
      </div>
    </form>
  )
}

function Field({
  index,
  title,
  hint,
  count,
  max,
  children,
}: {
  index: string
  title: string
  hint: string
  count: number
  max: number
  children: React.ReactNode
}) {
  return (
    <div className="relative grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
      <span className="numeral-display pt-1 text-[20px] text-accent">
        {index}
      </span>
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[14px] font-medium tracking-tight text-ink">
            {title}
          </h3>
          <span className="shrink-0 font-mono text-[10px] tracking-widest text-muted">
            {count.toString().padStart(4, '0')} / {max}
          </span>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-widest text-muted">
          {hint}
        </p>
        <div className="mt-3 rounded-sm border border-hairline bg-paper/40 px-4 py-3 transition focus-within:border-edge">
          {children}
        </div>
      </div>
    </div>
  )
}
