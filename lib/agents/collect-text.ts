type ProviderEvent = { type: string; delta?: unknown }

export async function collectText(
  response: AsyncIterable<ProviderEvent>,
  onText: (delta: string) => void,
): Promise<string> {
  let collected = ''
  for await (const event of response) {
    if (event.type === 'message_stop') return collected
    if (event.type === 'error') throw new Error('Provider stream error')
    const delta = event.delta
    if (event.type === 'content_block_delta' && delta && typeof delta === 'object' &&
        'type' in delta && delta.type === 'text_delta' && 'text' in delta && typeof delta.text === 'string') {
      const text = delta.text
      collected += text
      onText(text)
    }
  }
  throw new Error('Provider stream ended early')
}
