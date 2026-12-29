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

export async function readEvaluation(
  body: ReadableStream<Uint8Array>,
  apply: (event: string, data: ParsedFrame['data']) => void,
): Promise<'done' | 'error'> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let failed = false
  let synthesized = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) throw new Error('Missing done event')
      buffer += decoder.decode(value, { stream: true })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop()!
      for (const raw of frames) {
        const frame = parseFrame(raw)
        if (!frame) continue
        if (frame.event === 'error') failed = true
        if (frame.event === 'synthesis_complete') synthesized = true
        if (frame.event === 'done') {
          if (failed) return 'error'
          if (!synthesized) throw new Error('Missing synthesis')
          return 'done'
        }
        apply(frame.event, frame.data)
      }
    }
  } finally {
    reader.releaseLock()
  }
}
