import Anthropic from '@anthropic-ai/sdk'

export type StreamArgs = {
  apiKey: string
  model: string
  system: string
  userMessage: string
  maxTokens: number
  signal?: AbortSignal
  onText: (delta: string) => void
}

/**
 * Stream a single Claude completion. Calls onText for every text delta and
 * resolves with the full collected text. Throws on Anthropic API errors so
 * the orchestrator can map them to user-facing messages.
 */
export async function streamMessage(args: StreamArgs): Promise<string> {
  const { apiKey, model, system, userMessage, maxTokens, signal, onText } = args
  const client = new Anthropic({ apiKey })
  let collected = ''

  const response = await client.messages.create(
    {
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userMessage }],
      stream: true,
    },
    { signal },
  )

  for await (const event of response) {
    if (
      event.type === 'content_block_delta' &&
      event.delta.type === 'text_delta'
    ) {
      const delta = event.delta.text
      collected += delta
      onText(delta)
    }
  }

  return collected
}
