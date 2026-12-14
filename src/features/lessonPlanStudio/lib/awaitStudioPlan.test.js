/**
 * Plain-node tests for awaitStudioPlan.
 * Run: node src/features/lessonPlanStudio/lib/awaitStudioPlan.test.js  (npm run test:await-studio-plan)
 */

import assert from 'node:assert/strict'
import { awaitStudioPlan } from './awaitStudioPlan.js'

const noSleep = async () => {}
const processing = { data: { status: 'processing', operationId: 'k' } }
const done = { data: { text: '{"lessonGoal":"x"}', resumed: true } }

let passed = 0
async function check(name, fn) {
  await fn()
  passed++
  console.log(`  ok  ${name}`)
}

await check('a finished first result is returned as is, with no second ask', async () => {
  let asks = 0
  const out = await awaitStudioPlan({ first: done, ask: async () => { asks++; return done }, isCancelled: () => false, sleep: noSleep })
  assert.equal(out.result, done)
  assert.equal(asks, 0)
})

await check('regression: processing is followed until the plan arrives (it used to stop on a spinner)', async () => {
  const replies = [processing, processing, done]
  let asks = 0
  const out = await awaitStudioPlan({
    first: processing,
    ask: async () => replies[asks++],
    isCancelled: () => false,
    sleep: noSleep,
  })
  assert.equal(out.result, done)
  assert.equal(out.cancelled, false)
  assert.equal(asks, 3)
})

await check('Stop ends the wait without another ask', async () => {
  let asks = 0
  let stopped = false
  const out = await awaitStudioPlan({
    first: processing,
    ask: async () => { asks++; stopped = true; return processing },
    isCancelled: () => stopped,
    sleep: noSleep,
  })
  assert.equal(out.cancelled, true)
  assert.equal(asks, 1)
})

await check('gives up with a readable error after maxAsks', async () => {
  let asks = 0
  await assert.rejects(
    awaitStudioPlan({ first: processing, ask: async () => { asks++; return processing }, isCancelled: () => false, sleep: noSleep, maxAsks: 3 }),
    /still being written/,
  )
  assert.equal(asks, 3)
})

await check('an error from a re-ask propagates (the studio shows its error panel)', async () => {
  await assert.rejects(
    awaitStudioPlan({ first: processing, ask: async () => { throw new Error('failed-precondition') }, isCancelled: () => false, sleep: noSleep }),
    /failed-precondition/,
  )
})

console.log(`\n${passed} checks passed.`)
