import test from 'node:test'
import assert from 'node:assert/strict'
import { readEvaluation } from '../lib/sse/read.ts'
import { collectText } from '../lib/agents/collect-text.ts'
import { runEvaluation } from '../lib/agents/orchestrator.ts'
import { extractAgentVerdict, extractSynthesisSignal } from '../lib/parse-verdict.ts'

function stream(...chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  })
}

const done = 'event: done\ndata: {}\n\n'
const complete = 'event: synthesis_complete\ndata: {"full_text":"review"}\n\n'

test('requires a complete synthesis and a final done frame', async () => {
  const seen = []
  const apply = event => seen.push(event)
  await assert.rejects(readEvaluation(stream(complete, done.slice(0, -1)), apply), /Missing done/)
  assert.deepEqual(seen, ['synthesis_complete'])
  await assert.rejects(readEvaluation(stream(done), apply), /Missing synthesis/)
  assert.equal(await readEvaluation(stream(complete.slice(0, 5), complete.slice(5), done), apply), 'done')
})

test('done after an error does not turn failure into success', async () => {
  assert.equal(await readEvaluation(stream('event: error\ndata: {"stage":"vc"}\n\n', done), () => {}), 'error')
})

test('a provider that breaks off after a text delta cannot finish a review', async () => {
  async function* answer(finish) {
    yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'review' } }
    if (finish) yield { type: 'message_stop' }
  }
  await assert.rejects(collectText(answer(false), () => {}), /ended early/)
  assert.equal(await collectText(answer(true), () => {}), 'review')
})

async function run(provider) {
  const events = []
  const writer = { async send(event, data) { events.push({ event, data }) } }
  await runEvaluation(
    { idea: 'A booking tool for [redacted]', weeklyUpdate: 'Interviewed two hosts' },
    'placeholder', writer, new AbortController().signal, provider,
  )
  return events
}

test('provider errors stop the chain and omit raw error details', async () => {
  for (const status of [429, undefined]) {
    const events = await run(async () => { throw Object.assign(new Error('private detail'), { status }) })
    assert.deepEqual(events.map(e => e.event), ['agent_start', 'error', 'done'])
    assert.equal(events[1].data.stage, 'vc')
    assert.match(events[1].data.message, status ? /Rate limited/ : /provider stream failed/)
    assert.doesNotMatch(events[1].data.message, /private detail/)
  }
})

test('the chair receives all earlier answers and returns a verdict', async () => {
  const prompts = []
  const events = await run(async ({ userMessage, onText }) => {
    prompts.push(userMessage)
    const text = prompts.length === 5 ? '## PANEL SIGNAL\n**PIVOT**' : 'Review ' + prompts.length
    onText(text)
    return text
  })
  assert.equal(prompts.length, 5)
  for (let i = 1; i <= 4; i++) assert.ok(prompts[4].includes('Review ' + i))
  assert.equal(events.at(-2).event, 'synthesis_complete')
  assert.deepEqual(extractSynthesisSignal(events.at(-2).data.full_text), { word: 'PIVOT', tone: 'neutral' })
  assert.equal(events.at(-1).event, 'done')
})

test('verdict parsing waits for complete labels and handles customer wording', () => {
  assert.equal(extractAgentVerdict('## Verdict\n**INV', 'vc'), null)
  assert.deepEqual(extractAgentVerdict('## Verdict\n**PASS**', 'vc'), { word: 'PASS', tone: 'negative' })
  assert.equal(extractAgentVerdict('## Would I Actually Use This?\n**Yes, today**', 'customer').tone, 'positive')
  assert.equal(extractSynthesisSignal('## PANEL SIGNAL\n**GO'), null)
  assert.equal(extractSynthesisSignal('## PANEL SIGNAL\n**WAIT**'), null)
  assert.equal(extractSynthesisSignal('## PANEL SIGNAL\n**KILL**').tone, 'negative')
})
