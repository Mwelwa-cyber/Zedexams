/**
 * Tests for src/features/learnerHome/lib/learnerHomeCore.js — the pure
 * decision logic behind the learner home experience. Plain node script:
 * throws on failure (run via `npm run test:learner-home`, auto-picked
 * up by test:all).
 */
import assert from 'node:assert/strict'
import {
  getGreeting,
  firstNameOf,
  greetingNameOf,
  resolveActiveTerm,
  calendarTermInputs,
  termNoteFor,
  topicOpenTarget,
  normalizeTerm,
  pickLearningResume,
  buildRecentActivity,
  activityKey,
  relativeTime,
  buildRecommendations,
  extractWeakTopics,
  extractStrongTopics,
  getExamCountdownState,
  countdownParts,
  daysUntilPaper,
  buildTodaysExamsSummary,
  deriveTopicTerms,
  topicsForTerm,
  countThisWeek,
  timestampMillis,
} from '../src/features/learnerHome/lib/learnerHomeCore.js'
// Namespace import so a retired export can be asserted absent by name.
import * as core from '../src/features/learnerHome/lib/learnerHomeCore.js'
import { isMarkedExam, paperAttemptResults } from '../src/features/learnerHome/lib/paperResultsCore.js'
// The originals two small copies are held to.
import { FREE_NOTE_SECTIONS } from '../src/features/notes/lib/notePreview.js'
import { countsForHistory } from '../src/features/papers/quiz/lib/attemptHistory.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

// ── Greeting ────────────────────────────────────────────────────────
test('greeting is time-aware', () => {
  assert.equal(getGreeting(6), 'Good morning')
  assert.equal(getGreeting(11), 'Good morning')
  assert.equal(getGreeting(12), 'Good afternoon')
  assert.equal(getGreeting(16), 'Good afternoon')
  assert.equal(getGreeting(17), 'Good evening')
  assert.equal(getGreeting(23), 'Good evening')
  assert.equal(getGreeting(3), 'Good evening')
  assert.equal(getGreeting(undefined), 'Good afternoon')
})

test('Home greets a learner by the name they asked for, else the first name', () => {
  assert.equal(greetingNameOf({ preferredName: ' Lee ', displayName: 'Lydia Banda' }), 'Lee')
  assert.equal(greetingNameOf({ preferredName: '', displayName: 'Lydia Banda' }), 'Lydia')
  assert.equal(greetingNameOf(null), '')
})

test('firstNameOf extracts the first name safely', () => {
  assert.equal(firstNameOf('Lydia Mwansa'), 'Lydia')
  assert.equal(firstNameOf('  Chanda  '), 'Chanda')
  assert.equal(firstNameOf(''), '')
  assert.equal(firstNameOf(null), '')
})

// ── Term resolution (spec fallback order) ───────────────────────────
test('term resolution follows school → calendar → holiday → saved → Term 1', () => {
  assert.deepEqual(resolveActiveTerm({ schoolTerm: 2, calendarTerm: 1, savedTerm: 3 }), { term: 2, source: 'school' })
  assert.deepEqual(resolveActiveTerm({ calendarTerm: 3, savedTerm: 1 }), { term: 3, source: 'calendar' })
  assert.deepEqual(resolveActiveTerm({ savedTerm: 2 }), { term: 2, source: 'saved' })
  assert.deepEqual(resolveActiveTerm({}), { term: 1, source: 'default' })
  // invalid values are skipped, not trusted
  assert.deepEqual(resolveActiveTerm({ schoolTerm: 9, calendarTerm: 0, savedTerm: 2 }), { term: 2, source: 'saved' })
})

test('a holiday resolves to the term that closed, never to the Term 1 default', () => {
  // The bug: between terms the calendar reports nothing, so the chain fell
  // through a stale device-local value to Term 1 — January's topics, in
  // August. The holiday rung outranks `savedTerm` for exactly that reason.
  assert.deepEqual(resolveActiveTerm({ holidayTerm: 2 }), { term: 2, source: 'holiday' })
  assert.deepEqual(resolveActiveTerm({ holidayTerm: 2, savedTerm: 1 }), { term: 2, source: 'holiday' })
  // …but a term actually in session still outranks one that has ended.
  assert.deepEqual(resolveActiveTerm({ calendarTerm: 3, holidayTerm: 2 }), { term: 3, source: 'calendar' })
  // A calendar reading of neither kind leaves the old chain untouched.
  assert.deepEqual(resolveActiveTerm({ holidayTerm: null, savedTerm: 3 }), { term: 3, source: 'saved' })
})

test('calendarTermInputs turns one calendar reading into the right rung', () => {
  assert.deepEqual(
    calendarTermInputs({ term: { number: 2 }, phase: 'in-term' }),
    { calendarTerm: 2, holidayTerm: null },
  )
  assert.deepEqual(
    calendarTermInputs({ term: { number: 2 }, phase: 'holiday' }),
    { calendarTerm: null, holidayTerm: 2 },
  )
  // Before the calendar's first term there is nothing to report, and the
  // caller's own Term 1 default is the right answer there.
  assert.deepEqual(calendarTermInputs(null), { calendarTerm: null, holidayTerm: null })
  assert.deepEqual(calendarTermInputs({ phase: 'holiday' }), { calendarTerm: null, holidayTerm: null })
})

test('the term note does not say "keep going" while the school is shut', () => {
  assert.equal(termNoteFor({ term: 1, activeTerm: 2, source: 'holiday' }), 'Term 1 is finished — revise any topic, any time.')
  assert.equal(termNoteFor({ term: 3, activeTerm: 2, source: 'holiday' }), 'Term 3 starts later — but you can read ahead.')
  assert.equal(termNoteFor({ term: 2, activeTerm: 2, source: 'holiday' }), 'Term 2 is finished — the holiday is a good time to revise it.')
  assert.equal(termNoteFor({ term: 2, activeTerm: 2, source: 'calendar' }), 'This term — keep going!')
  assert.equal(termNoteFor({}), '')
})

test('the term about to open says when, once the calendar has told us', () => {
  // The indefinite copy stays for a caller with no calendar reading; the
  // phrase is built by the page from `resolveLearnerCalendar()`, so this
  // module still knows nothing about dates.
  assert.equal(
    termNoteFor({ term: 3, activeTerm: 2, source: 'holiday', opensIn: { termNumber: 3, phrase: 'in 18 days' } }),
    'Term 3 opens in 18 days — you can read ahead.',
  )
  // A reading about a DIFFERENT term must not be borrowed for this one.
  assert.equal(
    termNoteFor({ term: 3, activeTerm: 1, source: 'calendar', opensIn: { termNumber: 2, phrase: 'in 4 days' } }),
    'Term 3 starts later — but you can read ahead.',
  )
  // An empty phrase is not an answer.
  assert.equal(
    termNoteFor({ term: 3, activeTerm: 2, source: 'holiday', opensIn: { termNumber: 3, phrase: '' } }),
    'Term 3 starts later — but you can read ahead.',
  )
})

test('the January rollover: Term 1 is opening, not finished', () => {
  // In the holiday after Third Term the resolved term is 3 and the next term
  // is Term 1 of the following year. Term numbers only order WITHIN a year, so
  // the plain `1 < 3` comparison declared Term 1 finished on 5 January — six
  // days before it opened. Where the calendar has named the next term, it
  // outranks the arithmetic.
  assert.equal(
    termNoteFor({ term: 1, activeTerm: 3, source: 'holiday', opensIn: { termNumber: 1, phrase: 'in 6 days' } }),
    'Term 1 opens in 6 days — you can read ahead.',
  )
  // The other tabs in that same holiday are unaffected.
  assert.equal(
    termNoteFor({ term: 2, activeTerm: 3, source: 'holiday', opensIn: { termNumber: 1, phrase: 'in 6 days' } }),
    'Term 2 is finished — revise any topic, any time.',
  )
  assert.equal(
    termNoteFor({ term: 3, activeTerm: 3, source: 'holiday', opensIn: { termNumber: 1, phrase: 'in 6 days' } }),
    'Term 3 is finished — the holiday is a good time to revise it.',
  )
})

// ── What a topic row opens ──────────────────────────────────────────
test('a topic with no published note has no destination at all', () => {
  assert.deepEqual(
    topicOpenTarget({ name: 'Fractions', noteTarget: { id: 'n1' } }),
    { kind: 'note', id: 'n1', path: '/notes/n1' },
  )
  // The row asks this before deciding whether to be a button, so `null`
  // here is what stops the dead tap. A quiz is deliberately NOT a
  // fallback — the subject page has no quiz surface by design.
  assert.equal(topicOpenTarget({ name: 'Fractions', noteTarget: null, quizCount: 3, hasQuiz: true }), null)
  assert.equal(topicOpenTarget({ noteTarget: {} }), null)
  assert.equal(topicOpenTarget(null), null)
})

test('normalizeTerm handles Firestore string variants', () => {
  assert.equal(normalizeTerm('Term 2'), 2)
  assert.equal(normalizeTerm('1'), 1)
  assert.equal(normalizeTerm(3), 3)
  assert.equal(normalizeTerm('term3'), 3)
  assert.equal(normalizeTerm(''), null)
  assert.equal(normalizeTerm(null), null)
  assert.equal(normalizeTerm(7), null)
})

// ── Resume selection ────────────────────────────────────────────────
test('resume picks by priority: the note beats the lesson', () => {
  const picked = pickLearningResume([
    { kind: 'lesson', id: 'l1', grade: '7', percent: 30, openedAt: 900 },
    { kind: 'note', id: 'n1', grade: '7', percent: 40, openedAt: 100 },
  ], { grade: '7' })
  assert.equal(picked.id, 'n1')
})

test('resume NEVER returns a quiz — "Continue where you left off" resumes reading', () => {
  // The bug this pins: an in-progress quiz session outranked every note,
  // so a learner who had not deliberately opened one was told they were
  // in the middle of "5.5 Metals and Non-metals — Practice Quiz". The
  // prototype's card is a note; quizzes have their own front door.
  const picked = pickLearningResume([
    { kind: 'note', id: 'n1', title: 'Notes', grade: '7', percent: 40, openedAt: 200 },
    { kind: 'quiz', id: 'q1', title: 'Quiz', grade: '7', percent: 10, openedAt: 900 },
  ], { grade: '7' })
  assert.equal(picked.id, 'n1')
  // …and with nothing but a quiz on file, the card shows its empty state
  // rather than resuming into one.
  assert.equal(pickLearningResume([
    { kind: 'quiz', id: 'q1', grade: '7', percent: 10, openedAt: 900 },
  ], { grade: '7' }), null)
  // Assignments are excluded for the same reason — nothing can assign.
  assert.equal(pickLearningResume([
    { kind: 'assignment', id: 'a1', grade: '7', percent: 10, openedAt: 900 },
  ], { grade: '7' }), null)
})

test('resume skips completed, wrong-grade and unpublished items', () => {
  const picked = pickLearningResume([
    { kind: 'lesson', id: 'l1', grade: '7', status: 'completed', openedAt: 500 },
    { kind: 'lesson', id: 'l2', grade: '5', percent: 10, openedAt: 400 },
    { kind: 'note', id: 'n1', grade: '7', percent: 100, openedAt: 300 },
    { kind: 'note', id: 'n2', grade: '7', percent: 20, openedAt: 200, unpublished: true },
    { kind: 'note', id: 'n3', grade: '7', percent: 20, openedAt: 100 },
  ], { grade: '7' })
  assert.equal(picked.id, 'n3')
})

test('resume refuses a bare open: a note at 0% is not "where you left off"', () => {
  // Reported 2026-12-12: "5.4 The Solar System" showed on a learner who had
  // never read it. Opening writes in-progress at 0% before anything is read.
  assert.equal(pickLearningResume([
    { kind: 'note', id: 'solar', grade: '7', percent: 0, status: 'in-progress', openedAt: 900 },
  ], { grade: '7' }), null)
  // …and the real thread wins over the idle tap, whichever is more recent.
  const picked = pickLearningResume([
    { kind: 'note', id: 'tapped', grade: '7', percent: 0, openedAt: 900 },
    { kind: 'note', id: 'read', grade: '7', percent: 45, openedAt: 100 },
  ], { grade: '7' })
  assert.equal(picked.id, 'read')
})

test('resume refuses an empty note, but keeps recommendations', () => {
  assert.equal(pickLearningResume([
    { kind: 'note', id: 'stub', grade: '7', percent: 60, empty: true, openedAt: 900 },
  ], { grade: '7' }), null)
  // A recommendation is a suggestion, not a resume: no progress needed.
  assert.equal(pickLearningResume([
    { kind: 'recommended', id: 'next', grade: '7', percent: 0 },
  ], { grade: '7' }).id, 'next')
})

test('resume lets a month-old thread go, only when a clock is supplied', () => {
  const now = 1_000_000_000_000
  const old = { kind: 'note', id: 'old', grade: '7', percent: 50, openedAt: now - 31 * 86400000 }
  const fresh = { kind: 'note', id: 'fresh', grade: '7', percent: 50, openedAt: now - 2 * 86400000 }
  assert.equal(pickLearningResume([old], { grade: '7', now }), null)
  assert.equal(pickLearningResume([old, fresh], { grade: '7', now }).id, 'fresh')
  // No clock → deterministic, age is not judged.
  assert.equal(pickLearningResume([old], { grade: '7' }).id, 'old')
})

test('noteHasReadableContent reads each format\'s own body field', () => {
  const has = core.noteHasReadableContent
  assert.equal(has({ noteFormat: 'rich_text', content: '<p> </p>' }), false)
  assert.equal(has({ noteFormat: 'rich_text', content: '<p>Planets orbit the Sun.</p>' }), true)
  assert.equal(has({ noteFormat: 'rich_text', content: '<p></p><p>&nbsp;</p>' }), true) // entity text is visible text; blank-by-markup only
  assert.equal(has({ noteFormat: 'rich_text', content: '<p><img src="x.png"></p>' }), true)
  assert.equal(has({ noteFormat: 'rich_text', content: 'Plain words' }), true)
  assert.equal(has({ noteFormat: 'study', blocks: [] }), false)
  assert.equal(has({ noteFormat: 'study', blocks: [{ type: 'text' }] }), true)
  assert.equal(has({ noteFormat: 'file', fileUrl: null }), false)
  assert.equal(has({ noteFormat: 'file', fileUrl: 'https://x/y.pdf' }), true)
  assert.equal(has({ noteFormat: 'visual_slides', deck: null }), false)
  assert.equal(has({ noteFormat: 'mystery', foo: 1 }), true) // unknown ≠ empty
  assert.equal(has(null), false)
})

// ── Start here / Up next ────────────────────────────────────────────
const note = (id, title) => ({ id, title, noteFormat: 'rich_text', content: `<p>${title}</p>` })
const topic = (position, name, extra = {}) => ({
  name, position, status: 'available', noteRead: false, attemptedQuizCount: 0, bestScore: null,
  noteTarget: note(`n-${position}-${name}`, `${position}. ${name}`), ...extra,
})

test('start here: a fresh learner gets the first topic of the first subject with content', () => {
  const picked = core.pickStartHere([
    { id: 'english', label: 'English', topics: [topic(1, 'Nouns', { noteTarget: null })] },
    { id: 'science', label: 'Integrated Science', topics: [topic(1, 'Cells'), topic(2, 'Plants')] },
  ])
  assert.equal(picked.subjectId, 'science')
  assert.equal(picked.title, '1. Cells')
  assert.equal(picked.reason, 'first')
  assert.equal(picked.position, 1)
  assert.equal(picked.total, 2)
})

test('start here never points at an empty note, a read note, or a quizzed topic', () => {
  const picked = core.pickStartHere([{ id: 'science', label: 'Science', topics: [
    topic(1, 'Empty', { noteTarget: { id: 'stub', noteFormat: 'rich_text', content: '<p></p>' } }),
    topic(2, 'Read', { status: 'completed', noteRead: true }),
    topic(3, 'Quizzed', { status: 'in-progress', attemptedQuizCount: 1, bestScore: 40 }),
    topic(4, 'Solar System'),
  ] }])
  assert.equal(picked.topicName, 'Solar System')
  // A done topic sits before it, so this is "Up next", not "Start here".
  assert.equal(picked.reason, 'next')
})

test('start here: an opened-but-unread note is still a start, not a resume', () => {
  const picked = core.pickStartHere([{ id: 's', label: 'S', topics: [
    topic(1, 'Tapped', { status: 'in-progress', noteOpened: true }),
  ] }])
  assert.equal(picked.topicName, 'Tapped')
})

test('start here follows the subject the learner is working in, most recent first', () => {
  const picked = core.pickStartHere([
    { id: 'maths', label: 'Maths', lastActivityAt: 0, topics: [topic(1, 'Sets')] },
    { id: 'english', label: 'English', lastActivityAt: 100, topics: [
      topic(1, 'Nouns', { status: 'completed', noteRead: true }), topic(2, 'Verbs')] },
    { id: 'science', label: 'Science', lastActivityAt: 900, topics: [
      topic(1, 'Cells', { status: 'completed', noteRead: true }), topic(2, 'Plants')] },
  ])
  assert.equal(picked.subjectId, 'science')
  assert.equal(picked.topicName, 'Plants')
  assert.equal(picked.reason, 'next')
})

test('start here falls through a finished subject and returns null with nothing readable', () => {
  const picked = core.pickStartHere([
    { id: 'science', label: 'Science', lastActivityAt: 900, topics: [topic(1, 'Cells', { status: 'completed', noteRead: true })] },
    { id: 'maths', label: 'Maths', topics: [topic(1, 'Sets')] },
  ])
  assert.equal(picked.subjectId, 'maths')
  assert.equal(core.pickStartHere([{ id: 'x', label: 'X', topics: [topic(1, 'A', { noteTarget: null })] }]), null)
  assert.equal(core.pickStartHere([]), null)
  assert.equal(core.pickStartHere(null), null)
})

test('resume returns null with no eligible candidates', () => {
  assert.equal(pickLearningResume([], { grade: '7' }), null)
  assert.equal(pickLearningResume([{ kind: 'note', id: 'x', grade: '4', percent: 5 }], { grade: '7' }), null)
})

test('resume prefers most recently opened within same kind', () => {
  const picked = pickLearningResume([
    { kind: 'note', id: 'old', grade: '7', percent: 10, openedAt: 100 },
    { kind: 'note', id: 'new', grade: '7', percent: 10, openedAt: 900 },
  ], { grade: '7' })
  assert.equal(picked.id, 'new')
})

// ── Recent activity dedup ───────────────────────────────────────────
test('activity dedupes by type+sourceId+attemptId+timestamp', () => {
  const items = [
    { type: 'quiz_completed', sourceId: 'q1', attemptId: 'a1', completedAt: 1000, title: 'Quiz A' },
    { type: 'quiz_completed', sourceId: 'q1', attemptId: 'a1', completedAt: 1000, title: 'Quiz A (dup)' },
    { type: 'quiz_completed', sourceId: 'q1', attemptId: 'a2', completedAt: 2000, title: 'Quiz A again' },
    { type: 'note_opened', sourceId: 'n1', completedAt: 1500, title: 'Notes' },
  ]
  const out = buildRecentActivity(items, { limit: 3 })
  assert.equal(out.length, 3)
  assert.deepEqual(out.map((i) => i.attemptId || i.sourceId), ['a2', 'n1', 'a1'])
})

test('activity sorts newest first and caps at limit', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ type: 't', sourceId: `s${i}`, completedAt: i }))
  const out = buildRecentActivity(items, { limit: 3 })
  assert.deepEqual(out.map((i) => i.sourceId), ['s9', 's8', 's7'])
})

test('activityKey is stable', () => {
  assert.equal(
    activityKey({ type: 'a', sourceId: 'b', attemptId: 'c', completedAt: 5 }),
    activityKey({ type: 'a', sourceId: 'b', attemptId: 'c', completedAt: 5 }),
  )
})

test('relativeTime buckets', () => {
  const now = 10_000_000_000
  assert.equal(relativeTime(now - 30_000, now), 'Just now')
  assert.equal(relativeTime(now - 5 * 60_000, now), '5 min ago')
  assert.equal(relativeTime(now - 2 * 3_600_000, now), '2 hours ago')
  assert.equal(relativeTime(now - 25 * 3_600_000, now), 'Yesterday')
  assert.equal(relativeTime(now - 3 * 86_400_000, now), '3 days ago')
  assert.equal(relativeTime(null, now), '')
})

// ── Subject completion weighting ────────────────────────────────────
test('the clamped completion formula is gone, and stays gone', () => {
  // `computeSubjectCompletion` folded notes read with `Math.min(distinct
  // topicScores keys, catalogue topics)`, which reported a subject finished on
  // six unrecognised free-text labels — the Home Economics 100% with nothing
  // published in it. Subject progress has one implementation now
  // (`lib/subjectProgressCore.js`, covered by `npm run test:subject-progress`)
  // and a second one reappearing here is the fork this asserts against.
  assert.equal(core.computeSubjectCompletion, undefined)
})

// ── Weak topics + recommendations ───────────────────────────────────
test('extractWeakTopics aggregates topicScores below 60%', () => {
  const results = [
    { subject: 'mathematics', grade: '7', topicScores: { Fractions: { correct: 1, total: 4 } } },
    { subject: 'mathematics', grade: '7', topicScores: { Fractions: { correct: 1, total: 4 }, Algebra: { correct: 4, total: 4 } } },
  ]
  const weak = extractWeakTopics(results)
  assert.equal(weak.length, 1)
  assert.equal(weak[0].topic, 'Fractions')
  assert.equal(Math.round(weak[0].percent), 25)
})

test('extractWeakTopics ignores thin evidence', () => {
  const weak = extractWeakTopics([{ subject: 's', topicScores: { X: { correct: 0, total: 2 } } }], { minAttempted: 4 })
  assert.equal(weak.length, 0)
})

test('extractStrongTopics lists topics at 80% or more, best first, without General', () => {
  const results = [
    { subject: 'english', topicScores: { Spelling: { correct: 9, total: 10 }, General: { correct: 10, total: 10 } } },
    { subject: 'english', topicScores: { Reading: { correct: 8, total: 10 }, Grammar: { correct: 7, total: 10 } } },
    { subject: 'english', topicScores: { Poems: { correct: 3, total: 3 } } }, // thin evidence
  ]
  const strong = extractStrongTopics(results)
  assert.deepEqual(strong.map((t) => t.topic), ['Spelling', 'Reading'])
  assert.equal(Math.round(strong[0].percent), 90)
  assert.equal(extractStrongTopics(results, { limit: 1 }).length, 1)
  assert.deepEqual(extractStrongTopics([]), [])
})

test('recommendations carry reasons and skip wrong grade / completed / dupes', () => {
  const recs = buildRecommendations({
    grade: '7',
    weakTopics: [
      { subject: 'mathematics', subjectLabel: 'Mathematics', grade: '7', topic: 'Fractions', topicLabel: 'Fractions', percent: 40 },
      { subject: 'english', grade: '5', topic: 'Verbs', percent: 30 }, // wrong grade → dropped
    ],
    resumeCandidates: [
      { kind: 'note', id: 'n1', title: 'Digestion notes', subject: 'science', grade: '7', status: 'in-progress' },
      { kind: 'note', id: 'n2', title: 'Done notes', subject: 'science', grade: '7', status: 'completed' },
    ],
    nextTermItems: [{ kind: 'note', id: 'n3', title: 'Next note', subject: 'science', grade: '7' }],
  }, { limit: 3 })
  assert.equal(recs.length, 3)
  assert.ok(recs.every((r) => typeof r.reason === 'string' && r.reason.length > 0))
  assert.ok(recs.every((r) => String(r.grade) === '7'))
  assert.equal(recs[0].title, 'Improve in Fractions')
})

test('recommendations dedupe by id', () => {
  const recs = buildRecommendations({
    nextTermItems: [
      { kind: 'note', id: 'n1', title: 'A' },
      { kind: 'note', id: 'n1', title: 'A again' },
    ],
  })
  assert.equal(recs.length, 1)
})

// ── Countdown state machine ─────────────────────────────────────────
const S = (startsAt, endsAt, label) => ({ startsAt, endsAt, label })

test('countdown: upcoming → in_progress → next → completed', () => {
  const sessions = [S(1000, 2000, 'English P1'), S(3000, 4000, 'Maths P1')]
  assert.equal(getExamCountdownState(sessions, 500).phase, 'upcoming')
  assert.equal(getExamCountdownState(sessions, 500).session.label, 'English P1')
  assert.equal(getExamCountdownState(sessions, 500).msRemaining, 500)
  assert.equal(getExamCountdownState(sessions, 1500).phase, 'in_progress')
  // Calendar days in Lusaka: a 09:00 paper is "tomorrow" all of the day before.
  const paper = Date.parse('2026-10-26T09:00:00+02:00')
  assert.equal(daysUntilPaper(paper, Date.parse('2026-10-25T10:00:00+02:00')), 1)
  assert.equal(daysUntilPaper(paper, Date.parse('2026-10-25T00:30:00+02:00')), 1)
  assert.equal(daysUntilPaper(paper, Date.parse('2026-10-26T00:30:00+02:00')), 0)
  assert.equal(daysUntilPaper(paper, Date.parse('2026-10-24T23:00:00+02:00')), 2)
  const afterFirst = getExamCountdownState(sessions, 2500)
  assert.equal(afterFirst.phase, 'upcoming')
  assert.equal(afterFirst.session.label, 'Maths P1')
  assert.equal(getExamCountdownState(sessions, 9000).phase, 'completed')
})

test('exam estimate: same day next year once the published exams are over', () => {
  const start = '2026-10-26T08:00:00+02:00'
  const mid = Date.parse('2026-12-17T08:00:00+02:00')
  const est = core.estimateNextExam(start, mid)
  assert.equal(est.date.toISOString(), '2027-10-26T06:00:00.000Z')
  assert.equal(est.days, 313) // the mockup's own number, from 17 December
  // Before the published start there is a real date: no estimate.
  assert.equal(core.estimateNextExam(start, Date.parse('2026-09-01T00:00:00Z')), null)
  // Two years on, it rolls forward again; nonsense gives nothing.
  assert.equal(core.estimateNextExam(start, Date.parse('2027-11-01T00:00:00Z')).date.getUTCFullYear(), 2028)
  assert.equal(core.estimateNextExam(null, mid), null)
  assert.equal(core.estimateNextExam('not a date', mid), null)
})

test('countdown handles missing data gracefully', () => {
  assert.equal(getExamCountdownState([], 100).phase, 'none')
  assert.equal(getExamCountdownState(null, 100).phase, 'none')
  assert.equal(getExamCountdownState([{ label: 'bad' }], 100).phase, 'none')
})

test('countdownParts breaks down remaining time', () => {
  const ms = ((23 * 24 + 14) * 60 + 32) * 60_000 + 48_000
  assert.deepEqual(countdownParts(ms), { days: 23, hours: 14, minutes: 32, seconds: 48 })
  assert.deepEqual(countdownParts(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 })
})

// ── Today's exams summary ───────────────────────────────────────────
test("today's exams: counts, next pick, resume beats fresh start", () => {
  const exams = [
    { examId: 'e1', subject: 'mathematics' },
    { examId: 'e2', subject: 'english' },
    { examId: 'e3', subject: 'science' },
  ]
  const locks = {
    mathematics: { status: 'submitted' },
    english: { status: 'in_progress' },
  }
  const s = buildTodaysExamsSummary(exams, locks)
  assert.equal(s.total, 3)
  assert.equal(s.completed, 1)
  assert.equal(s.next.examId, 'e2') // resume in-progress first
  assert.equal(s.next.resume, true)
})

test("today's exams: empty and all-done states", () => {
  assert.equal(buildTodaysExamsSummary([], {}).hasExams, false)
  const done = buildTodaysExamsSummary([{ examId: 'e1', subject: 'm' }], { m: { status: 'submitted' } })
  assert.equal(done.allDone, true)
  assert.equal(done.next, null)
})

// ── Topic ↔ term derivation ─────────────────────────────────────────
test('deriveTopicTerms votes by quiz term tags', () => {
  const map = deriveTopicTerms([
    { topic: 'The Human Body', term: 'Term 1' },
    { topic: 'The Human Body', term: '1' },
    { topic: 'The Human Body', term: 2 },
    { topic: 'Nutrition', term: 2 },
    { topic: 'NoTerm' },
  ])
  assert.equal(map.get('The Human Body'), 1)
  assert.equal(map.get('Nutrition'), 2)
  assert.equal(map.has('NoTerm'), false)
})

test('topicsForTerm shows full syllabus when no term data exists', () => {
  const topics = ['A', 'B', 'C']
  assert.deepEqual(topicsForTerm(topics, new Map(), 2), topics)
})

test('topicsForTerm filters tagged topics, keeps unsignalled ones', () => {
  const map = new Map([['A', 1], ['B', 2]])
  assert.deepEqual(topicsForTerm(['A', 'B', 'C'], map, 1), ['A', 'C'])
  assert.deepEqual(topicsForTerm(['A', 'B', 'C'], map, 2), ['B', 'C'])
})

// ── Mock papers are not pooled with ECZ papers (spec §7) ────────────────
//
// A PRISCA or school mock is written to a different standard from the ECZ
// examination it imitates, so answers on one are not evidence about the other.
// The rule itself lives in src/utils/paperProvenance.js and is tested there;
// these three assert that this aggregation actually applies it — and, just as
// important, that the ordinary practice quiz (which carries no provenance at
// all) is untouched.

const weakOnMock = {
  subject: 'science', grade: '7', paperSource: 'prisca', paperIsOfficial: false,
  topicScores: { Electricity: { correct: 0, total: 10 } },
}
const strongOnEcz = {
  subject: 'science', grade: '7', paperSource: 'ecz', paperIsOfficial: true,
  topicScores: { Electricity: { correct: 9, total: 10 } },
}

test('a topic a learner only fails on a MOCK is not reported as a weakness', () => {
  assert.deepEqual(extractWeakTopics([weakOnMock, strongOnEcz]), [])
})

test('the mock filter is load-bearing — the same data reports it when disabled', () => {
  // Without this, the assertion above would keep passing if the filter ever
  // became a no-op that dropped everything.
  const weak = extractWeakTopics([weakOnMock, strongOnEcz], { excludeMocks: false })
  assert.equal(weak.length, 1)
  assert.equal(weak[0].topic, 'Electricity')
})

test('a plain practice-quiz result (no provenance at all) still counts', () => {
  const weak = extractWeakTopics([{
    subject: 'science', grade: '7', topicScores: { Forces: { correct: 1, total: 8 } },
  }])
  assert.equal(weak.length, 1)
  assert.equal(weak[0].topic, 'Forces')
})

test('countThisWeek counts only rows dated within the last 7 days', () => {
  const now = Date.UTC(2026, 7, 17)
  const day = 24 * 60 * 60 * 1000
  const rows = [
    { completedAt: { seconds: (now - 1 * day) / 1000 } },        // Firestore shape, 1d ago
    { completedAt: { toMillis: () => now - 6 * day } },          // Timestamp shape, 6d ago
    { completedAt: new Date(now - 8 * day).toISOString() },      // too old
    { completedAt: null },                                        // undated never counts
    {},
  ]
  assert.equal(countThisWeek(rows, 'completedAt', now), 2)
  assert.equal(countThisWeek([], 'completedAt', now), 0)
  assert.equal(countThisWeek(null, 'completedAt', now), 0)
  assert.equal(timestampMillis('not a date'), null)
})

// ── Holiday revision ────────────────────────────────────────────────
{
  const { buildHolidayRevision } = core
  const { resolveLearnerCalendar } = await import('../src/utils/learnerCalendar.js')
  const note = (id, title) => ({ id, title, content: '<p>Some text</p>' })
  const topic = (name, status, extra = {}) => ({
    name, status, hasMaterial: true, noteRead: status === 'completed', noteTarget: note(`n-${name}`, name), ...extra,
  })
  // The REAL calendar on real dates: the rule must switch on with the school
  // calendar, not with a hand-written `phase`.
  const holiday = resolveLearnerCalendar(new Date('2026-12-13T10:00:00+02:00'))
  const inTerm = resolveLearnerCalendar(new Date('2026-06-10T10:00:00+02:00'))
  const subjects = [
    { id: 'mathematics', label: 'Mathematics', topics: [
      topic('Fractions', 'completed'), topic('Ratio', 'in-progress'), topic('Sets', 'available'),
    ] },
    { id: 'science', label: 'Integrated Science', topics: [
      topic('Forces', 'available'), topic('Light', 'available', { noteTarget: null, hasMaterial: false }),
    ] },
  ]
  const weak = [{ subject: 'english', subjectLabel: 'English', topic: 'Tenses', percent: 41.6 }]

  test('13 December 2026 is a holiday on the real calendar, and 10 June is not', () => {
    assert.equal(holiday.phase, 'holiday')
    assert.equal(inTerm.phase, 'in-term')
  })

  test('no holiday plan in term time', () => {
    assert.equal(buildHolidayRevision({ calendar: inTerm, term: 2, subjects, weakTopics: weak }), null)
    assert.equal(buildHolidayRevision({ calendar: null, term: 3, subjects, weakTopics: weak }), null)
    assert.equal(buildHolidayRevision({ calendar: holiday, term: null, subjects, weakTopics: weak }), null)
  })

  test('a holiday plan: weak topic, then unfinished, then unread — one per subject first', () => {
    const plan = buildHolidayRevision({ calendar: holiday, term: 3, subjects, weakTopics: weak })
    assert.equal(plan.term, 3)
    assert.equal(plan.nextTerm, 1)
    assert.equal(plan.daysUntilOpen, holiday.nextTerm.daysUntilOpen)
    assert.ok(plan.daysUntilOpen > 0)
    assert.equal(plan.total, 4) // the topic with nothing to do is not counted
    assert.equal(plan.done, 1)
    assert.equal(plan.allDone, false)
    assert.deepEqual(plan.items, [
      { kind: 'weak', title: 'Tenses', subjectLabel: 'English', subjectId: 'english', percent: 42, term: null, to: '/take-quiz?subject=english&topic=tenses' },
      { kind: 'finish', title: 'Ratio', subjectLabel: 'Mathematics', subjectId: 'mathematics', term: 3, to: '/notes/n-Ratio' },
      { kind: 'read', title: 'Forces', subjectLabel: 'Integrated Science', subjectId: 'science', term: 3, to: '/notes/n-Forces' },
    ])
  })

  test('a quiz score is said kindly, and the number in it stays the real one', () => {
    const { quizScoreSaid } = core
    assert.equal(quizScoreSaid(0), 'Get your first marks')
    assert.equal(quizScoreSaid(13), '13% so far, keep going')
    assert.equal(quizScoreSaid(42), '42%, nearly halfway')
    assert.equal(quizScoreSaid(50), '50%, halfway there')
    assert.equal(quizScoreSaid(58.4), '58%, more than halfway')
    assert.equal(quizScoreSaid(undefined), 'Get your first marks')
  })

  test('a weak topic carries its own term and its own quiz link, not the card’s', () => {
    const plan = buildHolidayRevision({
      calendar: holiday, term: 3, subjects: [],
      weakTopics: [{ ...weak[0], term: 1, practice: { path: '/take-quiz?subject=english&topic=tenses-1' } }],
    })
    assert.equal(plan.items[0].term, 1)
    assert.equal(plan.items[0].to, '/take-quiz?subject=english&topic=tenses-1')
  })

  test('a learner who has not started gets no revision list', () => {
    assert.equal(buildHolidayRevision({ calendar: holiday, term: 3, subjects, weakTopics: [], hasHistory: false }), null)
  })

  test('a note read as far as a free plan opens is not offered again', () => {
    const plan = buildHolidayRevision({ calendar: holiday, term: 3, subjects, weakTopics: [], skipNoteIds: new Set(['n-Ratio']) })
    assert.ok(!plan.items.some((i) => i.to === '/notes/n-Ratio'))
  })

  test('what Today’s plan already offers is left out, and the next thing takes its place', () => {
    const inPlan = { noteId: 'n-Ratio', topics: [{ topic: 'tenses', subject: 'English' }] }
    const plan = buildHolidayRevision({ calendar: holiday, term: 3, subjects, weakTopics: weak, inPlan })
    assert.deepEqual(plan.items.map((i) => `${i.kind}:${i.title}`), ['read:Sets', 'read:Forces'])
    // The same topic name in another subject is a different topic.
    const other = buildHolidayRevision({ calendar: holiday, term: 3, subjects, weakTopics: weak, inPlan: { topics: [{ topic: 'Tenses', subject: 'Mathematics' }] } })
    assert.equal(other.items[0].title, 'Tenses')
  })

  test('when the plan holds the only thing left, the list keeps it rather than going empty', () => {
    const plan = buildHolidayRevision({
      calendar: holiday, term: 3, subjects: [], weakTopics: weak, inPlan: { topics: [{ topic: 'Tenses', subject: 'english' }] },
    })
    assert.deepEqual(plan.items.map((i) => i.title), ['Tenses'])
    assert.equal(plan.allDone, false)
  })

  test('one subject only: the list still fills to three, in order', () => {
    const plan = buildHolidayRevision({ calendar: holiday, term: 3, subjects: [subjects[0]], weakTopics: [] })
    assert.deepEqual(plan.items.map((i) => `${i.kind}:${i.title}`), ['finish:Ratio', 'read:Sets'])
  })

  test('never more than three items; "General" and empty notes are left out', () => {
    const many = [{ id: 'm', label: 'Mathematics', topics: [
      topic('A', 'available'), topic('B', 'available'), topic('C', 'available'), topic('D', 'available'),
      topic('Empty', 'available', { noteTarget: { id: 'e', title: 'Empty', content: '' } }),
    ] }]
    const plan = buildHolidayRevision({
      calendar: holiday, term: 3, subjects: many,
      weakTopics: [{ subject: 'm', subjectLabel: 'Mathematics', topic: 'General', percent: 10 }],
    })
    assert.deepEqual(plan.items.map((i) => i.title), ['A', 'B', 'C'])
  })

  test('everything finished: a plan with no items that says so', () => {
    const done = [{ id: 'm', label: 'Mathematics', topics: [topic('A', 'completed'), topic('B', 'completed')] }]
    const plan = buildHolidayRevision({ calendar: holiday, term: 3, subjects: done, weakTopics: [] })
    assert.equal(plan.allDone, true)
    assert.deepEqual(plan.items, [])
    assert.equal(plan.done, 2)
  })

  test('nothing known at all: no plan rather than an empty card', () => {
    assert.equal(buildHolidayRevision({ calendar: holiday, term: 3, subjects: [], weakTopics: [] }), null)
    const bare = [{ id: 'm', label: 'Mathematics', topics: [topic('A', 'available', { noteTarget: null, hasMaterial: false })] }]
    assert.equal(buildHolidayRevision({ calendar: holiday, term: 3, subjects: bare, weakTopics: [] }), null)
  })
}

test('My subjects counts the term about to open in the holiday, the running term otherwise', () => {
  // Owner's choice, 2026-12-20: in the holiday after Term 3, Home's subject
  // cards count Term 1, so they match Notes instead of the closed term.
  const holiday = core.resolveActiveTerm({ holidayTerm: 3 })
  assert.equal(core.subjectsTermFor(holiday, { nextTerm: { termNumber: 1 } }), 1)
  // No next term named (end of the calendar's data): keep the closed term.
  assert.equal(core.subjectsTermFor(holiday, { nextTerm: null }), 3)
  assert.equal(core.subjectsTermFor(holiday, null), 3)
  // Term time and every other source: the running term, whatever is next.
  const inTerm = core.resolveActiveTerm({ calendarTerm: 2 })
  assert.equal(core.subjectsTermFor(inTerm, { nextTerm: { termNumber: 3 } }), 2)
  assert.equal(core.subjectsTermFor(core.resolveActiveTerm({ savedTerm: 2 }), { nextTerm: { termNumber: 1 } }), 2)
})

test('a topic answered in quizzes that store the subject differently is one topic', () => {
  const results = [
    { subject: 'Social Studies', quizId: 'q1', topicScores: { Elections: { correct: 1, total: 4 } } },
    { subject: 'social-studies', quizId: 'q2', topicScores: { Elections: { correct: 1, total: 4 } } },
  ]
  const all = core.topicScoreTotals(results)
  assert.equal(all.length, 1)
  assert.equal(all[0].subject, 'Social Studies')
  assert.equal(all[0].total, 8)
  assert.equal(core.extractWeakTopics(results).length, 1)
})

// ── Free part of a note ─────────────────────────────────────────────
test('freePartDone: a free learner who reached the last open section', () => {
  assert.equal(core.FREE_NOTE_SECTIONS, FREE_NOTE_SECTIONS)
  assert.equal(core.freePartDone({ step: 2, maxStep: 7 }), true)
  assert.equal(core.freePartDone({ step: 1, maxStep: 7 }), false)
  // A note the free plan opens whole is finished by finishing it.
  assert.equal(core.freePartDone({ step: 2, maxStep: 2 }), false)
  assert.equal(core.freePartDone({ step: 7, maxStep: 7, status: 'completed' }), false)
  assert.equal(core.freePartDone(null), false)
})

test('a note whose free part is done is not the one to continue or start', () => {
  const candidates = [
    { kind: 'note', id: 'a', status: 'active', title: 'A', grade: '7', percent: 30, openedAt: 2, freePartDone: true },
    { kind: 'note', id: 'b', status: 'active', title: 'B', grade: '7', percent: 10, openedAt: 1 },
  ]
  assert.equal(pickLearningResume(candidates, { grade: '7', now: 10 })?.id, 'b')
  const topic = (id) => ({ title: id, state: 'available', noteTarget: { id, title: id, noteFormat: 'rich' } })
  const subjects = [{ id: 'english', label: 'English', topics: [topic('n1'), topic('n2')] }]
  assert.equal(core.pickStartHere(subjects)?.id, 'n1')
  assert.equal(core.pickStartHere(subjects, { skipNoteIds: new Set(['n1']) })?.id, 'n2')
})

// ── Topic scores ────────────────────────────────────────────────────
test('one topic is one row, with or without its section number', () => {
  const weak = extractWeakTopics([
    { subject: 'Integrated Science', topicScores: { '3.2 The Digestive System': { correct: 2, total: 8 } }, completedAt: 2 },
    { subject: 'science', topicScores: { 'The Digestive System': { correct: 1, total: 4 } }, completedAt: 1 },
  ])
  assert.equal(weak.length, 1)
  assert.equal(weak[0].topic, 'The Digestive System')
  assert.equal(weak[0].total, 12)
})

test('a topic is judged on its newest questions, so getting better shows', () => {
  const old = { subject: 'English', topicScores: { Tenses: { correct: 1, total: 20 } }, completedAt: Date.parse('2026-05-01') }
  const recent = { subject: 'English', topicScores: { Tenses: { correct: 18, total: 20 } }, completedAt: Date.parse('2026-12-01') }
  assert.deepEqual(extractWeakTopics([old, recent]), [])
  assert.equal(core.topicScoreTotals([old, recent])[0].total, core.RECENT_TOPIC_QUESTIONS)
  // Until there are enough newer questions the older ones still count.
  const few = { ...recent, topicScores: { Tenses: { correct: 5, total: 5 } } }
  assert.equal(core.topicScoreTotals([few, old])[0].total, 25)
})

// ── Marked past-paper exams ─────────────────────────────────────────
test('a marked exam counts as a paper result, by the Papers list’s own rule', () => {
  const real = [{ right: 3 }]
  const attempts = [
    { id: 'ok', status: 'submitted', score: { percent: 64 }, submittedAtMs: 20, paperTitle: 'Maths 2025', subject: 'Mathematics' },
    { id: 'ok', status: 'submitted', score: { percent: 64 }, submittedAtMs: 20 }, // same attempt twice
    { id: 'late', status: 'expired', score: { percent: 30 }, bySection: real, startedAtMs: 30 },
    { id: 'closed', status: 'expired', score: { percent: 0 }, bySection: [] },
    { id: 'practice', mode: 'practice', status: 'submitted', score: { percent: 90 } },
    { id: 'live', status: 'in_progress', score: { percent: 0 } },
    { id: 'unmarked', status: 'submitted' },
  ]
  for (const a of attempts) assert.equal(isMarkedExam(a), countsForHistory(a), a.id)
  const rows = paperAttemptResults(attempts)
  assert.deepEqual(rows.map((r) => [r.id, r.quizType, r.percentage, r.completedAt]),
    [['late', 'past_paper', 30, 30], ['ok', 'past_paper', 64, 20]])
  // Never offered as a quiz to open again.
  assert.ok(rows.every((r) => r.quizId === null))
  assert.deepEqual(paperAttemptResults(null), [])
})

test('an exam the clock ended is dated when it was sat; one left blank is no work at all', () => {
  const DAY = 86400000
  const sat = Date.parse('2026-12-01T10:00:00+02:00')
  const closed = { status: 'expired', bySection: [{ total: 20 }], startedAtMs: sat, expiresAtMs: sat + 3600000, submittedAtMs: sat + 9 * DAY }
  // Closed nine days later, when the learner next opened the paper.
  const [answered] = paperAttemptResults([{ ...closed, id: 'a', score: { percent: 40 }, answers: { q1: 0 } }])
  assert.equal(answered.completedAt, sat + 3600000)
  // A late hand-in inside the clock keeps its own time.
  const [early] = paperAttemptResults([{ ...closed, id: 'b', score: { percent: 40 }, submittedAtMs: sat + 60000 }])
  assert.equal(early.completedAt, sat + 60000)
  assert.deepEqual(paperAttemptResults([{
    ...closed, id: 'c', score: { percent: 0 }, answers: {}, topicScores: { Fractions: { correct: 0, total: 20 } },
  }]), [])
  // A paper the learner handed in blank is still a paper they handed in.
  assert.equal(paperAttemptResults([{ id: 'd', status: 'submitted', score: { percent: 0 }, answers: {}, submittedAtMs: 5 }]).length, 1)
})

console.log(`\nlearner-home-core: ${passed} tests passed`)
