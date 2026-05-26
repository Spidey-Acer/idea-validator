import type { AgentKey } from './agents/types'

export type VerdictTone = 'positive' | 'neutral' | 'negative'

export type Verdict = {
  word: string
  tone: VerdictTone
}

const POSITIVE = ['INVEST', 'BUILD', 'YES', 'ON TRACK', 'AHEAD', 'GO']
const NEGATIVE = ['PASS', 'KILL', 'NO', 'STALLED']
const NEUTRAL = ['CONDITIONAL', 'PIVOT', 'MAYBE', 'DRIFTING']

function classify(raw: string): Verdict {
  const word = raw.replace(/\*/g, '').trim().toUpperCase()
  if (POSITIVE.some((w) => word.includes(w))) return { word, tone: 'positive' }
  if (NEGATIVE.some((w) => word.includes(w))) return { word, tone: 'negative' }
  if (NEUTRAL.some((w) => word.includes(w))) return { word, tone: 'neutral' }
  return { word, tone: 'neutral' }
}

/**
 * Pull the verdict word out of an advisor's full output. Each prompt
 * defines a "## Verdict" section with a single bolded label; First
 * Customer uses "## Would I Actually Use This?" instead.
 *
 * Returns null while the stream is still mid-section.
 */
export function extractAgentVerdict(
  text: string,
  agent: AgentKey,
): Verdict | null {
  if (!text) return null

  if (agent === 'customer') {
    const m = text.match(
      /##\s*Would\s+I\s+Actually\s+Use\s+This\??[\s\S]*?\*\*([^*\n]+)\*\*/i,
    )
    return m ? classify(m[1]) : null
  }

  const m = text.match(/##\s*Verdict\b[\s\S]*?\*\*([^*\n]+)\*\*/i)
  return m ? classify(m[1]) : null
}

/** Pull the GO / PIVOT / KILL signal from the synthesis output. */
export function extractSynthesisSignal(text: string): Verdict | null {
  if (!text) return null
  const m = text.match(
    /##\s*PANEL\s*SIGNAL[\s\S]*?\*\*\s*(GO|PIVOT|KILL)\s*\*\*/i,
  )
  return m ? classify(m[1]) : null
}
