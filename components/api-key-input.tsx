'use client'

import { useEffect, useState } from 'react'
import { loadKey, readLegacyKey, savePreference } from '@/lib/key-storage'

type Props = {
  value: string
  onChange: (value: string) => void
}

export function ApiKeyInput({ value, onChange }: Props) {
  const [remember, setRemember] = useState(false)
  const [legacy, setLegacy] = useState(false)
  const [warning, setWarning] = useState('')

  useEffect(() => {
    try {
      const saved = loadKey(localStorage)
      setLegacy(saved.legacy)
      if (saved.value) {
        setRemember(true)
        onChange(saved.value)
      }
    } catch {
      setWarning('Browser storage unavailable. You can still enter a temporary key.')
    }
  }, [onChange])

  function update(next: string, save: boolean) {
    onChange(next)
    setRemember(save)
    try {
      savePreference(localStorage, next, save)
      setLegacy(false)
      setWarning('')
    } catch {
      setRemember(false)
      setLegacy(false)
      setWarning('Could not update browser storage. Clear site data to remove any saved key.')
    }
  }

  function useOnce() {
    try {
      update(readLegacyKey(localStorage), false)
    } catch {
      setWarning('Could not read the old key. Choose Forget to continue.')
    }
  }

  return (
    <div className="rounded-sm border border-edge bg-paper/40 p-4 text-[13px] text-ink-soft">
      <p>Panel sends your key to its server to authenticate requests to Anthropic.
        Leave blank only if the host enabled a server key.</p>
      {legacy ? (
        <div className="mt-3">
          <p>An earlier version saved a key in this browser. Use it for this page only?</p>
          <button type="button" className="mt-2 underline" onClick={useOnce}>Use for this page</button>
        </div>
      ) : (
        <label className="mt-3 block">
          Anthropic API key
          <input
            type="password"
            value={value}
            onChange={(e) => remember ? update(e.target.value, true) : onChange(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="mt-1 w-full rounded-sm border border-hairline bg-canvas/60 px-3 py-2 font-mono text-ink"
          />
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <label>
          <input type="checkbox" checked={remember} disabled={legacy}
            onChange={(e) => update(value, e.target.checked)} /> Save in this browser
        </label>
        <button type="button" className="underline" onClick={() => update('', false)}>Forget</button>
      </div>
      <p className="mt-2 text-xs text-muted">By default the key stays in page memory.
        Saving keeps a plain-text copy on this device. Avoid shared browsers.</p>
      {warning && <p role="alert" className="mt-2">{warning}</p>}
    </div>
  )
}
