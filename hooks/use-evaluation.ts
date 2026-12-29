'use client'

import { readEvaluation } from '@/lib/sse/read'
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
    } catch {
      if (controller.signal.aborted) return
      setStatus('error')
      setGlobalError('Could not reach the evaluation server.')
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
      const result = await readEvaluation(res.body, applyEvent)
      if (!controller.signal.aborted) setStatus(result)
    } catch {
      if (controller.signal.aborted) return
      setStatus('error')
      setGlobalError('The evaluation stream was interrupted. Results may be incomplete.')
      const stop = (state: AgentState): AgentState =>
        state.status === 'streaming' ? { ...state, status: 'error', error: 'Interrupted' } : state
      setSynthesis(stop)
      setAgents((prev) => ({
        vc: stop(prev.vc), cto: stop(prev.cto),
        customer: stop(prev.customer), execution: stop(prev.execution),
      }))
    }
  }, [])

  return { status, agents, synthesis, globalError, start, cancel, reset }
}
