import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { runEvaluation } from '@/lib/agents/orchestrator'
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
  apiKey: z.string().trim().regex(/^sk-/, 'API key must start with sk-').optional(),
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

  // 3. Resolve API key. Priority: body > Authorization header > server env.
  //    The server-side env key powers the zero-onboarding demo experience.
  //    A user-supplied key still wins (lets power users bring their own).
  const headerKey = req.headers
    .get('authorization')
    ?.replace(/^Bearer\s+/i, '')
    .trim()
  const apiKey =
    parsed.data.apiKey || headerKey || process.env.ANTHROPIC_API_KEY

  if (!apiKey || !apiKey.startsWith('sk-')) {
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
      await runEvaluation(input, apiKey, writer, req.signal)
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
