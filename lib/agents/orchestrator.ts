import { AGENTS, ORDER, SYNTHESIS_PROMPT } from './prompts'
import { streamMessage } from './anthropic-client'
import type { EvaluateInput, PriorOutput } from './types'
import type { SSEWriter } from '../sse/encoder'

const MODEL_AGENT = process.env.PANEL_MODEL_AGENT || 'claude-sonnet-4-6'
const MODEL_SYNTHESIS = process.env.PANEL_MODEL_SYNTHESIS || 'claude-opus-4-7'
const MAX_TOKENS_AGENT = Number(process.env.PANEL_MAX_TOKENS_AGENT) || 1500
const MAX_TOKENS_SYNTHESIS = Number(process.env.PANEL_MAX_TOKENS_SYNTHESIS) || 1500

/**
 * Build the user message envelope for an agent. XML-tagged blocks make the
 * structure unambiguous to Claude.
 */
function buildUserMessage(input: EvaluateInput, priors: PriorOutput[]): string {
  const priorBlock =
    priors.length === 0
      ? ''
      : `\n\n<prior_perspectives>\n${priors
          .map(
            (p) =>
              `<${p.key}_assessment label="${p.label}">\n${p.text}\n</${p.key}_assessment>`,
          )
          .join('\n\n')}\n</prior_perspectives>`

  return [
    '<original_input>',
    '<idea>',
    input.idea,
    '</idea>',
    '<weekly_update>',
    input.weeklyUpdate,
    '</weekly_update>',
    '</original_input>',
    priorBlock,
    '',
    'Respond now in the role described in your system prompt. Follow the output format EXACTLY — headers, order, verdict labels.',
  ].join('\n')
}

/**
 * Map Anthropic errors to a user-facing message. Never leak the raw API key
 * or internal stack details.
 */
function formatAnthropicError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status?: number }).status
    if (status === 401) {
      return 'Your API key was rejected by Anthropic. Check that it starts with sk-ant- and is active.'
    }
    if (status === 403) {
      return 'API key does not have access to the requested model.'
    }
    if (status === 429) {
      return 'Rate limited by Anthropic. Wait a few seconds and try again.'
    }
    if (status === 529) {
      return 'Claude is overloaded right now. Retry in about 30 seconds.'
    }
    if (typeof status === 'number' && status >= 500) {
      return `Anthropic server error (${status}). Try again shortly.`
    }
  }
  if (err instanceof Error) return err.message
  return 'Unknown error during streaming.'
}

/**
 * Run the full five-step pipeline. Writes SSE events as it goes. Never
 * throws — all errors are surfaced via an `error` SSE event followed by
 * `done`. Returns when the writer is exhausted.
 */
export async function runEvaluation(
  input: EvaluateInput,
  apiKey: string,
  writer: SSEWriter,
  signal: AbortSignal,
): Promise<void> {
  const startTime = Date.now()
  const priors: PriorOutput[] = []

  // 1-4: Sequential advisor agents
  for (const key of ORDER) {
    if (signal.aborted) return
    const agent = AGENTS[key]
    await writer.send('agent_start', { agent: key, label: agent.label })

    let fullText = ''
    try {
      fullText = await streamMessage({
        apiKey,
        model: MODEL_AGENT,
        system: agent.systemPrompt,
        userMessage: buildUserMessage(input, priors),
        maxTokens: MAX_TOKENS_AGENT,
        signal,
        onText: (delta) => {
          void writer.send('agent_chunk', { agent: key, text: delta })
        },
      })
    } catch (err) {
      if (signal.aborted) return
      await writer.send('error', {
        stage: key,
        message: formatAnthropicError(err),
      })
      await writer.send('done', { duration_ms: Date.now() - startTime })
      return
    }

    await writer.send('agent_complete', { agent: key, full_text: fullText })
    priors.push({ key, label: agent.label, text: fullText })
  }

  // 5: Synthesis (Opus)
  if (signal.aborted) return
  await writer.send('synthesis_start', {})

  try {
    const synthesisText = await streamMessage({
      apiKey,
      model: MODEL_SYNTHESIS,
      system: SYNTHESIS_PROMPT,
      userMessage: buildUserMessage(input, priors),
      maxTokens: MAX_TOKENS_SYNTHESIS,
      signal,
      onText: (delta) => {
        void writer.send('synthesis_chunk', { text: delta })
      },
    })
    await writer.send('synthesis_complete', { full_text: synthesisText })
  } catch (err) {
    if (signal.aborted) return
    await writer.send('error', {
      stage: 'synthesis',
      message: formatAnthropicError(err),
    })
    await writer.send('done', { duration_ms: Date.now() - startTime })
    return
  }

  await writer.send('done', { duration_ms: Date.now() - startTime })
}
