/**
 * test:admin-daily-quiz — the console's chips and copy.
 *
 * These read like styling tests and are not. The console exists to answer
 * "is today fine, and if not, whose fault is it", and every assertion below
 * is about a state that would otherwise be reported as a different one —
 * which is worse than reporting nothing.
 */
import assert from 'node:assert/strict'
import {
  buildNotice, dayName, describeFixing, eventSentence, formatRelaxed, formatSkipped, playedLine,
  removeConfirmCopy, removedNotice, runStatusChip, runwayLine, skippedBankCount, timeOf,
} from './adminDailyQuizCore.js'

let failures = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}

console.log('admin daily-quiz console')

// ── run chips ────────────────────────────────────────────────────────

test('a day made by the nightly run says so', () => {
  assert.equal(runStatusChip({ exists: true, status: 'ok', createdBy: 'cron' }).key, 'ok')
})

test('a self-healed day is distinguishable from a cron one', () => {
  // The whole point of the log and these chips: a green day that was built
  // by the first learner rather than by the cron is still a missed cron.
  assert.equal(runStatusChip({ exists: true, status: 'ok', createdBy: 'selfheal' }).key, 'selfheal')
  assert.equal(runStatusChip({ exists: true, status: 'ok', createdBy: 'monitor' }).key, 'monitor')
  assert.equal(runStatusChip({ exists: true, status: 'ok', createdBy: 'admin' }).key, 'admin')
})

test('a thin bank is a CONTENT problem, not a failed run', () => {
  // The job did exactly what it should. Reporting it as a red cron would
  // send an admin to the scheduler for a problem only authoring can fix.
  const chip = runStatusChip({ exists: true, status: 'thin', createdBy: 'cron' })
  assert.equal(chip.key, 'thin')
  assert.match(chip.label, /Not enough questions/)
})

test('a document that does not exist yet is queued, not missing', () => {
  // Calling it "missing" before the cron has fired trains an admin to ignore
  // the one word that should mean something.
  assert.equal(runStatusChip({ exists: false }).key, 'queued')
  assert.equal(runStatusChip(null).key, 'queued')
  assert.equal(runStatusChip(undefined).key, 'queued')
})

test('every chip carries a label and a tone', () => {
  const rows = [
    null, { exists: false },
    { exists: true, status: 'ok', createdBy: 'cron' },
    { exists: true, status: 'thin' },
    { exists: true, createdBy: 'selfheal' },
  ]
  for (const r of rows) {
    const c = runStatusChip(r)
    assert.ok(c.label && c.tone, `incomplete chip for ${JSON.stringify(r)}`)
  }
})

// ── a wrong question ─────────────────────────────────────────────────

test('the page never says a question can be edited, because it cannot be', () => {
  for (const day of ['today', 'tomorrow']) {
    const words = describeFixing(day)
    assert.match(words, /cannot (swap|change)/)
    assert.match(words, /remove it/)
    assert.match(words, /10 points/)
    assert.ok(!/editable|until \d|swaps/i.test(words))
  }
})

test('removing asks first: which quiz, which question, what learners get, and that it is final', () => {
  const copy = removeConfirmCopy({ day: 'today', grade: '7', text: 'What is 2 + 2?' })
  assert.match(copy.title, /today’s Grade 7 quiz/)
  assert.equal(copy.question, 'What is 2 + 2?')
  assert.match(copy.body, /Every learner who played gets its 10 points/)
  assert.match(copy.body, /cannot be undone/)
  assert.match(removeConfirmCopy({ day: 'tomorrow', grade: '7' }).body, /not be marked.*cannot be undone/)
})

test('a removal that missed somebody says how many and what to press', () => {
  assert.deepEqual(removedNotice({ recredited: 3, failed: 0 }), { ok: true, text: 'The question is removed. 3 learners got the 10 points.' })
  const missed = removedNotice({ recredited: 1, failed: 2 })
  assert.equal(missed.ok, false)
  assert.match(missed.text, /1 learner got.*2 did not.*Give the points again/)
})

test('a play count that was not read is left out, never shown as nobody', () => {
  assert.equal(playedLine(null), '')
  assert.equal(playedLine(undefined), '')
  assert.match(playedLine(0), /Nobody/)
  assert.equal(playedLine(1), '1 learner has played.')
  assert.equal(playedLine(12), '12 learners have played.')
})

test('a question count that failed is not zero days', () => {
  assert.match(runwayLine({ eligible: null }), /could not count/)
  assert.equal(runwayLine({ eligible: 340, runwayDays: 68 }), '340 questions ready, enough for about 68 days.')
})

// ── the history ──────────────────────────────────────────────────────

test('the history reads as sentences on the Lusaka clock, with no code words', () => {
  assert.equal(dayName('2026-12-24', { weekday: true }), 'Thursday 24 December')
  assert.equal(timeOf('2026-12-24T07:10:00Z'), '24 Dec 09:10')
  assert.equal(eventSentence({ type: 'cron_write', grade: '7', date: '2026-12-24' }), 'Grade 7 quiz for 24 December was made automatically.')
  assert.match(eventSentence({ type: 'selfheal_write', createdBy: 'selfheal', grade: '7', date: '2026-12-24' }), /first learner opened it/)
  assert.match(eventSentence({ type: 'selfheal_write', createdBy: 'admin', grade: '7', date: '2026-12-24', status: 'thin' }), /made by an admin\. There were not enough questions/)
  assert.match(eventSentence({ type: 'admin_void', grade: '7', date: '2026-12-24', recredited: 2 }), /removed a question.*2 learners/)
  for (const type of ['cron_write', 'selfheal_write', 'build_failed', 'runway_alert', 'admin_run', 'admin_swap', 'admin_void', 'brand_new_event']) {
    const words = eventSentence({ type, grade: '7', date: '2026-12-24', actorUid: 'abcdef', seed: '9f3' })
    assert.ok(!/_|abcdef|9f3|seed|cron|undefined/.test(words), `${type}: ${words}`)
  }
})

// ── relaxation copy ──────────────────────────────────────────────────

test('"nothing bent" is stated, never left blank', () => {
  // A blank line reads as missing data, and the difference between "nothing
  // bent" and "we don't know" is what this page is for.
  for (const none of [[], undefined, null]) assert.match(formatRelaxed(none), /Every picking rule was kept/)
})

test('rules that were not kept are named in plain words, not machine keys', () => {
  const one = formatRelaxed(['difficulty'])
  assert.match(one, /easy, middle and hard/)
  assert.ok(!/difficulty/.test(one))

  const all = formatRelaxed(['difficulty', 'subject', 'freshness'])
  assert.match(all, /easy, middle and hard/)
  assert.match(all, /spread over subjects/)
  assert.match(all, /30 days/)
  assert.match(all, / and /, 'a list of three should read as a sentence')
})

test('an unknown rule key is shown rather than swallowed', () => {
  assert.match(formatRelaxed(['someNewRule']), /someNewRule/)
})

test('bank questions the quiz cannot draw are counted and named in plain words', () => {
  assert.strictEqual(skippedBankCount(undefined), 0)
  assert.strictEqual(skippedBankCount({}), 0)
  assert.strictEqual(skippedBankCount({image: 3, figure_reference: 12, junk: 'x'}), 15)
  const words = formatSkipped({image: 3, figure_reference: 12})
  assert.match(words, /^12 point to a figure/, 'biggest reason first')
  assert.match(words, /3 have a picture/)
  assert.ok(!/figure_reference/.test(words), 'no machine keys')
  assert.match(formatSkipped({newReason: 2}), /2 newReason/)
})

// ── build tomorrow ───────────────────────────────────────────────────

test('making a quiz names a failed grade even though the call succeeded', () => {
  const failed = buildNotice([{ grade: '7', ok: false, error: 'x' }])
  assert.equal(failed.ok, false)
  assert.match(failed.text, /could not be made for Grade 7/)
})
test('making a quiz tells made, thin and already made apart, for the right day', () => {
  assert.match(buildNotice([{ grade: '7', ok: true, created: true, status: 'ok' }]).text, /^Tomorrow’s quiz is made/)
  assert.match(buildNotice([{ grade: '7', ok: true, created: true, status: 'thin' }]).text, /tomorrow’s quiz: Grade 7.*practice set/)
  assert.match(buildNotice([{ grade: '7', ok: true, created: false, status: 'ok' }], 'today').text, /^Today’s quiz was already made/)
})

if (failures) {
  console.error(`admin daily-quiz console — ${failures} failed`)
  process.exit(1)
}
console.log('admin daily-quiz console — all passed')
