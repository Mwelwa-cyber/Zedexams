/**
 * src/features/dailyQuiz/lib/dailyQuizCore.test.js → test:daily-quiz-view
 *
 * The card-state tests are the load-bearing ones. The bug this whole feature
 * replaces was a Home card that said "No quiz today" with nothing to tap, so
 * the assertion that matters most is a negative one: no input produces that
 * state.
 */
import assert from 'node:assert/strict'
import {
  DAILY_CARD_STATE,
  buildDailyCard,
  buildPips,
  buildResultSummary,
  canPlay,
  firstQuizLine,
  firstQuizStart,
  resumePoint,
  buildWeekSummary,
  rankEntries,
  rankWithViewer,
  weekDates,
} from './dailyQuizCore.js'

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

console.log('daily-quiz view core')

const READY = {
  ranked: true,
  alreadyPlayed: false,
  questions: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
}

// ── the card ─────────────────────────────────────────────────────────

test('a ready day offers Play', () => {
  const card = buildDailyCard(READY)
  assert.equal(card.state, DAILY_CARD_STATE.READY)
  assert.equal(card.cta, 'Play')
  assert.match(card.sub, /5 questions/)
})

test('a slow load says it is still working, with nothing to tap', () => {
  const quick = buildDailyCard(null, { loading: true })
  const slow = buildDailyCard(null, { loading: true, slow: true })
  assert.equal(quick.state, DAILY_CARD_STATE.LOADING)
  assert.equal(slow.state, DAILY_CARD_STATE.LOADING)
  assert.equal(quick.sub, 'Loading…')
  assert.match(slow.sub, /Still loading/)
  assert.equal(slow.cta, null)
})

test('slow is ignored once the load has finished', () => {
  const card = buildDailyCard(READY, { loading: false, slow: true })
  assert.equal(card.state, DAILY_CARD_STATE.READY)
})

test('a played day shows the score and points to the ranks', () => {
  const card = buildDailyCard({
    ...READY,
    alreadyPlayed: true,
    result: { credited: 4, total: 5, points: 40, ranked: true },
  })
  assert.equal(card.state, DAILY_CARD_STATE.DONE)
  assert.equal(card.cta, 'Ranks')
  assert.match(card.sub, /4 out of 5/)
  assert.match(card.sub, /\+40 points/)
})

test('Zing waves a learner in, cheers a good score and is kind about a low one', () => {
  const played = (credited, points = credited * 10, ranked = true) => buildDailyCard({
    ...READY, ranked, alreadyPlayed: true, result: { credited, total: 5, points, ranked },
  })
  assert.deepEqual([buildDailyCard(READY).friend, buildDailyCard(READY).say.rest], ['hello', '5 questions. Ready?'])
  assert.deepEqual([played(3).friend, played(3).say], ['right', { lead: '3 out of 5!', rest: '+30 points' }])
  assert.deepEqual([played(2).friend, played(2).say], ['hello', { lead: '2 out of 5.', rest: '+20 points' }])
  // No cheerful "+0 points".
  assert.deepEqual(played(0).say, { lead: '0 out of 5.', rest: 'A new quiz comes tomorrow.' })
  // Practice claims no points, whatever the score.
  assert.deepEqual(played(4, 0, false).say, { lead: '4 out of 5!', rest: 'Practice' })
  // Nothing known yet, nothing said and nothing played out.
  for (const card of [buildDailyCard(null, { loading: true }), buildDailyCard(null, { error: new Error('x') }), buildDailyCard({ ...READY, ranked: false })]) {
    assert.equal(card.friend, undefined)
    assert.equal(card.say, undefined)
  }
})

test('a played PRACTICE set never claims points', () => {
  const card = buildDailyCard({
    ...READY,
    ranked: false,
    alreadyPlayed: true,
    result: { credited: 3, total: 5, points: 0, ranked: false },
  })
  assert.equal(card.state, DAILY_CARD_STATE.DONE)
  assert.equal(card.cta, 'Review')
  assert.match(card.sub, /practice/)
  assert.ok(!/points/.test(card.sub))
})

test('a thin bank becomes a labelled practice offer, not an empty card', () => {
  const card = buildDailyCard({ ...READY, ranked: false })
  assert.equal(card.state, DAILY_CARD_STATE.PRACTICE)
  assert.equal(card.cta, 'Play')
  assert.match(card.sub, /don’t count/)
})

test('a failed read is honest and still offers somewhere to go', () => {
  const card = buildDailyCard(null, { error: new Error('offline') })
  assert.equal(card.state, DAILY_CARD_STATE.UNAVAILABLE)
  assert.ok(card.cta, 'an unavailable card must still be tappable')
})

test('NO input produces a dead-end "No quiz today" card', () => {
  // The regression this feature exists to prevent. Every state either
  // offers a quiz, a review, or a retry — never a card with nothing behind it.
  const inputs = [
    [null, {}],
    [null, { error: new Error('x') }],
    [undefined, { loading: true }],
    [{ ...READY, ranked: false }, {}],
    [{ ...READY, questions: [] }, {}],
    [{ ...READY, alreadyPlayed: true, result: { credited: 0, total: 5, points: 0, ranked: true } }, {}],
  ]
  for (const [payload, opts] of inputs) {
    const card = buildDailyCard(payload, opts)
    assert.ok(!/no quiz today/i.test(card.sub), `dead end for ${JSON.stringify(opts)}`)
    assert.ok(card.title, 'every card has a title')
  }
})

// ── pips ─────────────────────────────────────────────────────────────

test('an unanswered question is idle, not wrong', () => {
  // Collapsing "not reached" into "wrong" would show five red pips before
  // the learner had answered anything.
  const pips = buildPips(5, [], 0)
  assert.deepEqual(pips, ['on', 'idle', 'idle', 'idle', 'idle'])
})

test('answered questions colour by outcome', () => {
  assert.deepEqual(buildPips(5, [1, 0], 2), ['good', 'bad', 'on', 'idle', 'idle'])
})

// ── the result screen ────────────────────────────────────────────────

test('the summary reads the server numbers rather than recomputing them', () => {
  const s = buildResultSummary({ credited: 5, total: 5, points: 60, allCorrect: true, ranked: true })
  assert.equal(s.headline, '5 out of 5')
  assert.equal(s.points, 60)
  assert.equal(s.bonus, true)
})

test('a practice result says it does not count instead of showing zero points', () => {
  const s = buildResultSummary({ credited: 3, total: 5, points: 0, ranked: false })
  assert.match(s.line, /doesn’t count/)
  assert.equal(s.bonus, false)
})

test('a practice result never reads as a score of zero', () => {
  const s = buildResultSummary({
    credited: 0, total: 5, points: 0, ranked: false,
    perQuestion: [{ chosen: 1 }, { chosen: 0 }, { chosen: null }, { chosen: 2 }, { chosen: 3 }],
  })
  assert.doesNotMatch(s.headline, /0 out of 5/)
  assert.match(s.headline, /4 of 5 answered/)
  assert.equal(s.percent, null)
})

test('a learner waiting for a guardian sees their score, and no board points', () => {
  // The first reply carries rankHidden; the same result reopened later does not.
  for (const extra of [{ rankHidden: true }, { submittedAt: { _seconds: 1 } }]) {
    const s = buildResultSummary({ credited: 4, total: 5, points: 40, ranked: false, ...extra })
    assert.equal(s.headline, '4 out of 5')
    assert.equal(s.percent, 80)
    assert.equal(s.onBoard, false)
    assert.match(s.line, /once your parent or guardian says it’s OK/)
    assert.doesNotMatch(s.line, /points/)
  }
})

test('a learner hidden from leaderboards is never told their points went on one', () => {
  const s = buildResultSummary({ credited: 5, total: 5, points: 60, allCorrect: true, ranked: true }, { offBoard: true })
  assert.equal(s.line, 'Your score is saved.')
  assert.equal(s.bonus, false)
  assert.equal(s.onBoard, false)
})

test('no points earned is not "+0 points"', () => {
  assert.equal(buildResultSummary({ credited: 0, total: 5, points: 0, ranked: true }).line, 'Your score is saved.')
})

test('no result yields null rather than a zeroed summary', () => {
  assert.equal(buildResultSummary(null), null)
})

// ── play gate ────────────────────────────────────────────────────────

test('an already-played day cannot be replayed for points', () => {
  assert.equal(canPlay({ ...READY, alreadyPlayed: true }), false)
  assert.equal(canPlay({ ...READY, questions: [] }), false)
  assert.equal(canPlay(READY), true)
  assert.equal(canPlay(null), false)
})

// ── leaving part-way is not finishing ────────────────────────────────

// What the server returns for a learner who answered two of five and left:
// the attempt exists (so alreadyPlayed is true) but was never finalised.
const PARTWAY = {
  ...READY,
  alreadyPlayed: true,
  result: {
    correct: 0, credited: 0, total: 5, points: 0, ranked: false, submittedAt: null,
    perQuestion: [
      { questionId: 'a', correct: true, chosen: 2 },
      { questionId: 'b', correct: false, chosen: 0 },
    ],
  },
}

test('a half-finished quiz resumes at the first unanswered question', () => {
  const r = resumePoint(PARTWAY)
  assert.equal(r.index, 2)
  assert.equal(r.answered, 2)
  assert.equal(r.total, 5)
  assert.deepEqual(r.marks, [1, 0])
  assert.deepEqual(r.chosen, { a: 2, b: 0 })
})

test('marks follow the order questions are SHOWN in, not the order answered', () => {
  const r = resumePoint({
    ...PARTWAY,
    result: { ...PARTWAY.result, perQuestion: [{ questionId: 'c', correct: true, chosen: 1 }] },
  })
  assert.equal(r.index, 0) // a is still unanswered
  assert.equal(r.marks[2], 1)
  assert.equal(r.marks[0], undefined) // not reached is not wrong
})

test('a half-finished quiz is playable and the card says how far along it is', () => {
  assert.equal(canPlay(PARTWAY), true)
  const card = buildDailyCard(PARTWAY)
  assert.equal(card.state, DAILY_CARD_STATE.READY)
  assert.equal(card.cta, 'Continue')
  assert.match(card.sub, /2 of 5 answered/)
  // The old reading: "0 out of 5 · practice", with no way back in.
  assert.ok(!/practice|out of/.test(card.sub))
})

test('a finished quiz never resumes', () => {
  const done = { ...PARTWAY, result: { ...PARTWAY.result, submittedAt: { _seconds: 1 } } }
  assert.equal(resumePoint(done), null)
  assert.equal(canPlay(done), false)
  // Every question answered but the stamp not read back yet: still finished.
  const all = {
    ...PARTWAY,
    result: { ...PARTWAY.result, perQuestion: READY.questions.map((q) => ({ questionId: q.id, correct: true, chosen: 0 })) },
  }
  assert.equal(resumePoint(all), null)
})

test('nothing to resume: not started, practice, or no payload', () => {
  assert.equal(resumePoint(READY), null)
  assert.equal(resumePoint({ ...PARTWAY, ranked: false }), null)
  assert.equal(resumePoint({ ...READY, alreadyPlayed: true, result: { perQuestion: [] } }), null)
  assert.equal(resumePoint(null), null)
})

// ── the week ─────────────────────────────────────────────────────────

test('the week shows days played, never a resettable streak', () => {
  const w = buildWeekSummary({ daysPlayed: 4, points: 180 })
  assert.equal(w.label, '4/7')
  assert.equal(w.points, 180)
})

test('days played is clamped to the week and never negative', () => {
  assert.equal(buildWeekSummary({ daysPlayed: 99 }).daysPlayed, 7)
  assert.equal(buildWeekSummary(null).daysPlayed, 0)
})

// ── the board ────────────────────────────────────────────────────────

test('the board ranks by points, then by time as the quiet tie-break', () => {
  const { rows } = rankEntries([
    { uid: 'a', points: 300, totalElapsedMs: 90000 },
    { uid: 'b', points: 300, totalElapsedMs: 60000 },
    { uid: 'c', points: 410, totalElapsedMs: 120000 },
  ], 'b')
  assert.deepEqual(rows.map((r) => r.uid), ['c', 'b', 'a'])
  assert.deepEqual(rows.map((r) => r.position), [1, 2, 3])
})

test('a learner with no recorded time sorts last among equals, not first', () => {
  // Absence of evidence is not speed.
  const { rows } = rankEntries([
    { uid: 'noTime', points: 100 },
    { uid: 'fast', points: 100, totalElapsedMs: 30000 },
  ], null)
  assert.deepEqual(rows.map((r) => r.uid), ['fast', 'noTime'])
})

test('the viewer is found and flagged', () => {
  const { viewer } = rankEntries([{ uid: 'x', points: 10 }, { uid: 'me', points: 5 }], 'me')
  assert.equal(viewer.uid, 'me')
  assert.equal(viewer.position, 2)
  assert.equal(viewer.isViewer, true)
})

test('a viewer outside the fetched rows still gets a row and a place', () => {
  const top = Array.from({ length: 50 }, (_, i) => ({ uid: `u${i}`, points: 500 - i }))
  const mine = { uid: 'me', points: 100 }
  const { rows, viewer } = rankWithViewer(top, 'me', { mine, ahead: 72 })
  assert.equal(viewer.position, 73)
  assert.equal(rows.at(-1), viewer)
  // The count failed: a row, but no invented place.
  assert.equal(rankWithViewer(top, 'me', { mine, ahead: null }).viewer.position, null)
  // Among the fetched rows nothing changes.
  assert.equal(rankWithViewer(top, 'u3', { mine: top[3] }).viewer.position, 4)
})

test('an empty board is empty rather than throwing', () => {
  const { rows, viewer } = rankEntries([], 'me')
  assert.deepEqual(rows, [])
  assert.equal(viewer, null)
})

test('the board names its week by dates, on the Lusaka clock', () => {
  assert.equal(weekDates(new Date('2026-12-23T09:00:00Z')), '21 to 27 December')
  assert.equal(weekDates(new Date('2026-12-21T09:00:00Z')), '21 to 27 December')
  // 22:30 UTC on Sunday is already Monday in Lusaka.
  assert.equal(weekDates(new Date('2026-12-27T22:30:00Z')), '28 December to 3 January')
})

const row = (subject, topic, correct, extra = {}) => ({ subject, topic, correct, to: `${subject}/${topic}`, ...extra })

test('a first quiz names the place with the most to put right', () => {
  const rows = [
    row('English', 'Verbs', false), row('Mathematics', 'Fractions', false),
    row('Science', '', true), row('Mathematics', 'Fractions', false), row('Social Studies', '', true),
  ]
  const start = firstQuizStart(rows)
  assert.deepEqual(start, { label: 'Fractions', to: 'Mathematics/Fractions', misses: 2 })
  assert.equal(firstQuizLine(rows, start),
    'You did well in Science and Social Studies. Start with Fractions: 2 questions to put right.')
})

test('an untagged question starts at its subject; a named topic goes first on a tie', () => {
  const untagged = [row('Science', '', false)]
  assert.equal(firstQuizStart(untagged).label, 'Science')
  assert.equal(firstQuizLine(untagged, firstQuizStart(untagged)), 'Start with Science: 1 question to put right.')
  assert.equal(firstQuizStart([row('Science', '', false), row('English', 'Verbs', false)]).label, 'Verbs')
})

test('a subject with a miss in it is never praised', () => {
  const rows = [row('Mathematics', 'Fractions', false), row('Mathematics', '', true), row('English', '', true)]
  assert.match(firstQuizLine(rows, firstQuizStart(rows)), /^You did well in English\. /)
})

test('nothing missed, or only a removed question, has nowhere to start', () => {
  assert.equal(firstQuizStart([row('English', '', true)]), null)
  assert.equal(firstQuizStart([row('English', '', false, { voided: true })]), null)
  assert.equal(firstQuizStart(undefined), null)
  assert.match(firstQuizLine([], null), /past paper/)
})

if (failures) {
  console.error(`daily-quiz view core — ${failures} failed`)
  process.exit(1)
}
console.log('daily-quiz view core — all passed')
