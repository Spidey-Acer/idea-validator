# Panel

Five Claude agents stress-test your startup idea and your weekly progress, live.

**VC Partner → CTO → First Customer → Execution Coach → Synthesis (Opus)**

Each agent's output streams to the browser the moment it's generated, and every agent sees every prior agent's full take. A fifth agent — the committee chair — reads all four and delivers the verdict.

No database. No accounts. Bring your own Anthropic API key.

## Run locally

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, paste your Anthropic API key (it's stored in your browser only), fill the two textareas, click **Convene the panel**.

> Dev convenience: if you set `ANTHROPIC_API_KEY` in `.env.local`, the API route will fall back to it when the request body has no key. **This fallback is ignored in production.**

## Deploy to Vercel

```bash
npx vercel
```

That's it. No environment variables required in production — the demo expects users to bring their own key.

(Or push to GitHub and import the repo at <https://vercel.com/new>.)

## How it works

```
┌────────────────────────────────────────┐
│ POST /api/evaluate { idea, weekly,     │
│                      apiKey }           │
└────────────────┬───────────────────────┘
                 ▼
        ┌─────────────────┐
        │   VC Partner    │ ─► sees: { idea, weekly }
        └────────┬────────┘    streams to client
                 ▼
        ┌─────────────────┐
        │      CTO        │ ─► sees: { idea, weekly, vc }
        └────────┬────────┘    streams to client
                 ▼
        ┌─────────────────┐
        │ First Customer  │ ─► sees: { idea, weekly, vc, cto }
        └────────┬────────┘    streams to client
                 ▼
        ┌─────────────────┐
        │ Execution Coach │ ─► sees: { idea, weekly, vc, cto, cust }
        └────────┬────────┘    streams to client
                 ▼
        ┌─────────────────┐
        │   Synthesis     │ ─► reads all four, model=opus
        │ (committee chair)│    streams final verdict
        └─────────────────┘
```

All five run in a single SSE stream from a single Next.js API route. Cancelling on the client aborts the in-flight Claude call server-side via `AbortSignal`.

## Architecture notes

- **Sequential, not parallel.** A panel discussion beats four parallel surveys. Each agent reacts to the prior takes.
- **Markdown-with-named-sections, not JSON.** Streams beautifully token-by-token in the UI and the synthesizer parses prose fine.
- **Sonnet for the four agents, Opus for synthesis.** Synthesis is the one call where multi-perspective integration matters.
- **API key in request body.** Sent over HTTPS, never logged, never persisted, never bundled into the client.
- **Strict TypeScript, no `any`.** Output verified by `npm run typecheck`.

Full design rationale in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## File layout

```
app/                    Next.js App Router pages + the SSE API route
components/             UI panels and form
hooks/                  Client-side SSE consumer
lib/agents/             System prompts, orchestrator, Anthropic client
lib/sse/                SSE writer + event types
```

## Optional env vars

| Variable | Default | Purpose |
| --- | --- | --- |
| `PANEL_MODEL_AGENT` | `claude-sonnet-4-6` | Model for the four advisor agents |
| `PANEL_MODEL_SYNTHESIS` | `claude-opus-4-7` | Model for the synthesizer |
| `PANEL_MAX_TOKENS_AGENT` | `1500` | Per-agent output cap |
| `PANEL_MAX_TOKENS_SYNTHESIS` | `1500` | Synthesizer output cap |
