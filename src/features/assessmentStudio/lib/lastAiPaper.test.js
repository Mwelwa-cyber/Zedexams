/**
 * The kept AI paper (T3-2): held until used, per account, and readable after a
 * refresh.
 *
 * Run: node src/features/assessmentStudio/lib/lastAiPaper.test.js
 */
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
}
globalThis.window = globalThis.window || { localStorage: globalThis.localStorage }

const {
  KEEP_DAYS, answerFromSaved, forgetAiPaper, getLastAiPaper, keepAiPaper, setAiPaperWriting,
  subscribeLastAiPaper, __resetLastAiPaper,
} = await import('./lastAiPaper.js')

const data = { assessment: { header: { title: 'Term 2 test' }, sections: [] } }
const form = { grade: '5', subject: 'mathematics' }
const DAY = 24 * 60 * 60 * 1000

let told = 0
const stop = subscribeLastAiPaper(() => { told += 1 })
setAiPaperWriting('t1', true)
assert.equal(getLastAiPaper('t1').writing, true)
keepAiPaper('t1', { id: 'g1', form, data })
assert.equal(getLastAiPaper('t1').writing, false, 'a finished paper ends the writing notice')
assert.equal(getLastAiPaper('t1').paper.data, data, 'the whole paper is there while the page is open')
assert.equal(told, 2)
assert.equal(getLastAiPaper('t1'), getLastAiPaper('t1'), 'one object until it changes')
assert.equal(getLastAiPaper('t2').paper, null, 'another teacher on the phone is not offered it')

// A refresh keeps the pointer, not the paper itself.
stop()
__resetLastAiPaper()
const after = getLastAiPaper('t1').paper
assert.equal(after.id, 'g1')
assert.equal(after.title, 'Term 2 test')
assert.deepEqual(after.form, form)
assert.equal(after.data, null)
assert.ok(!JSON.stringify([...store]).includes('sections'), 'no question is written to the device')

// Used, or too old: gone.
forgetAiPaper('t1')
__resetLastAiPaper()
assert.equal(getLastAiPaper('t1').paper, null)
const t0 = Date.now()
keepAiPaper('t1', { id: 'g2', form, data }, t0)
__resetLastAiPaper()
assert.equal(getLastAiPaper('t1', t0 + KEEP_DAYS * DAY + 1).paper, null)
store.set('zedexams:last-ai-paper:t1', '{broken')
__resetLastAiPaper()
assert.equal(getLastAiPaper('t1').paper, null, 'a broken pointer is no paper')

assert.equal(answerFromSaved(null), null)
assert.equal(answerFromSaved({ output: { header: {} } }), null)
assert.equal(answerFromSaved({ output: { sections: [] }, blueprint: { a: 1 } }).blueprint.a, 1)

console.log('✓ last AI paper')
