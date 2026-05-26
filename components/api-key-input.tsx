'use client'

import { useEffect, useState } from 'react'

const STORAGE_KEY = 'panel:api_key'

type Props = {
  value: string
  onChange: (value: string) => void
}

export function ApiKeyInput({ value, onChange }: Props) {
  const [show, setShow] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved && !value) onChange(saved)
    setHydrated(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function save(next: string) {
    onChange(next)
    if (typeof window === 'undefined') return
    if (next) window.localStorage.setItem(STORAGE_KEY, next)
    else window.localStorage.removeItem(STORAGE_KEY)
  }

  function clear() {
    save('')
    setExpanded(false)
  }

  if (!hydrated) {
    return (
      <div className="h-9" aria-hidden />
    )
  }

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="group flex w-full items-center justify-between rounded-sm border border-hairline bg-paper/40 px-3 py-2 text-left text-[12px] transition hover:border-edge"
      >
        <span className="flex items-center gap-2.5">
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${
              value ? 'bg-go' : 'bg-edge'
            }`}
          />
          <span className="font-mono uppercase tracking-widest text-muted">
            API key
          </span>
          <span className="font-mono text-ink-dim">
            {value ? `sk-ant-···${value.slice(-4)}` : 'using server key'}
          </span>
        </span>
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted group-hover:text-ink-soft">
          {value ? 'change' : 'override'}
        </span>
      </button>
    )
  }

  return (
    <div className="rounded-sm border border-edge bg-paper/40 p-4">
      <div className="flex items-baseline justify-between">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-widest text-muted">
            Anthropic API key
          </div>
          <div className="text-[13px] text-ink-soft">
            Optional — leave blank to use the server's configured key.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="font-mono text-[10px] uppercase tracking-widest text-muted hover:text-ink-soft"
        >
          Close
        </button>
      </div>

      <div className="mt-3 flex gap-2">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => save(e.target.value)}
          placeholder="sk-ant-..."
          autoComplete="off"
          spellCheck={false}
          className="flex-1 rounded-sm border border-hairline bg-canvas/60 px-3 py-2 font-mono text-[12.5px] text-ink placeholder-muted/70 focus:border-accent focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="rounded-sm border border-hairline px-3 py-2 font-mono text-[10px] uppercase tracking-widest text-ink-soft hover:border-edge hover:text-ink"
        >
          {show ? 'Hide' : 'Show'}
        </button>
        {value && (
          <button
            type="button"
            onClick={clear}
            className="rounded-sm border border-hairline px-3 py-2 font-mono text-[10px] uppercase tracking-widest text-ink-soft hover:border-kill/60 hover:text-kill"
          >
            Clear
          </button>
        )}
      </div>

      <p className="mt-3 text-[11.5px] text-muted">
        Stored only in your browser. Sent over HTTPS to the API route, never
        logged.{' '}
        <a
          href="https://console.anthropic.com/"
          target="_blank"
          rel="noreferrer"
          className="text-ink-soft underline-offset-2 hover:text-accent hover:underline"
        >
          Get a key
        </a>
      </p>
    </div>
  )
}
