import type { AgentKey } from '../agents/types'

export type SSEEvent =
  | { event: 'agent_start'; data: { agent: AgentKey; label: string } }
  | { event: 'agent_chunk'; data: { agent: AgentKey; text: string } }
  | { event: 'agent_complete'; data: { agent: AgentKey; full_text: string } }
  | { event: 'synthesis_start'; data: Record<string, never> }
  | { event: 'synthesis_chunk'; data: { text: string } }
  | { event: 'synthesis_complete'; data: { full_text: string } }
  | { event: 'error'; data: { stage: string; message: string } }
  | { event: 'done'; data: { duration_ms: number } }
