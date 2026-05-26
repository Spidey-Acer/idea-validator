'use client'

import { useCallback, useRef, useState } from 'react'

export type AgentKey = 'vc' | 'cto' | 'customer' | 'execution'

export type AgentStatus = 'pending' | 'streaming' | 'complete' | 'error'

export type AgentState = {
  status: AgentStatus
  content: string
  error: string | null
}

export type EvaluationStatus =
  | 'idle'
  | 'submitting'
  | 'streaming'
  | 'done'
  | 'error'
  | 'cancelled'

const AGENT_KEYS: AgentKey[] = ['vc', 'cto', 'customer', 'execution']

const initialAgent = (): AgentState => ({ status: 'pending', content: '', error: null })

function initialAgents(): Record<AgentKey, AgentState> {
  return {
    vc: initialAgent(),
    cto: initialAgent(),
    customer: initialAgent(),
    execution: initialAgent(),
  }
}

type StartInput = { idea: string; weeklyUpdate: string; apiKey?: string }

type ParsedFrame = { event: string; data: Record<string, unknown> }

function parseFrame(raw: string): ParsedFrame | null {
  let event = 'message'
  let data = ''
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      // Append (preserve possible multi-line data) — typically single-line for us.
      data += line.slice(5).trimStart()
    }
  }
  if (!data) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(data)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  return { event, data: parsed as Record<string, unknown> }
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function asAgentKey(v: unknown): AgentKey | null {
  return typeof v === 'string' && (AGENT_KEYS as string[]).includes(v)
    ? (v as AgentKey)
    : null
}

export function useEvaluation() {
  const [status, setStatus] = useState<EvaluationStatus>('idle')
  const [agents, setAgents] = useState<Record<AgentKey, AgentState>>(initialAgents)
  const [synthesis, setSynthesis] = useState<AgentState>(initialAgent())
  const [globalError, setGlobalError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStatus('idle')
    setAgents(initialAgents())
    setSynthesis(initialAgent())
    setGlobalError(null)
  }, [])

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStatus('cancelled')
  }, [])

  const start = useCallback(async (input: StartInput) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setStatus('submitting')
    setAgents(initialAgents())
    setSynthesis(initialAgent())
    setGlobalError(null)

    // Omit apiKey from the body when empty so the server falls back to its env key.
    const requestBody: Record<string, string> = {
      idea: input.idea,
      weeklyUpdate: input.weeklyUpdate,
    }
    if (input.apiKey && input.apiKey.trim()) {
      requestBody.apiKey = input.apiKey.trim()
    }

    let res: Response
    try {
      res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      })
    } catch (err) {
      if (controller.signal.aborted) return
      setStatus('error')
      setGlobalError(err instanceof Error ? err.message : 'Network error')
      return
    }

    if (!res.ok || !res.body) {
      let errMsg = `Request failed (${res.status})`
      try {
        const errBody = (await res.json()) as { error?: string }
        if (errBody?.error) errMsg = errBody.error
      } catch {
        /* ignore */
      }
      setStatus('error')
      setGlobalError(errMsg)
      return
    }

    setStatus('streaming')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let sawError = false

    const applyEvent = (event: string, data: Record<string, unknown>) => {
      switch (event) {
        case 'agent_start': {
          const agent = asAgentKey(data.agent)
          if (!agent) return
          setAgents((prev) => ({
            ...prev,
            [agent]: { status: 'streaming', content: '', error: null },
          }))
          break
        }
        case 'agent_chunk': {
          const agent = asAgentKey(data.agent)
          if (!agent) return
          const text = asString(data.text)
          setAgents((prev) => ({
            ...prev,
            [agent]: {
              ...prev[agent],
              status: 'streaming',
              content: prev[agent].content + text,
            },
          }))
          break
        }
        case 'agent_complete': {
          const agent = asAgentKey(data.agent)
          if (!agent) return
          const full = asString(data.full_text)
          setAgents((prev) => ({
            ...prev,
            [agent]: {
              status: 'complete',
              content: full || prev[agent].content,
              error: null,
            },
          }))
          break
        }
        case 'synthesis_start': {
          setSynthesis({ status: 'streaming', content: '', error: null })
          break
        }
        case 'synthesis_chunk': {
          const text = asString(data.text)
          setSynthesis((prev) => ({
            ...prev,
            status: 'streaming',
            content: prev.content + text,
          }))
          break
        }
        case 'synthesis_complete': {
          const full = asString(data.full_text)
          setSynthesis((prev) => ({
            status: 'complete',
            content: full || prev.content,
            error: null,
          }))
          break
        }
        case 'error': {
          sawError = true
          const stage = asString(data.stage)
          const message = asString(data.message) || 'Unknown error'
          if (stage === 'synthesis') {
            setSynthesis((prev) => ({ ...prev, status: 'error', error: message }))
          } else {
            const agent = asAgentKey(stage)
            if (agent) {
              setAgents((prev) => ({
                ...prev,
                [agent]: { ...prev[agent], status: 'error', error: message },
              }))
            } else {
              setGlobalError(message)
            }
          }
          setStatus('error')
          break
        }
        case 'done':
        default:
          break
      }
    }

    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        let idx = buf.indexOf('\n\n')
        while (idx >= 0) {
          const raw = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          const frame = parseFrame(raw)
          if (frame) applyEvent(frame.event, frame.data)
          idx = buf.indexOf('\n\n')
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setStatus('error')
      setGlobalError(err instanceof Error ? err.message : 'Stream error')
      return
    }

    if (!sawError) setStatus('done')
  }, [])

  return { status, agents, synthesis, globalError, start, cancel, reset }
}
