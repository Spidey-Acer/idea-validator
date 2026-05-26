const textEncoder = new TextEncoder()

export type SSEData = Record<string, unknown>

/**
 * Thin SSE writer over a Writable stream. Frames are formatted as:
 *   event: <name>\n
 *   data: <json>\n
 *   \n
 *
 * Silently no-ops after close() or a write failure (the consumer has gone
 * away — we don't want to throw inside an already-failed stream).
 */
export class SSEWriter {
  private readonly writer: WritableStreamDefaultWriter<Uint8Array>
  private closed = false

  constructor(writer: WritableStreamDefaultWriter<Uint8Array>) {
    this.writer = writer
  }

  async send(event: string, data: SSEData): Promise<void> {
    if (this.closed) return
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    try {
      await this.writer.write(textEncoder.encode(frame))
    } catch {
      this.closed = true
    }
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    try {
      await this.writer.close()
    } catch {
      // ignore — peer may have disconnected
    }
  }

  get isClosed(): boolean {
    return this.closed
  }
}
