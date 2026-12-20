/**
 * The past papers board's client rules. Plain node; `test:papers-board`.
 */
import assert from 'node:assert/strict'
import {
  rankEntries, splitBoard, podiumOrder, papersText, pointsText, ordinal,
  weekRange, weekLine, endsLine, youCard, cardLine, initialOf,
  msUntilLusakaMidnight, EXAM_POINTS_LINE,
} from './papersBoardCore.js'

let failures = 0
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`) } catch (err) { failures += 1; console.error(`  ✗ ${name}\n    ${err.message}`) }
}

const E = [
  { uid: 'a', displayName: 'Mwila K.', points: 486, papers: 6, lastPaperAt: 5 },
  { uid: 'b', displayName: 'Natasha B.', points: 409, papers: 5, lastPaperAt: 3 },
  { uid: 'c', displayName: 'Joseph T.', points: 409, papers: 5, lastPaperAt: 9 },
  { uid: 'd', displayName: 'Thandiwe M.', points: 341, papers: 4, lastPaperAt: 1 },
]

test('ranks share a place on equal points, earlier finisher first', () => {
  const rows = rankEntries(E, 'c')
  assert.deepEqual(rows.map((r) => [r.uid, r.rank]), [['a', 1], ['b', 2], ['c', 2], ['d', 4]])
  assert.equal(rows.find((r) => r.uid === 'c').isMe, true)
})

test('podium, the rest of the top ten, and a pinned row from below', () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ uid: `u${i}`, points: 500 - i * 10 }))
  const rows = rankEntries(many, 'u12')
  const { podium, rest, pinned } = splitBoard(rows, { uid: 'u12', points: 380 }, 13)
  assert.equal(podium.length, 3)
  assert.equal(rest.length, 7)
  assert.equal(pinned.uid, 'u12')
  assert.equal(pinned.rank, 13)
  const top = splitBoard(rankEntries(E, 'b'), { uid: 'b', points: 409 }, 2)
  assert.equal(top.pinned, null)
  const outside = splitBoard(rankEntries(E, 'zz'), { uid: 'zz', points: 20, papers: 1 }, 5)
  assert.deepEqual([outside.pinned.rank, outside.pinned.points, outside.pinned.isMe], [5, 20, true])
})

test('the podium draws second, first, third', () => {
  assert.deepEqual(podiumOrder(rankEntries(E).slice(0, 3)).map((r) => r.uid), ['b', 'a', 'c'])
  assert.deepEqual(podiumOrder(rankEntries(E).slice(0, 1)).map((r) => r.uid), ['a'])
})

test('words: papers, points, places, initials', () => {
  assert.equal(papersText(1), '1 paper')
  assert.equal(papersText(6), '6 papers')
  assert.equal(pointsText(88.4), '88 pts')
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd'])
  assert.equal(initialOf('chanda'), 'C')
  assert.equal(initialOf(''), '?')
})

test('the week runs Monday to Sunday in Lusaka', () => {
  const thu = new Date(Date.UTC(2026, 11, 17, 10)) // Thursday 17 Dec 2026
  assert.equal(weekRange(thu), '14 to 20 December')
  assert.equal(weekRange(thu, 1), '7 to 13 December')
  assert.equal(weekRange(new Date(Date.UTC(2026, 11, 30, 10))), '28 December to 3 January')
  // 23:30 UTC on Sunday is already Monday 01:30 in Lusaka: a new week.
  assert.equal(weekRange(new Date(Date.UTC(2026, 11, 20, 23, 30))), '21 to 27 December')
  assert.equal(weekLine({ grade: 7, now: thu }), 'Grade 7 · This week, 14 to 20 December')
  assert.equal(weekLine({ grade: 7, now: thu, lastWeek: true }), 'Grade 7 · Last week, 7 to 13 December. Final scores.')
  assert.equal(endsLine(3), 'Ends Sunday at 23:59 · 3 days left')
  assert.equal(endsLine(1), 'Ends Sunday at 23:59 · 1 day left')
})

test('your week: where you stand and what next, never a guessed place', () => {
  const ranked = rankEntries(E, 'd')
  assert.deepEqual(youCard({ entry: E[3], rank: 4, ranked }), {
    head: 'Your week so far',
    line: 'You are 4th with 341 points',
    next: 'One more paper could take you past Natasha B.',
  })
  assert.equal(youCard({ entry: E[0], rank: 1, ranked }).next, 'You are top of the board. Keep going.')
  assert.equal(youCard({ entry: E[3], rank: null, ranked }).line, 'You have 341 points')
  assert.equal(youCard({}).line, 'You have not finished a paper this week yet.')
  const last = youCard({ lastWeek: true, entry: E[3], rank: 4, winner: E[0] })
  assert.equal(last.line, 'You came 4th with 341 points')
  assert.equal(last.next, 'Mwila K. came 1st. A new week means a fresh start for everyone.')
  const far = youCard({ entry: { uid: 'x', points: 20 }, rank: 9, ranked: rankEntries([{ uid: 'y', points: 300 }]) })
  assert.equal(far.next, 'The learner ahead is 280 points ahead.')
})

test('the Papers card line', () => {
  assert.equal(cardLine({ grade: 7, entry: E[0], rank: 6 }), 'You are 6th in Grade 7 this week')
  assert.equal(cardLine({ grade: 7 }), 'Finish a whole paper in exam mode to join Grade 7 this week')
  assert.equal(cardLine({ grade: 7, entry: { points: 88 } }), 'You have 88 points this week')
})

test('the page re-reads the week at the next Lusaka midnight', () => {
  // 21:59:00 UTC on a Sunday is 23:59:00 in Lusaka: one minute to go.
  assert.equal(msUntilLusakaMidnight(new Date('2026-12-20T21:59:00Z')), 60_000)
  // 22:00:00 UTC is Lusaka midnight exactly: a whole day to the next one.
  assert.equal(msUntilLusakaMidnight(new Date('2026-12-20T22:00:00Z')), 86_400_000)
  assert.equal(msUntilLusakaMidnight('nope'), 86_400_000)
})

test('the points line says exam mode and the whole paper, with no price', () => {
  assert.match(EXAM_POINTS_LINE, /whole paper in exam mode/)
  assert.match(EXAM_POINTS_LINE, /free plan/)
  assert.doesNotMatch(EXAM_POINTS_LINE, /K\d|kwacha|ZMW/i)
})

if (failures) { console.error(`papers board — ${failures} failed`); process.exit(1) }
console.log('papers board — all passed')
