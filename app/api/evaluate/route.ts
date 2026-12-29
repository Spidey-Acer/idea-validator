import { resolveKey } from '@/lib/resolve-key'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { runEvaluation } from '@/lib/agents/orchestrator'
import { streamMessage } from '@/lib/agents/anthropic-client'
import { SSEWriter } from '@/lib/sse/encoder'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const bodySchema = z.object({
  idea: z.string().trim().min(20, 'Idea must be at least 20 characters').max(2000),
  weeklyUpdate: z
    .string()
    .trim()
    .min(20, 'Weekly update must be at least 20 characters')
    .max(2000),
  apiKey: z.string().trim().optional(),
})

export async function POST(req: NextRequest): Promise<Response> {
  // 1. Parse body
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  // 2. Validate shape
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Validation failed',
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
      { status: 400 },
    )
  }

  // 3. A configured key alone must never enable shared billing.
  const apiKey = resolveKey(parsed.data.apiKey, req.headers.get('authorization'), {
    PANEL_ALLOW_SERVER_KEY: process.env.PANEL_ALLOW_SERVER_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  })

  if (!apiKey) {
    return Response.json(
      { error: 'Enter your Anthropic API key. This server has no shared key enabled.' },
      { status: 401 },
    )
  }

  if (!apiKey.startsWith('sk-')) {
    return Response.json(
      { error: 'Missing or invalid Anthropic API key. Provide one in the form.' },
      { status: 401 },
    )
  }

  // 4. Open the SSE stream and kick off the orchestrator.
  const stream = new TransformStream<Uint8Array, Uint8Array>()
  const writer = new SSEWriter(stream.writable.getWriter())

  const input = {
    idea: parsed.data.idea,
    weeklyUpdate: parsed.data.weeklyUpdate,
  }

  // Run in the background; the response returns immediately with the stream's
  // readable side. The orchestrator handles its own errors via SSE events.
  void (async () => {
    try {
      await runEvaluation(input, apiKey, writer, req.signal, streamMessage)
    } finally {
      await writer.close()
    }
  })()

  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
