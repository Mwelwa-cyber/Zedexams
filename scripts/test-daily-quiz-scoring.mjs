/**
 * test:daily-quiz-scoring — a forged score field changes nothing.
 *
 * This is a SOURCE test, not a behaviour test, and that is deliberate. The
 * property it defends is an ABSENCE: `answerDailyQuizQuestion` must never
 * read a score, a points total or a correctness flag off the client payload.
 * A behaviour test cannot see the difference between "the field was ignored"
 * and "the field happened not to be set in this fixture" — and absence is
 * exactly what a later refactor reintroduces by accident, by adding one
 * convenience field to a request object.
 *
 * The acceptance criterion it encodes: *"Calling the score endpoint with a
 * forged score field changes nothing."*
 *
 * It also pins the two other places the answer key could leak, for the same
 * reason: they are all claims about what the code does NOT do.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')

const fns = read('functions/dailyQuiz/dailyQuizFns.js')
const service = read('functions/dailyQuiz/dailyQuizService.js')
const core = read('functions/dailyQuiz/dailyQuizCore.js')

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

console.log('daily-quiz scoring integrity')

/** Every `request.data?.X` / `request.data.X` the answer handler reads. */
function requestFieldsRead(source) {
  const body = source.slice(
    source.indexOf('exports.answerDailyQuizQuestionHandler'),
    source.indexOf('// ── §3  the nightly cron'),
  )
  assert.ok(body.length > 200, 'could not isolate the answer handler')
  return new Set([...body.matchAll(/request\.data\??\.(\w+)/g)].map((m) => m[1]))
}

test('the answer handler reads ONLY questionId, chosen and elapsedMs', () => {
  const fields = requestFieldsRead(fns)
  assert.deepEqual(
    [...fields].sort(),
    ['chosen', 'elapsedMs', 'questionId'],
    'a new client-supplied field reached the scorer',
  )
})

test('no score-shaped field is read from the client payload', () => {
  const fields = requestFieldsRead(fns)
  // The forged-score acceptance case, stated as the list it must never grow.
  for (const forged of [
    'score', 'points', 'correct', 'credited', 'allCorrect', 'marks',
    'ranked', 'grade', 'result', 'answers',
  ]) {
    assert.ok(!fields.has(forged), `answerDailyQuizQuestion reads request.data.${forged}`)
  }
})

test('the grade is resolved from the profile, never from the request', () => {
  // A client-supplied grade is how a learner ends up on another grade's quiz.
  assert.match(fns, /resolveLearnerGrade\(db, uid\)/)
  assert.match(
    fns,
    /db\.collection\("users"\)\.doc\(uid\)\.get\(\)/,
    'resolveLearnerGrade must read the profile',
  )
  const resolver = fns.slice(
    fns.indexOf('async function resolveLearnerGrade'),
    fns.indexOf('async function mayRank'),
  )
  assert.ok(!/request/.test(resolver), 'resolveLearnerGrade must not touch the request')
})

test('the points arithmetic lives in the pure core, not in the handler', () => {
  // Scoring that drifts into the handler is scoring that stops being tested.
  assert.match(fns, /scoreAttempt\(\{/)
  assert.match(core, /function scoreAttempt/)
  assert.match(core, /POINTS_PER_CORRECT = 10/)
  assert.match(core, /ALL_CORRECT_BONUS = 10/)
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.ok(!/\* 10\b/.test(body), 'points arithmetic leaked into the handler')
})

test('the learner payload strips every answer-key field', () => {
  assert.match(
    service,
    /const ANSWER_KEY_FIELDS = \["correctAnswer", "tolerance", "correctRegion", "explanation"\]/,
  )
  const loader = service.slice(
    service.indexOf('async function loadLearnerQuestions'),
    service.indexOf('async function loadAnswerKey'),
  )
  assert.match(loader, /for \(const f of ANSWER_KEY_FIELDS\) delete clean\[f\]/)
  // The stripped object is what is spread into the response — a later edit
  // that returns `question` instead of `clean` would leak the key.
  assert.ok(!/text: question\./.test(loader), 'the loader returned the unstripped question')
})

test('getTodaysQuiz never returns the answer key', () => {
  const handler = fns.slice(
    fns.indexOf('exports.getTodaysQuizHandler'),
    fns.indexOf('/** The parts of a stored attempt a client may see. */'),
  )
  assert.ok(handler.length > 200, 'could not isolate getTodaysQuiz')
  assert.ok(!/loadAnswerKey/.test(handler), 'getTodaysQuiz reached for the answer key')
  assert.match(handler, /loadLearnerQuestions/)
})

test('the console sees the right answers, and only after the staff check', () => {
  // An admin cannot spot a wrong key that is not shown. The loader that marks
  // the right option is reached from the staff overview and nowhere else.
  assert.equal((fns.match(/withAnswers\(/g) || []).length, 2, 'withAnswers is defined once and called once')
  assert.equal((fns.match(/loadRunRows\(/g) || []).length, 3, 'loadRunRows is defined once and called for today and tomorrow')
  const overview = fns.slice(
    fns.indexOf('exports.adminDailyQuizOverviewHandler'),
    fns.indexOf('async function loadRunRows'),
  )
  assert.ok(overview.indexOf('await assertStaff(request)') > 0)
  assert.ok(overview.indexOf('await assertStaff(request)') < overview.indexOf('loadRunRows('))
})

test('the once-a-day lock is a transactional create, not a read-then-write', () => {
  // A read-then-write races: two taps land two attempts and the board is
  // credited twice.
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /db\.runTransaction/)
  // The attempt is read INSIDE the transaction — on its own, or in the same
  // trip as the quiz document (Promise.all of two tx.get calls).
  assert.match(
    body,
    /await tx\.get\(attemptRef\)|await Promise\.all\(\[tx\.get\(quizRef\), tx\.get\(attemptRef\)\]\)/,
  )
  // An answer already recorded is returned, never re-marked.
  assert.match(body, /if \(already\) return/)
})

test('a replay reports the answer on record, not the one tapped this time', () => {
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /chosen: outcome\.row\?\.chosen \?\? null/)
  const widget = read('functions/dailyQuiz/quizWidgetFns.js')
  assert.match(widget, /chosen: res\.chosen \?\? chosen/)
})

test('a quiz begun before midnight can be finished, and only by its own attempt', () => {
  const helper = fns.slice(
    fns.indexOf('async function startedBeforeMidnight'),
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
  )
  assert.match(helper, /shiftDate\(today, -1\)/)
  assert.match(helper, /attemptSnap\.exists && isInQuiz\(quizSnap\)/)
  assert.match(helper, /AFTER_MIDNIGHT_GRACE_HOURS/)
})

test('the leaderboard is only written for a finalised, consented attempt', () => {
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /if \(outcome\.finalised\)/)
  assert.match(body, /ranked = await mayRank\(db, uid\)/)
  assert.match(body, /if \(ranked && !boardHidden && outcome\.score\.points > 0\)/)
  // mayRank fails CLOSED — an unreadable consent state must not rank a child.
  const gate = fns.slice(fns.indexOf('async function mayRank'), fns.indexOf('// ── §1'))
  assert.match(gate, /return false/)
})

test('"Only me" (hidden from leaderboards) keeps a learner off this board too', () => {
  // Settings › Privacy labels it "Hidden from leaderboards"; the games board
  // honours it and so must the daily-quiz board, including a void re-credit.
  const hidden = fns.slice(fns.indexOf('function hiddenFromBoards'), fns.indexOf('function hiddenFromBoards') + 200)
  assert.match(hidden, /profileVisibility === "private"/)
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /const boardHidden = hiddenFromBoards\(user\)/)
  // A void re-credit goes through planVoidRecredit, which only touches the
  // board for a ranked, not-hidden attempt (behaviour pinned in
  // dailyQuizCore.test.js).
  assert.match(fns, /const plan = planVoidRecredit\(data, questionId\)/)
  const core = readFileSync(new URL('../functions/dailyQuiz/dailyQuizCore.js', import.meta.url), 'utf8')
  const planFn = core.slice(core.indexOf('function planVoidRecredit'), core.indexOf('function canEditQuiz'))
  assert.match(planFn, /Boolean\(attempt\.ranked\) && !attempt\.boardHidden/)
})

test('the board name is the public-name policy, never the raw profile string', () => {
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /displayName: publicLearnerName\(/)
  assert.doesNotMatch(body, /displayName: user\.displayName \|\|/)
})

test('a practice set is refused by the scorer rather than scored as zero', () => {
  // `ranked: false` has to be true rather than decorative.
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /quiz\.status === "thin"/)
  assert.match(body, /not scored/)
})

test('an answer sent again after a finished quiz still brings the score back', () => {
  // The last answer's reply can be lost on a weak connection; the replay must
  // carry the stored result, and must not look like a second finish.
  const body = fns.slice(
    fns.indexOf('exports.answerDailyQuizQuestionHandler'),
    fns.indexOf('// ── §3  the nightly cron'),
  )
  assert.match(body, /outcome\.replayed && outcome\.attempt\?\.status === "submitted"\) \{\s+result = \{\s+\.\.\.publicResult\(outcome\.attempt\)/)
  assert.match(body, /finalised: Boolean\(outcome\.finalised\)/)
})

if (failures) {
  console.error(`daily-quiz scoring integrity — ${failures} failed`)
  process.exit(1)
}
console.log('daily-quiz scoring integrity — all passed')
