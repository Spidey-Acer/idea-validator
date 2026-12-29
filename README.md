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

Open <http://localhost:3000>, enter a key, fill in both fields and select **Convene the committee**. Use only a host you trust and HTTPS for remote use.

## Where your data goes

- **Key.** Panel keeps a new key in page memory by default. **Save in this browser** starts unchecked. Checking it writes a plain-text copy to local storage and restores it on future visits. Scripts on the same origin can read it. Uncheck to remove that copy while keeping the current entry. **Forget** clears both. If an older version saved a key, choose **Use for this page** or **Forget**. Either choice removes the old copy. If storage is blocked, clear site data in browser settings.
- **Submission.** The browser sends your key, idea and weekly update in the JSON body of a POST to the Panel server. The server uses the key to authenticate with Anthropic. Each model request includes both text fields and all earlier reviews from that run. The key stays out of the prompts. Replies stream back into the page.
- **Retention.** The app has no results database. Forget cannot recall requests already sent. Hosting services and Anthropic have their own data handling policies. Keep confidential details out of the form and disable request body and authorization logging on the host.

## Server settings and deployment

The route checks the body key first, then the Authorization header. Only `PANEL_ALLOW_SERVER_KEY=true` enables fallback to `ANTHROPIC_API_KEY`. Both settings are required for fallback, including in local development. With valid text and no available key the server returns HTTP 401 and asks for a key.

Keep the switch unset and the funded key off public demos. Enabling it lets visitors spend against the host account. For a private instance set both in server settings, such as `.env.local`. The switch also works in production.

`npx vercel` is a possible deployment command. Verify streaming, time limits and access to the configured models on the target host.

## Redacted example with fake responses

The offline test submits “A booking tool for [redacted]” and “Interviewed two hosts”. The four reviewers return “Review 1” through “Review 4”. The chair receives all four and returns **PIVOT**.

**Provider cost for this fixture is $0.** A complete live run makes five model calls before retries. Charges depend on model rates and token usage, including earlier replies sent again. A failed run may still incur charges. A provider error stops the chain and marks the affected stage. If the stream closes early, the page flags an incomplete run. Retrying starts from the first reviewer.

## How it works

```
┌────────────────────────────────────────┐
│ POST /api/evaluate { idea,            │
│              weeklyUpdate, apiKey }    │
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

The route uses one server-sent event stream. Cancelling aborts the browser request. The server passes the request signal to the provider SDK.

## Offline checks

Run `npm test` with Node 22.18+ for the built-in test runner and TypeScript stripping. The tests use fake streams, storage and provider replies. They need no credentials or installed dependencies. After `npm ci`, run `npm run typecheck` for the whole project.

See [the design notes](./ARCHITECTURE.md) for background.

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
