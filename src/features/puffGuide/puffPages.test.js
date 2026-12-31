/**
 * test:puff-pages: what of a question to Puff is settled in the browser.
 * Opening a page never uses AI, never asks the server and never counts.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { FACTS_FILE, factsText } from '../../../scripts/puffAsk/makeFacts.mjs'
import { keyOf, sentencesOf } from '../../shared/characters/voice/linesCore.js'
import { trackOf } from '../../shared/characters/voice/mouths.js'
import { ASK } from './lib/askLines.js'
import { createAsking } from './lib/asking.js'
import { createGuide } from './lib/guide.js'
import { NAMES, hereIs, pageAskedFor, smallTalk } from './lib/pageNames.js'
import { PARTS } from './lib/parts.js'
import { GUIDE, WELCOME } from './lib/voices/welcome.js'

const goesTo = (text) => { const got = pageAskedFor(text); return got ? got.page?.id ?? 'unknown' : 'a question' }

test('every page opens by its own name, said in different ways', () => {
  for (const p of PARTS) {
    const name = p.name.replace(/ page$/, '')
    if (p.group === 'Settings' && p.id !== 'settings') continue // "Subscription" is the page, not the one in Settings
    for (const say of [`Open ${name}`, `open the ${name.toLowerCase()} please`, `Take me to ${name}`, `Puff, can you open ${name}?`]) assert.equal(goesTo(say), p.id, say)
  }
  for (const [name, id] of NAMES) assert.ok(PARTS.some((p) => p.id === id), `${name}: ${id}`)
  for (const p of PARTS) assert.ok([...NAMES.values()].includes(p.id), `${p.id} has no name to ask for`)
})

test('what teachers say', () => {
  for (const [say, id] of [
    ['Open lesson plans', 'lesson-plans'], ['Open a lesson plan', 'lesson-plans'], ['lesson plans', 'lesson-plans'], ['go to the register', 'class-register'],
    ['open the attendance register', 'class-register'], ['show me my library', 'library'], ['open my plan', 'subscription'], ['Open school settings', 'set-school'],
    ['open home', 'home'], ['take me home', 'home'], ['open past papers', 'past-papers'], ['open a new test', 'assessment-papers'], ['open YouTube', 'unknown'], ['open the fridge', 'unknown'],
    ['How do I open a lesson plan?', 'a question'], ['Where is the register?', 'a question'], ['Show me how to set a paper', 'a question'], ['Open a test I made before', 'a question'],
    ['Why does my page not open?', 'a question'], ['Can I print a paper?', 'a question'],
  ]) assert.equal(goesTo(say), id, say)
  assert.equal(smallTalk('Thank you!'), 'welcome')
  assert.equal(smallTalk('Hello'), 'whoIAm')
  assert.equal(smallTalk('How do I set a paper?'), null)
})

/** The guide with nothing around it. `server` is what the AI would sit behind. */
function world(server) {
  const went = []
  const spoken = []
  const recorded = new Map()
  const talk = { speak: (who, words, wait, how) => spoken.push([words, how?.recorded === true]), hush() {}, isTalking: () => false, isRecorded: (who, words) => recorded.has(words) }
  const guide = createGuide({ talk, learned: { due: () => true, knows: () => true }, doc: () => ({ addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: null, documentElement: null }) })
  const leave = guide.connect((to) => went.push(to), () => ({ pathname: '/teacher', search: '' }))
  const sent = []
  let sound = true
  const asking = createAsking({
    guide, silent: () => !sound, offline: () => false, keep: (words) => recorded.set(words, true),
    server: async (data) => { sent.push(data); return server(data) },
  })
  return { went, spoken, guide, asking, sent, off: () => { sound = false }, end: () => { leave(); guide.destroy() } }
}

test('opening a page asks nobody: no AI, no server, no count', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const w = world(() => { throw new Error('the server was asked') })
  for (const p of PARTS) {
    w.guide.openPage(p.id)
    assert.equal(w.went.at(-1), p.route)
    assert.equal(w.guide.getState().words, hereIs(p))
  }
  await w.asking.ask('Open the register')
  assert.equal(w.went.at(-1), PARTS.find((p) => p.id === 'class-register').route)
  await w.asking.ask('Open the fridge')
  assert.equal(w.guide.getState().words, ASK.noPage)
  await w.asking.ask('thanks')
  assert.equal(w.guide.getState().words, ASK.welcome)
  assert.deepEqual(w.sent, [])
  assert.deepEqual(w.spoken, [], 'a line without a recording is only written')
  assert.equal(w.asking.getState().left, null)
  w.guide.openPage('schemes')
  t.mock.timers.tick(4000)
  assert.equal(w.guide.getState().mode, 'corner', 'and Puff steps aside')
  w.end()
})

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const ANSWER = { status: 'answer', id: 'a1', words: 'Open Assessments. Then choose your class.', part: 'assessment-papers', left: 4 }

test('a new answer: the words at once, and the voice when it has come', async () => {
  let voice
  const w = world((data) => (data.do === 'voice' ? new Promise((done) => { voice = done }) : { ...ANSWER, fresh: true }))
  const asked = w.asking.ask('How do I set a paper?', 'home')
  await settle()
  const s = w.guide.getState()
  assert.deepEqual([s.words, s.asked, s.thinking, s.reply.part], [ANSWER.words, 'How do I set a paper?', false, 'assessment-papers'])
  assert.deepEqual([w.spoken.length, w.asking.getState().voice, w.asking.getState().left], [0, 'coming', 4])
  voice({ status: 'ready', audioBase64: '', seconds: 3 })
  await asked
  assert.deepEqual(w.spoken, [[ANSWER.words, true]], 'in Puff’s own voice or not at all')
  assert.equal(w.asking.getState().voice, '')
  w.end()
})

test('a saved answer: words and voice together', async () => {
  let voice
  const w = world((data) => (data.do === 'voice' ? new Promise((done) => { voice = done }) : { ...ANSWER, fresh: false }))
  const asked = w.asking.ask('How do I set a paper?')
  await settle()
  assert.equal(w.guide.getState().thinking, true)
  voice({ status: 'ready', audioBase64: '', seconds: 3 })
  await asked
  assert.equal(w.guide.getState().words, ANSWER.words)
  assert.equal(w.spoken.length, 1)
  w.end()
})

test('a saved answer does not wait long for a slow voice', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const w = world((data) => (data.do === 'voice' ? new Promise(() => {}) : { ...ANSWER, fresh: false }))
  w.asking.ask('How do I set a paper?')
  await settle()
  t.mock.timers.tick(3500)
  await settle()
  assert.equal(w.guide.getState().words, ANSWER.words)
  w.end()
})

test('with the sound off no voice is fetched, and it can still be heard on a press', async () => {
  const w = world((data) => (data.do === 'voice' ? { status: 'none', why: 'month' } : { ...ANSWER, fresh: true }))
  w.off()
  await w.asking.ask('How do I set a paper?')
  assert.deepEqual(w.sent.map((d) => d.do), ['ask'])
  await w.asking.hear()
  assert.equal(w.asking.getState().voice, 'resting')
  w.end()
})

test('a teacher who closes Puff or asks something else hears nothing of the old question', async () => {
  const waiting = []
  const w = world((data) => (data.do === 'ask' ? new Promise((done) => waiting.push(done)) : { status: 'ready', audioBase64: '', seconds: 1 }))
  w.asking.ask('How do I set a paper?')
  w.guide.corner()
  waiting[0]({ ...ANSWER, fresh: true })
  await settle()
  assert.deepEqual([w.guide.getState().mode, w.spoken.length], ['corner', 0])
  w.asking.ask('How do I set a paper?')
  w.asking.ask('How do I print a paper?')
  waiting[2]({ ...ANSWER, id: 'a2', words: 'The second one.', fresh: true })
  await settle()
  waiting[1]({ ...ANSWER, fresh: true })
  await settle()
  assert.equal(w.guide.getState().words, 'The second one.')
  w.end()
})

test('what Puff says when there is no answer', async () => {
  let reply
  const w = world(() => { if (!reply) throw new Error('no net'); return reply })
  const says = async (r) => { reply = r; await w.asking.ask('How do I set a paper?'); return w.guide.getState() }
  assert.equal((await says({ status: 'limit', plan: 'free', left: 0 })).words, `${ASK.limit} ${ASK.limitPages} ${ASK.limitPro}`)
  assert.doesNotMatch((await says({ status: 'limit', plan: 'pro', left: 0 })).words, /Pro/, 'only Free hears of a bigger plan')
  assert.equal((await says({ status: 'off', left: 3 })).words, ASK.off)
  assert.equal((await says({ status: 'unsure', left: 3 })).reply.part, 'help')
  assert.deepEqual((await says({ status: 'unsure', part: 'schemes', left: 3 })).reply, { part: 'help', near: 'schemes' }, 'the page it knows comes first')
  const rests = await says({ status: 'resting', until: '1 January', left: 3 })
  assert.deepEqual([rests.words, rests.reply.until], [ASK.resting, '1 January'])
  assert.equal((await says(null)).words, ASK.later)
  w.end()
})

test('the facts Puff answers from are the ones of its guide: npm run puff:facts', () => {
  assert.equal(readFileSync(FACTS_FILE, 'utf8'), factsText())
})

test('the lines that wait for a recording are all in docs/puff-answers.md', () => {
  const doc = readFileSync(new URL('../../../docs/puff-answers.md', import.meta.url), 'utf8')
  const has = { ...GUIDE.lines.puff, ...WELCOME.lines.puff }
  for (const line of [...Object.values(ASK), ...PARTS.map(hereIs)]) {
    if (!sentencesOf(line).every((s) => has[keyOf(s)]) && !has[keyOf(line)]) assert.ok(doc.includes(line), line)
  }
})

test('the lips of a recording that was not measured go on as long as it does', () => {
  const track = trackOf(sentencesOf(ANSWER.words), 4)
  assert.equal(track.length, 200)
  assert.match(track, /^[a-z]+$/)
  assert.equal(trackOf([], 1), '')
})
