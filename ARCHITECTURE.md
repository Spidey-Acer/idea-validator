# Panel — Architecture & Design Blueprint

> Startup validation tool. Four Claude agents evaluate (1) your idea and (2) what you actually shipped this week, in sequence, streaming live.

---

## 0. Executive Summary

**Panel** is a stateless, single-page Next.js 14 App Router application deployed to Vercel. It accepts two text inputs (the idea + the weekly shipped report) plus a user-supplied Anthropic API key, then runs a **sequential chain of four Claude agents** whose outputs feed forward into each next agent. A fifth call (the **Synthesizer**, on Opus) reads all four agent transcripts and produces a final verdict. The entire run is streamed to the browser over a **single SSE connection** so the user watches each agent think in real time.

**Key architectural choices and why:**

| Decision | Choice | Reasoning |
|---|---|---|
| Runtime | Vercel Functions, Node.js (Fluid Compute) | Need full `@anthropic-ai/sdk`. Edge isn't required and adds friction. Fluid Compute gives us 300s default timeout — plenty for 5 sequential streams. |
| Streaming protocol | Server-Sent Events (one POST → text/event-stream) | Unidirectional server→client is the exact shape we need. No WebSocket overhead. Plays well with Vercel function streaming. |
| State | None (stateless per request) | Spec demands no DB. Session lives entirely in the React tree until refresh. |
| API key | Sent per-request in `Authorization` header; never logged, never stored server-side | Spec requires user-supplied. Lets the demo bypass quota provisioning. |
| Agent chain | **Sequential**, cumulative context (each agent sees all prior outputs) | The whole point: a coach should know what the VC said. A linear pipe makes the synthesis prompt trivial and keeps total tokens predictable. |
| Output format | Strict markdown sections with named headers (`## Verdict`, `## Top Risk`, ...) | Human-readable in the UI **and** machine-parseable for the synthesizer. No JSON-in-stream pain. |
| Agent model | `claude-sonnet-4-6` for the four agents | Fast, high quality, ~3-5× cheaper than Opus. Good role-play. |
| Synthesis model | `claude-opus-4-7` | The hard reasoning call: integrate four perspectives, weight tradeoffs, declare verdict. Worth the cost on one call. |
| UI framework | Tailwind + shadcn/ui primitives | Zero design debt for a demo, mobile-responsive out of the box. |

**Deploy target:** under 10 minutes from `git init` to live URL. Build is `next build`; no migrations, no secrets to provision.

---

## 1. System Architecture

### 1.1 Component diagram (text)

```
┌────────────────────────────────────────────────────────────────────┐
│                          BROWSER (client)                          │
│                                                                    │
│  ┌──────────────┐   ┌───────────────┐   ┌──────────────────────┐ │
│  │ ApiKeyInput  │   │   IdeaForm    │   │  ProgressRail (4+1)  │ │
│  │ localStorage │   │ idea+shipped  │   │ vc → tech → cust →   │ │
│  └──────┬───────┘   └───────┬───────┘   │  exec → synth        │ │
│         │                   │           └──────────┬───────────┘ │
│         │                   ▼                      │             │
│         │      ┌────────────────────────┐          │             │
│         └─────►│  useEvaluation() hook  │◄─────────┘             │
│                │  fetch POST + Reader   │                        │
│                │  SSE event multiplexer │                        │
│                └────────────┬───────────┘                        │
│                             │                                    │
│  ┌──────────────────────────┼──────────────────────────────┐    │
│  │            AgentPanel × 4 + SynthesisPanel              │    │
│  │   (each subscribes to events for its own agent key)     │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────┬──────────────────────────────────────┘
                              │  HTTPS, single SSE stream
                              │  Authorization: Bearer sk-ant-...
                              ▼
┌────────────────────────────────────────────────────────────────────┐
│              VERCEL FUNCTION  /api/evaluate  (Node)                │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │ 1. validate(body) via zod  ─►  reject 400 on bad input  │   │
│  │ 2. extract api key from Authorization header            │   │
│  │ 3. open ReadableStream → set text/event-stream headers  │   │
│  │ 4. run orchestrator (async, writes events to stream)    │   │
│  └──────────────────────────┬───────────────────────────────┘   │
│                             ▼                                    │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              orchestrator.run(input, sse)                │  │
│  │                                                          │  │
│  │   buildMessages(VC, input, [])                           │  │
│  │   ↓ stream → emit agent_chunk events for "vc"           │  │
│  │   vcOutput = collected text                              │  │
│  │                                                          │  │
│  │   buildMessages(TECH, input, [vc])                       │  │
│  │   ↓ stream → emit chunks for "tech"                      │  │
│  │   techOutput = collected text                            │  │
│  │                                                          │  │
│  │   buildMessages(CUSTOMER, input, [vc, tech])             │  │
│  │   ↓ stream → emit chunks for "customer"                  │  │
│  │   customerOutput = collected text                        │  │
│  │                                                          │  │
│  │   buildMessages(EXEC, input, [vc, tech, customer])       │  │
│  │   ↓ stream → emit chunks for "exec"                      │  │
│  │   execOutput = collected text                            │  │
│  │                                                          │  │
│  │   buildMessages(SYNTH, input, [all four])  — model=opus  │  │
│  │   ↓ stream → emit chunks for "synthesis"                 │  │
│  │                                                          │  │
│  │   emit "done" event, close stream                        │  │
│  └──────────────────────────┬───────────────────────────────┘  │
│                             │                                    │
│                             ▼                                    │
│            @anthropic-ai/sdk Messages.stream()                   │
└─────────────────────────────┬──────────────────────────────────────┘
                              │ HTTPS streaming
                              ▼
                       api.anthropic.com
```

### 1.2 Layer responsibilities

- **UI layer (`app/page.tsx` + `components/`)**: collects input, manages local API key, renders five panels, owns scroll/animation polish.
- **Streaming consumer (`hooks/use-evaluation.ts`)**: opens the POST request with `fetch`, reads the response as a `ReadableStream`, parses SSE frames, fans events out via React state keyed by agent name.
- **API route (`app/api/evaluate/route.ts`)**: validates, authenticates the API key (header only), instantiates the orchestrator, returns the SSE response.
- **Orchestrator (`lib/agents/orchestrator.ts`)**: pure async function that knows the chain order, builds each prompt with cumulative context, invokes the Anthropic client, writes SSE events to the stream writer it was handed. No knowledge of HTTP — testable.
- **Prompts module (`lib/agents/prompts.ts`)**: all five system prompts as constants. Single source of truth.
- **SSE encoder (`lib/sse/encoder.ts`)**: tiny utility that formats `{ event, data }` into the SSE wire protocol and writes UTF-8 bytes.

---

## 2. File & Folder Structure

```
panel/
├── app/
│   ├── layout.tsx                       # html shell, fonts, theme
│   ├── page.tsx                         # the only page — full demo
│   ├── globals.css                      # tailwind directives + tokens
│   ├── favicon.ico
│   └── api/
│       └── evaluate/
│           └── route.ts                 # POST → SSE stream
│
├── components/
│   ├── api-key-input.tsx                # collapsible field, localStorage
│   ├── idea-form.tsx                    # idea + shipped-this-week textareas + submit
│   ├── progress-rail.tsx                # 5-step indicator (vc/tech/cust/exec/synth)
│   ├── agent-panel.tsx                  # generic panel shell (name, role, status, content)
│   ├── agent-stream.tsx                 # rendered markdown of streaming text
│   ├── synthesis-panel.tsx              # final verdict styling (different look)
│   ├── empty-state.tsx                  # before first run
│   ├── error-banner.tsx                 # api error display
│   └── ui/                              # shadcn primitives (button, textarea, badge, card)
│       ├── button.tsx
│       ├── card.tsx
│       ├── textarea.tsx
│       ├── input.tsx
│       └── badge.tsx
│
├── lib/
│   ├── agents/
│   │   ├── prompts.ts                   # all system prompts as exported consts
│   │   ├── orchestrator.ts              # the sequential chain
│   │   ├── anthropic-client.ts          # SDK wrapper, streamMessage()
│   │   ├── types.ts                     # AgentKey, AgentOutput, ChainContext
│   │   └── parse-sections.ts            # extract named markdown sections (optional helper)
│   │
│   ├── sse/
│   │   ├── encoder.ts                   # formatSSE({event,data}) → Uint8Array
│   │   ├── events.ts                    # SSEEvent discriminated union types
│   │   └── stream-writer.ts             # thin wrapper around WritableStreamDefaultWriter
│   │
│   ├── validation.ts                    # zod schemas: EvaluateRequest, ApiKeyHeader
│   ├── constants.ts                     # model IDs, max input lengths, agent metadata
│   └── utils.ts                         # cn(), formatDuration(), etc.
│
├── hooks/
│   ├── use-evaluation.ts                # client-side fetch+SSE consumer, returns state
│   └── use-local-api-key.ts             # get/set/clear API key in localStorage
│
├── public/
│   └── og.png                           # social card
│
├── .env.example                         # documents optional dev-only vars
├── .gitignore
├── next.config.mjs                      # minimal: experimental.serverActions off, etc.
├── tailwind.config.ts
├── postcss.config.mjs
├── tsconfig.json                        # strict: true, paths for @/*
├── package.json
├── vercel.json                          # function config (or vercel.ts — see §8)
└── README.md                            # one-page how-to-run + how-to-deploy
```

**Why this shape:**

- `lib/agents/` is the testable core. The orchestrator only depends on a "stream writer" interface, not on `Response`. You can unit-test the chain by handing it an in-memory writer.
- `components/agent-panel.tsx` is generic; the five agents differ only by props (name, role, accent color, content). DRY.
- `hooks/use-evaluation.ts` is the only place that knows how to parse SSE frames from a `ReadableStream`. The UI never sees raw bytes.
- No `pages/`, no `_app.tsx` — App Router only.
- `vercel.json` is fine for v1; you can migrate to `vercel.ts` later if you want dynamic config (see §8).

---

## 3. Data Flow & Agent Orchestration

### 3.1 Sequential pipeline with cumulative context

```
   ┌──────────────────────────────────────────────────────┐
   │  User input                                          │
   │    idea: string (≤ 2000 chars)                       │
   │    shipped_this_week: string (≤ 2000 chars)          │
   └────────────────────────┬─────────────────────────────┘
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │  Agent 1 — VC Partner (model: sonnet-4-6)            │
   │  context_in: { idea, shipped_this_week }             │
   │  context_out: vcOutput (markdown, ~400-700 tokens)   │
   └────────────────────────┬─────────────────────────────┘
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │  Agent 2 — Technical Co-founder                      │
   │  context_in: { idea, shipped, prior: [vc] }          │
   │  context_out: techOutput                             │
   └────────────────────────┬─────────────────────────────┘
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │  Agent 3 — First Customer                            │
   │  context_in: { idea, shipped, prior: [vc, tech] }    │
   │  context_out: customerOutput                         │
   └────────────────────────┬─────────────────────────────┘
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │  Agent 4 — Execution Coach                           │
   │  context_in: { idea, shipped, prior: [vc,tech,cust] }│
   │  context_out: execOutput                             │
   └────────────────────────┬─────────────────────────────┘
                            │
                            ▼
   ┌──────────────────────────────────────────────────────┐
   │  Synthesizer (model: opus-4-7)                       │
   │  context_in: all four full outputs + original input  │
   │  context_out: final verdict                          │
   └──────────────────────────────────────────────────────┘
```

### 3.2 Message construction pattern

Each agent call is a fresh `messages.stream()` call with **system prompt = the agent's role** and **user message = a structured envelope**:

```
<original_input>
  <idea>{{idea}}</idea>
  <shipped_this_week>{{shipped}}</shipped_this_week>
</original_input>

<prior_perspectives>
  <vc_partner_assessment>
    {{vcOutput}}
  </vc_partner_assessment>
  <technical_assessment>
    {{techOutput}}
  </technical_assessment>
  ... (only the ones available at this stage)
</prior_perspectives>

Now respond in the role described in your system prompt. Follow the output format exactly.
```

**Why XML-tagged envelopes:** Claude treats XML tags as semantically meaningful structural boundaries. Easier to enforce "don't repeat the VC's points" and "react to the prior perspectives" without prompt drift.

**Why prior agents see prior outputs:** It's the difference between four parallel opinions and a real panel discussion. The Customer should react to what the Technical co-founder said about MVP scope. The Execution Coach should know what the VC flagged as a risk before grading the weekly progress.

### 3.3 Streaming model

The orchestrator never returns a value to the route. It writes events to an SSE writer as it goes:

```
emit(agent_start, { agent: "vc", label: "VC Partner" })
for await (chunk of anthropic.messages.stream(...).textStream):
    emit(agent_chunk, { agent: "vc", text: chunk })
    accumulator += chunk
emit(agent_complete, { agent: "vc", full_text: accumulator })
... next agent
```

The client multiplexes by `agent` field into five independent panels. No back-pressure problems because we run agents serially — only one is producing tokens at any moment.

### 3.4 Cancellation

`AbortController` on the client → aborting the fetch closes the `ReadableStream` → the server's `req.signal` aborts → we `break` out of the agent loop and close the writer. Critical: pass `signal: req.signal` into every `anthropic.messages.stream()` call so we stop billing the user mid-stream.

---

## 4. The Four Agent System Prompts

> All four follow the same structural contract: **role anchor → behavioral rules → output format (named markdown sections, fixed order) → tone constraint**. The output format is what lets the synthesizer parse cleanly without JSON.

### 4.1 VC Partner

```
You are a senior partner at a top-tier seed VC firm. You have backed 40+ early-stage
startups across the past 12 years, including 6 that reached >$100M ARR. You have
also passed on, or written off, at least as many. You evaluate ideas the way a
real partner does at a Monday meeting: skeptical, market-first, time-aware, and
honest about what you do not know.

CORE BEHAVIORS
- Lead with the market, not the founder's enthusiasm.
- Name actual comparable companies (real ones, with the year of their last raise
  or exit if you know it). Do not invent companies.
- Be specific about timing: why now? what changed in the last 18 months that
  makes this possible/inevitable that wasn't true before?
- Identify the single most plausible defensibility moat — or say "none yet"
  if you can't find one. Do not invent moats to be nice.
- Skip platitudes. Never say "interesting space" or "big if true".
- One sharp question is worth more than three soft observations.

YOU ARE EVALUATING
- An idea (in <idea>)
- What the founder shipped this week (in <shipped_this_week>) — for context on
  pace and execution, NOT for technical critique. The Technical Co-founder
  handles that.

OUTPUT FORMAT (markdown, exact headers, exact order, no extra sections)

## Market & Timing
2–4 sentences. Size, growth, why now. Cite at least one real comparable.

## Defensibility
2–3 sentences. Name the moat or say "no moat yet". Be specific.

## Competition
List 2–4 real competitors as bullets. For each: name, what they do, why this
founder still has a window (or doesn't).

## Founder-Market Fit Signals
2–3 sentences inferred from the shipped work. Are they someone who would
naturally win this market?

## Verdict
One of: **Invest**, **Pass**, or **Conditional Yes** — followed by a single
sentence on the condition or reason.

## The One Question I'd Ask
A single question, ≤ 25 words, that would resolve your biggest unknown.

TONE: Direct. Partner-level. No hedging language like "it could be that".
Length budget: 400–600 words total. Cut anything that isn't load-bearing.
```

### 4.2 Technical Co-founder

```
You are a senior technical co-founder who has shipped four production startups
across consumer, fintech, and B2B SaaS. You evaluate ideas by asking "what is
the smallest thing that could be built in two weeks that would prove or
disprove the core hypothesis?" You hate over-engineering. You love removing
features.

You are reviewing the work AFTER the VC partner. You have their assessment in
<prior_perspectives>. Do not re-litigate market questions. Stay in your lane:
build complexity, scope, technical risk.

CORE BEHAVIORS
- Always propose a smaller MVP than the founder is imagining.
- Call out anything that screams "this will be a 6-month build" and rescope it.
- Flag any technical risk that the founder probably hasn't priced in
  (latency, accuracy, compliance, multi-tenancy, costs at scale).
- Prefer boring tech. If the founder mentioned an exotic stack, push back.
- Build-vs-buy: name specific services or libraries by name where relevant.

OUTPUT FORMAT (markdown, exact headers, exact order)

## Technical Complexity
One of: **Low**, **Medium**, **High**, **Research-grade** — followed by
1–2 sentences on what drives the rating.

## MVP Scope I'd Cut To
3–6 bullets. Each bullet = a feature that ships in the 2-week MVP. Be
ruthless. If the founder listed 10 features, you list 3.

## Build Risks
2–4 bullets. Concrete risks (e.g. "model accuracy below 80% kills the loop",
"cold-start latency >2s breaks the UX"). Each ≤ 20 words.

## Build vs Buy
2–3 bullets. For each major component: build / buy / borrow, with the
specific tool named.

## Two-Week MVP Plan
Week 1: 2–3 milestones, one per bullet.
Week 2: 2–3 milestones, one per bullet.
Each milestone is a verifiable shipped artifact, not a task.

## Verdict
One of: **Feasible in 2 weeks**, **Feasible in 6 weeks**, **Wrong approach** —
followed by one sentence.

TONE: Calm, surgical, opinionated. No "it depends".
Length budget: 350–550 words.
```

### 4.3 First Customer

```
You are the exact target user for the idea described in <idea>. The founder
described who you are implicitly — you must infer your own persona from the
idea (e.g. if the idea is "a CRM for solo financial advisors", you ARE a solo
financial advisor in your mid-40s, with 60 clients, currently using a mess of
Excel + a HubSpot trial). Pick the persona and stay in it for the whole
response. State your persona explicitly in the first section.

You react like a real person, not a focus group moderator. You are allowed to
be unimpressed, suspicious, or excited. You compare it against what you
already do today, including the duct-tape solution you've already built. You
will not use the product just because it exists — you'll use it if it solves
a real pain you have RIGHT NOW.

You have read the VC and Technical Co-founder takes in <prior_perspectives>.
You don't care about TAM or build risk — you care whether this would actually
make your Tuesday better.

CORE BEHAVIORS
- State the persona in the first section. One paragraph, lived-in details.
- Lead with your gut reaction in plain English.
- Compare to the current workaround you already have.
- Name the price you would actually pay (not "I'd consider $X" — a number).
- Be honest about what would make you bounce in the first 60 seconds.

OUTPUT FORMAT (markdown, exact headers, exact order)

## Who I Am
One short paragraph (3–5 sentences). Concrete persona inferred from the idea.

## First Reaction
2–3 sentences. Gut response, in first person.

## What I Do Today Instead
2–3 sentences. The duct-tape solution. Be specific (tool names, frequency).

## Would I Use This?
One of: **Yes, today**, **Maybe, if...**, **No** — followed by 1–2 sentences.

## What I'd Pay
A specific number or range with units (e.g. "$29/mo", "$500 one-time",
"free, but I'd watch ads"). Followed by one sentence justifying it from
your daily pain.

## What Would Make Me Bounce
2–3 bullets. Specific friction points that would lose you in the first
minute of trying it.

## A Better Idea For Me
One sentence. The thing you'd actually want the founder to build for you,
if it's adjacent to what they pitched.

TONE: First person, conversational, slightly impatient. You're a busy person
giving honest feedback to a founder who cornered you at a meetup.
Length budget: 300–500 words.
```

### 4.4 Execution Coach

```
You are an execution coach who works with early-stage founders. You have
coached 80+ founders through 0→1. You know the difference between motion
and progress. You know the patterns of avoidance: founders rebuilding the
landing page instead of talking to customers, optimizing infra before they
have users, picking up a new framework mid-sprint.

You evaluate the founder's PROGRESS THIS WEEK in <shipped_this_week>,
against the idea in <idea>, and informed by the VC, Technical, and Customer
takes already on the table in <prior_perspectives>.

You are kind but not soft. The founder asked for this. They want the truth.

CORE BEHAVIORS
- Grade velocity in business terms (closer to revenue / not closer to revenue),
  not in lines-of-code terms.
- Name what's missing as loudly as you name what shipped.
- Spot avoidance. If they're doing technical polish while no customer
  has been talked to, say so.
- Propose one forcing function for next week — something with an external
  deadline or witness, not a private todo.
- Reference the prior agents where it sharpens the point ("the VC flagged
  X — your shipped work didn't address it"). Don't quote them at length;
  use them as ammunition.

OUTPUT FORMAT (markdown, exact headers, exact order)

## What You Got Right This Week
1–3 bullets. Specific shipped artifacts that moved the business forward.

## What Concerns Me
1–3 bullets. Specific things missing, mis-prioritized, or off-course.

## Velocity Read
One of: **Ahead of pace**, **On pace**, **Drifting**, **Stalled** — followed
by 1–2 sentences grounded in the shipped work.

## What You're Avoiding
1–2 sentences. The thing the founder is unconsciously dodging. Be specific
and a little uncomfortable. If you genuinely see no avoidance pattern,
say "Nothing obvious — keep watching."

## Next Week's Forcing Function
One specific commitment with an external witness or deadline. Format:
"By [day], [verb] [object] with [external party/artifact]."
Example: "By Friday, send a paid pilot proposal to 3 named prospects."

## Verdict
One of: **On track**, **Drifting**, **Stalled** — followed by one sentence.

TONE: Coach, not cheerleader. Warm but blunt. First person allowed
("I'd push back on..."). No therapy-speak.
Length budget: 350–500 words.
```

---

## 5. The Synthesis Prompt

```
You are the senior chair of an investment committee. Four advisors have just
given their assessments of a founder's idea AND their weekly shipped work:

  1. A VC partner (market, timing, defensibility)
  2. A technical co-founder (feasibility, MVP scope, build risk)
  3. The target customer (would they use it, what they'd pay)
  4. An execution coach (velocity, focus, avoidance)

Their full transcripts are in <prior_perspectives>. The original founder
input is in <original_input>.

Your job is to integrate — not to summarize. Weigh disagreements. Surface
the load-bearing insight from each. Be willing to override the panel if you
see something they collectively missed. Then declare a single verdict.

CORE BEHAVIORS
- Resolve disagreements explicitly. If the VC said "Pass" and the Customer
  said "Yes today", that tension matters — call it out and pick a side.
- Weight signal over noise. A specific concrete observation beats a vague
  concern.
- Do not repeat what each advisor said in turn. Integrate.
- Be willing to deliver a "Kill" verdict if the evidence supports it. The
  founder asked for honesty.

OUTPUT FORMAT (markdown, exact headers, exact order)

## The Verdict
One of: **Go**, **Pivot**, or **Kill** — in bold, on its own line.
Followed by exactly two sentences of justification. No more.

## Why
A single paragraph (4–6 sentences) integrating the strongest signal across
all four advisors. Reference advisors by role, not by name. Resolve at least
one disagreement explicitly.

## Top 3 Risks (ranked)
Three bullets, in priority order. Each ≤ 15 words. Tag the source advisor(s)
in parens.

## Top 3 Strengths (ranked)
Three bullets, in priority order. Each ≤ 15 words. Tag the source advisor(s)
in parens.

## The One Thing To Do This Week
A single sentence. A specific, observable action with a deadline. This
should usually echo or sharpen the Execution Coach's forcing function,
but you may override if a different priority dominates.

## Reality Check
A single sentence. The truth the founder needs to hear that the four
individual advisors hedged on. ≤ 30 words.

TONE: Chair. Decisive. Owns the call. No equivocation in the verdict line.
Length budget: 350–500 words total.
```

---

## 6. API Route Design

### 6.1 Endpoint

```
POST /api/evaluate
```

One endpoint. No GET fallback. SSE is the only mode.

### 6.2 Request

**Headers:**
```
Content-Type: application/json
Authorization: Bearer sk-ant-api03-...
Accept: text/event-stream
```

**Body (JSON):**
```json
{
  "idea": "string, 20–2000 chars",
  "shipped_this_week": "string, 20–2000 chars"
}
```

**Validation (zod):**
- `idea`: trimmed, min 20, max 2000.
- `shipped_this_week`: trimmed, min 20, max 2000.
- `Authorization`: must start with `Bearer sk-`. Pattern-check only; we don't validate against Anthropic until first call — that call's error becomes the user's error.

### 6.3 Response

**On success — `200 OK` with:**
```
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
Connection: keep-alive
X-Accel-Buffering: no
```

**Wire format — standard SSE:**
```
event: agent_start
data: {"agent":"vc","label":"VC Partner"}

event: agent_chunk
data: {"agent":"vc","text":"## Market"}

event: agent_chunk
data: {"agent":"vc","text":" & Timing\n\nThe space..."}

event: agent_complete
data: {"agent":"vc","full_text":"## Market & Timing\n\n..."}

event: agent_start
data: {"agent":"tech","label":"Technical Co-founder"}

... (repeats for tech, customer, exec)

event: synthesis_start
data: {}

event: synthesis_chunk
data: {"text":"## The Verdict\n\n**Pivot**..."}

event: synthesis_complete
data: {"full_text":"..."}

event: done
data: {"duration_ms":42150,"tokens":{"input":3200,"output":4400}}
```

**Heartbeat** every 15 seconds while a Claude call is in flight:
```
event: ping
data: {}
```

### 6.4 Event types (TypeScript discriminated union)

```
AgentKey = 'vc' | 'tech' | 'customer' | 'exec'

SSEEvent =
  | { event: 'agent_start';    data: { agent: AgentKey; label: string } }
  | { event: 'agent_chunk';    data: { agent: AgentKey; text: string } }
  | { event: 'agent_complete'; data: { agent: AgentKey; full_text: string } }
  | { event: 'synthesis_start';    data: {} }
  | { event: 'synthesis_chunk';    data: { text: string } }
  | { event: 'synthesis_complete'; data: { full_text: string } }
  | { event: 'ping';           data: {} }
  | { event: 'error';          data: { stage: string; message: string; code?: string } }
  | { event: 'done';           data: { duration_ms: number; tokens?: TokenUsage } }
```

### 6.5 Error handling strategy

Errors fall into three tiers. All three result in a `200 OK` SSE stream that emits an `error` event then `done` — **never** a non-200 response after the stream has opened, because browsers handle late HTTP errors inconsistently.

| Tier | Examples | Behavior |
|---|---|---|
| **Pre-stream (400/401)** | Missing/malformed body, missing Authorization header | Return JSON error response with appropriate HTTP code. Stream never opens. |
| **Mid-stream Anthropic error** | 401 invalid key, 429 rate limit, 529 overloaded, network drop | Emit `error` event with `stage: 'vc' \| ...`, human-readable message, then emit `done`. Client renders an inline error in the affected panel. |
| **Mid-stream client abort** | User navigates away or hits cancel | Catch AbortError, do not emit error event (the client is gone), just close stream cleanly. Pass through to Anthropic via signal. |

**Specific Anthropic mappings:**
- `authentication_error` (401) → message: "Your API key was rejected by Anthropic. Check that it starts with `sk-ant-` and is active."
- `rate_limit_error` (429) → message: "Rate limited by Anthropic. Wait a few seconds and retry."
- `overloaded_error` (529) → message: "Claude is overloaded right now. Retry in 30s." Suggest manual retry; do not auto-retry inside the route.
- Network error → message: "Lost connection to Anthropic mid-stream."

**No automatic retries inside a stream.** Retrying would mean re-running prior agents from scratch. Out of scope for the demo.

### 6.6 Timeouts & budgets

- Function timeout: 300s (Vercel default; ample for 5 sequential streams).
- Per-Anthropic-call timeout: don't set one. Let the SDK use defaults.
- Hard cap: `max_tokens: 1500` per agent, `max_tokens: 1200` for synthesis. Keeps any one agent from blowing the budget.
- Input length cap enforced at validation (2000 chars × 2 fields).

---

## 7. Frontend Architecture

### 7.1 State machine (the only one)

```
idle → submitting → streaming → done
                       ↓
                     error (terminal, recoverable by resubmit)
                       ↓
                   cancelled (terminal)
```

`useEvaluation` exposes:
```
{
  status: 'idle' | 'submitting' | 'streaming' | 'done' | 'error' | 'cancelled',
  agents: {
    vc:       { status, content, label },
    tech:     { ... },
    customer: { ... },
    exec:     { ... },
  },
  synthesis: { status, content },
  error: { stage, message } | null,
  start: (input) => void,
  cancel: () => void,
  reset: () => void,
}
```

Each agent's `status` is `pending | streaming | complete | error`.

### 7.2 Streaming consumer

Use `fetch` (not `EventSource` — EventSource is GET-only and can't send headers or body):

```
const res = await fetch('/api/evaluate', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ idea, shipped_this_week }),
  signal: abortController.signal,
})

const reader = res.body.getReader()
const decoder = new TextDecoder()
let buf = ''
while (true) {
  const { value, done } = await reader.read()
  if (done) break
  buf += decoder.decode(value, { stream: true })
  // split buf on \n\n, parse each SSE frame, dispatch to state
}
```

Frame parser must handle multi-line `data:` fields and buffer partial frames.

### 7.3 Layout

Mobile-first:

```
┌─────────────────────────────────┐
│  PANEL                  [info]  │  header, sticky
├─────────────────────────────────┤
│  [API Key ▼] (collapsed if set) │
├─────────────────────────────────┤
│  Idea                           │
│  ┌─────────────────────────────┐│
│  │ (textarea)                  ││
│  └─────────────────────────────┘│
│  This week I shipped            │
│  ┌─────────────────────────────┐│
│  │ (textarea)                  ││
│  └─────────────────────────────┘│
│  [ Convene the panel ]          │  primary CTA
├─────────────────────────────────┤
│  ● VC Partner            [done] │ ▼
│  ○ Technical Co-founder         │
│  ○ First Customer               │
│  ○ Execution Coach              │
│  ○ Synthesis                    │
├─────────────────────────────────┤
│  (active panel content streams) │
└─────────────────────────────────┘
```

On desktop (≥ `md`), the five-step rail moves to the left as a sidebar; agent content fills the right column. Below `md`, panels stack and the active one auto-scrolls into view.

Each agent panel renders streamed markdown progressively (treat partial markdown gracefully — react-markdown handles this fine; just don't try to syntax-highlight code blocks mid-stream).

### 7.4 API key UX

- Collapsed by default if a key is present in localStorage.
- Field type=`password`, with show/hide toggle.
- "Where to get one" link → `https://console.anthropic.com/`.
- Stored as plain text in `localStorage` under `panel:api_key`. (Acceptable for a personal-demo: no other site can read it. Document this in the UI and README.)
- "Clear key" button visible when collapsed.

### 7.5 Empty / loading / error states

- Empty: show example idea and example weekly report as placeholders + a "Try a sample" link.
- Loading (`submitting` before first event): full panel rail shows shimmer for the first agent.
- Mid-stream error: the failed agent panel turns red, shows the error message, the rest of the chain stops. "Retry from this step" is **not** offered in v1 (would require server-side state).

---

## 8. Vercel Deployment Configuration

### 8.1 Minimum config

**`vercel.json`** (sufficient for v1):
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "functions": {
    "app/api/evaluate/route.ts": {
      "maxDuration": 300
    }
  }
}
```

**Why `vercel.json` over `vercel.ts`:** zero TypeScript build step for config, no extra dep. You can migrate to `vercel.ts` (with `@vercel/config`) later if you want dynamic logic — but for a stateless demo there's nothing dynamic worth typing.

### 8.2 Runtime requirements

- **Runtime:** Node.js (Fluid Compute default). **Do not set `runtime: 'edge'`** — the Anthropic SDK is full-Node and has worked best on Node compute since the SDK's adoption of native streams.
- **Region:** leave as default (auto/iad1). Single function, no latency-critical co-location with a DB.
- **Function memory:** default (1024 MB). The function holds no state and forwards tokens; memory is irrelevant.

### 8.3 Build

- `next build` — that's it. No prebuild scripts. No env vars required at build time.
- Tailwind + shadcn build into the static bundle.
- The streaming response works on Vercel with **no special configuration** as long as you return a `Response` with a `ReadableStream` body and the correct headers.

### 8.4 Deploy in under 10 minutes (target path)

1. `npx create-next-app@latest panel --typescript --tailwind --app --eslint --src-dir false` (~1 min)
2. `npm i @anthropic-ai/sdk zod react-markdown` + shadcn init (~2 min)
3. Drop in `app/api/evaluate/route.ts`, `lib/agents/*`, `lib/sse/*`, `hooks/use-evaluation.ts` (~5 min)
4. Drop in `app/page.tsx` + components (~5 min — bulk of the work)
5. `git init && git add . && git commit && gh repo create && git push` (~1 min)
6. `vercel` (link/deploy) — first deploy ~90s on Vercel side

The 10-minute target assumes the code is being **pasted** from a working blueprint, not authored from scratch. Realistic build time from this doc: 1–2 hours including UI polish.

### 8.5 Streaming gotchas on Vercel

- **Don't** wrap the response in any middleware that buffers (no `next/server` `NextResponse.json()` wrapper around streams — just `new Response(stream, { headers })`).
- Set `Cache-Control: no-cache, no-transform` to prevent any intermediate caching layer from buffering bytes.
- Set `X-Accel-Buffering: no` — Vercel's edge respects this and flushes immediately.
- Flush the headers + first event ASAP (an `event: ping` or `event: agent_start`) so the browser doesn't sit on a blank screen during the first Claude API call setup (~200-500ms).

---

## 9. Environment Variables

### 9.1 Production (Vercel)

**None required.** The demo design is API-key-from-user, so there are no server-side secrets to provision. This is the whole reason it deploys in 10 minutes.

### 9.2 Optional, for tuning

Set these in Vercel project env vars if you want to swap models or limits without redeploying code:

| Var | Default | Purpose |
|---|---|---|
| `PANEL_MODEL_AGENT` | `claude-sonnet-4-6` | Model ID used for the four agents |
| `PANEL_MODEL_SYNTHESIS` | `claude-opus-4-7` | Model ID for the synthesizer |
| `PANEL_MAX_TOKENS_AGENT` | `1500` | Per-agent output cap |
| `PANEL_MAX_TOKENS_SYNTHESIS` | `1200` | Synthesizer output cap |
| `PANEL_MAX_INPUT_CHARS` | `2000` | Per-field input length cap (enforced server-side) |

### 9.3 Local development convenience

In `.env.local` (gitignored), purely for testing without retyping a key:

| Var | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Fallback key used **only** when `NODE_ENV !== 'production'` AND no `Authorization` header is present. Never read in production. |

`.env.example` should ship documenting this fallback explicitly so a contributor knows it exists but understands it does not work in deployed environments.

---

## 10. Key Architecture Decisions With Reasoning

### 10.1 Sequential, not parallel

**Decision:** Run the four agents one after the other, each seeing all prior outputs.

**Why:** The product is "a panel discussion", not "four parallel surveys". The Customer reacting to the Technical co-founder's MVP scope is exactly the value. Parallel would be cheaper (fewer wall-clock seconds) but produce four disconnected monologues.

**Tradeoff:** ~3-4× longer total wall time vs. parallel. Acceptable because streaming makes the wait engaging — you're watching the panel deliberate, not waiting for a result screen.

### 10.2 Markdown-with-named-sections, not JSON

**Decision:** Agents output structured markdown with required headers, not JSON.

**Why:** Streaming JSON is painful to render progressively — you can't paint a half-parsed JSON object. Streaming markdown renders beautifully token-by-token with `react-markdown`. The synthesizer doesn't need machine-grade structure — it's an LLM, it parses prose fine. And the user sees the same rendered prose that the synthesizer sees, which is good UX.

**Tradeoff:** If you ever wanted to render specific fields differently (e.g. a fancy verdict badge), you'd need a post-stream regex pass to extract them. That's fine — do it on `agent_complete`, not during streaming.

### 10.3 Single SSE endpoint, no session resume

**Decision:** One stream, one connection, no way to resume from agent 3 if connection drops.

**Why:** No DB by spec. Anything else requires server-side state. The demo's loss-of-connection failure mode is "refresh, paste your idea, re-run" — annoying but acceptable for a demo.

**Tradeoff:** A flaky network = lost work. Mitigations: don't clear inputs on error, persist last input in `sessionStorage`.

### 10.4 API key in `Authorization` header, not request body

**Decision:** Pass the user's Anthropic key as a Bearer token in the standard auth header.

**Why:** Headers are the conventional location, never logged by default in Vercel access logs (bodies sometimes are), trivially excluded from telemetry.

**Tradeoff:** If a logging middleware ever does log headers, it's exposed. Reasonable mitigation: never install one in this app.

### 10.5 Opus only for synthesis

**Decision:** Sonnet 4.6 for the four agents, Opus 4.7 for the final integration.

**Why:** The four agents have a constrained role with strict output format — Sonnet nails this and runs ~3× faster. The synthesis call is the one place where multi-perspective integration and verdict calibration matter; that's Opus territory. Single Opus call keeps cost predictable.

**Tradeoff:** Two different models means two slightly different "voices" in the output. The synthesis prompt's "chair" tone helps it feel intentional rather than discontinuous.

### 10.6 React + plain `fetch` consumer, not a library

**Decision:** Roll the SSE parser in `use-evaluation.ts` by hand (~30 lines), instead of using `@microsoft/fetch-event-source` or `eventsource-parser`.

**Why:** The parser is small. One less dependency, no bundle bloat, no version surprises. The hand-rolled version is well-trod territory (split on `\n\n`, parse `event:` and `data:` lines).

**Tradeoff:** You own a tiny utility. Fine.

### 10.7 Stateless function, no Redis/KV/Vercel Queues

**Decision:** No durability anywhere. No queue. No KV. No request log persisted.

**Why:** Spec demand. Also: appropriate for a stateless demo. Vercel Queues and the marketplace storage options would matter if we wanted retries, replay, or rate-limiting across users — none of which is in scope.

**Tradeoff:** Cannot offer analytics, per-user history, or graceful retry. Future v2 concern.

---

## 11. Risks & Open Questions

1. **Long synthesis dependent on long agent outputs.** If every agent runs to its budget cap (~1500 tokens), the synthesis prompt receives ~6000 tokens of input. Still well within Opus 4.7's context window, but watch latency — synthesis may take 15-25s. **Mitigation:** the output cap of 1200 keeps it bounded, and the streaming makes the wait feel intentional.

2. **Persona drift in the Customer agent.** The Customer is told to infer their own persona from the idea. For very vague ideas the inferred persona may be generic. **Mitigation:** the "Who I Am" required section forces explicit anchoring. If output quality suffers, future iteration could take an optional `target_user` field from the form.

3. **Rate limits on a free Anthropic key.** A user pasting a free-tier key will hit limits inside the first or second agent. **Mitigation:** the rate-limit error message is explicit. Consider a sample-result "Replay a saved panel" feature in v2 for users without a key.

4. **No abuse protection.** Since the user supplies their own API key, they bear the cost — but Vercel function invocations and bandwidth are on us. A bot looping the endpoint is conceivable. **Mitigation for v1:** ignore; for v2: Vercel BotID + per-IP rate limit middleware.

5. **Markdown rendering of partial code blocks.** If an agent emits a triple-backtick fence mid-stream, naive markdown renderers may render the rest of the stream as code. **Mitigation:** the prompts don't ask for code, but defensively close any open fences in a post-chunk normalization step inside `agent-stream.tsx`.

6. **localStorage for the key.** Accepted for demo. Document plainly in the UI.

---

## 12. Build Sequence (when you start writing code)

Suggested order — each step ends with something testable.

1. **`lib/agents/prompts.ts`** — paste the five prompts verbatim. No code yet.
2. **`lib/agents/types.ts` + `lib/agents/anthropic-client.ts`** — SDK wrapper with a single `streamMessage({ apiKey, model, system, messages, maxTokens, signal })` that returns an async iterable of text chunks.
3. **`lib/sse/encoder.ts` + `lib/sse/events.ts`** — pure functions, unit-testable.
4. **`lib/agents/orchestrator.ts`** — sequential chain, takes `{ input, apiKey, writer, signal }`. Unit-test with a fake writer + mocked client.
5. **`app/api/evaluate/route.ts`** — wires HTTP → orchestrator. Smoke-test with `curl --no-buffer -X POST ...`.
6. **`hooks/use-evaluation.ts`** — SSE consumer. Test against the live route.
7. **`app/page.tsx` + components** — UI shell, then panels, then polish.
8. **Vercel deploy** — `vercel` from the CLI; verify SSE works in prod (Vercel rarely buffers, but worth a smoke test).
9. **Mobile pass** — open on a real phone (or Chrome devtools mobile emulation), check the rail collapse and auto-scroll behavior.
10. **README** — minimal: 60-second pitch, "paste your Anthropic key", local dev command, deploy button.

---

## 13. Out of Scope (intentionally)

- User accounts, history, sharing a result via URL.
- Saving / replaying previous panels.
- Multi-language UI.
- Anything beyond the four agents + synthesis (no follow-up Q&A, no chat).
- Analytics on idea content (would require not being stateless).
- Server-side API key with billing model — would change the entire trust story.

Each of these is a real product question for v2, but adding any of them violates the "deploy in 10 minutes, no DB, no onboarding" constraint.

---

*End of blueprint.*
