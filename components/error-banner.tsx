'use client'

type Props = {
  message: string
  onDismiss?: () => void
}

export function ErrorBanner({ message, onDismiss }: Props) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-sm border border-kill/40 bg-kill/[0.08] px-4 py-3">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-[10px] uppercase tracking-widest text-kill">
          Objection
        </span>
        <span className="font-mono text-[12.5px] leading-relaxed text-ink-dim">
          {message}
        </span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 font-mono text-[10px] uppercase tracking-widest text-muted hover:text-ink"
        >
          Dismiss
        </button>
      )}
    </div>
  )
}
