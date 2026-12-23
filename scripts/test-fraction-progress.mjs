/**
 * test:fraction-progress — mastery, review spacing, stars, stages, and the
 * mid-stage snapshot.
 *
 * Every rule here is one that fails SILENTLY on screen, which is why it is a
 * module with a test rather than a few lines inside a component:
 *
 *   a stage that pays its stars twice looks like a generous stage
 *   a skill marked mastered after one lucky retry looks like a learner who
 *     has learnt something
 *   a snapshot that outlives its stage looks like a stage that reopened
 *   a review draw that reshuffles on reload looks like a different stage
 */
import assert from 'node:assert/strict'

import { GAMES_SEED } from '../src/data/gamesSeed.js'
import { FRACTION_LEVELS } from '../src/features/games/lib/fractionLadderCore.js'
import { learnerProgressKey, readLearnerProgress } from '../src/features/games/lib/learnerProgressStore.js'
import {
  MASTERY_SESSIONS,
  claimStage,
  clearResume,
  composeStage,
  resumeStage,
  dueSkills,
  emptyProgress,
  globalStageOrdinal,
  levelPassed,
  levelStars,
  masteryState,
  nextStageNumber,
  passedLevels,
  readProgress,
  recordCorrect,
  recordMiss,
  recordRecovery,
  recordStage,
  resumable,
  reviewList,
  skillEntry,
  snapshotStage,
  stageDone,
  stageClaimed,
  stageRound,
  stagesForLevel,
  starsFor,
  starsForStage,
  totalStages,
  totalStars,
} from '../src/features/games/lib/fractionProgressCore.js'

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

console.log('fraction-progress')

const game = GAMES_SEED.find((g) => g.type === 'fraction_ladder')

/* ── mastery ───────────────────────────────────────────────────────── */

test('three rights in ONE sitting is not mastery', () => {
  let pool = {}
  for (let i = 0; i < 5; i += 1) {
    pool = recordCorrect(pool, 'add-same-denominator', { session: 'one-sitting', stage: i })
  }
  assert.equal(skillEntry(pool, 'add-same-denominator').correct, 1,
    'a second right answer in the same session must not count — the learner can still see the last one')
  assert.notEqual(masteryState(skillEntry(pool, 'add-same-denominator')), 'mastered')
})

test('three rights in three separate sittings IS mastery', () => {
  let pool = {}
  for (const session of ['a', 'b', 'c']) {
    pool = recordCorrect(pool, 'simplify', { session, stage: 0 })
  }
  assert.equal(skillEntry(pool, 'simplify').correct, MASTERY_SESSIONS)
  assert.equal(masteryState(skillEntry(pool, 'simplify')), 'mastered')
})

test('SEEING the solution and repeating it is recovery, not mastery', () => {
  // The rule the whole retry exists for. A learner who was wrong, read the
  // working and then wrote the answer they had just read has recovered. They
  // have not recalled anything.
  let pool = recordMiss({}, 'divide-fractions', { stage: 1, code: 'multiplied_instead_of_divided' })
  pool = recordRecovery(pool, 'divide-fractions', { stage: 1 })
  const entry = skillEntry(pool, 'divide-fractions')
  assert.equal(entry.correct, 0, 'a recovery must not move the mastery count')
  assert.equal(entry.recoveries, 1)
  assert.equal(masteryState(entry), 'recovering')
  // Three recoveries still is not mastery.
  pool = recordRecovery(pool, 'divide-fractions', { stage: 2 })
  pool = recordRecovery(pool, 'divide-fractions', { stage: 3 })
  assert.notEqual(masteryState(skillEntry(pool, 'divide-fractions')), 'mastered')
})

test('a miss resets the count, not the history', () => {
  let pool = recordCorrect({}, 'compare-unlike', { session: 'a', stage: 0 })
  pool = recordCorrect(pool, 'compare-unlike', { session: 'b', stage: 1 })
  assert.equal(skillEntry(pool, 'compare-unlike').correct, 2)
  pool = recordMiss(pool, 'compare-unlike', { stage: 2 })
  const entry = skillEntry(pool, 'compare-unlike')
  assert.equal(entry.correct, 0, 'a skill just got wrong is not two thirds learnt')
  assert.deepEqual(entry.sessions, [])
  assert.equal(entry.misses, 1, 'the miss history is what makes it tricky, and it keeps climbing')
})

test('every state is reachable, and they are distinct', () => {
  assert.equal(masteryState({}), 'new')
  assert.equal(masteryState(recordMiss({}, 's', {}).s), 'needs_review')
  let pool = recordMiss({}, 's', {})
  pool = recordRecovery(pool, 's', {})
  assert.equal(masteryState(pool.s), 'recovering')
  pool = recordCorrect(pool, 's', { session: 'x' })
  assert.equal(masteryState(pool.s), 'learning')
})

test('a misconception is counted per skill, so the review can name the pattern', () => {
  let pool = recordMiss({}, 'add-one-fits', { stage: 0, code: 'added_denominators' })
  pool = recordMiss(pool, 'add-one-fits', { stage: 1, code: 'added_denominators' })
  pool = recordMiss(pool, 'add-one-fits', { stage: 2, code: 'not_simplified' })
  const [item] = reviewList(pool)
  assert.equal(item.skill, 'add-one-fits')
  assert.equal(item.code, 'added_denominators', 'the review names the mistake that keeps coming back')
  assert.equal(item.misses, 3)
})

test('a mastered skill leaves the review list', () => {
  let pool = recordMiss({}, 'simplify', { stage: 0 })
  assert.equal(reviewList(pool).length, 1)
  for (const session of ['a', 'b', 'c']) pool = recordCorrect(pool, 'simplify', { session, stage: 0 })
  assert.equal(reviewList(pool).length, 0)
})

/* ── spacing ───────────────────────────────────────────────────────── */

test('a missed skill comes back on its schedule and not before', () => {
  const pool = recordMiss({}, 'compare-unlike', { stage: 4 })
  assert.deepEqual(dueSkills(pool, 5), [], 'the very next stage is too soon')
  assert.deepEqual(dueSkills(pool, 6), ['compare-unlike'], 'two stages later')
})

test('the interval widens as the skill is got right', () => {
  let pool = recordMiss({}, 's', { stage: 0 })
  assert.equal(skillEntry(pool, 's').dueAt, 2)
  pool = recordCorrect(pool, 's', { session: 'a', stage: 2 })
  assert.equal(skillEntry(pool, 's').dueAt, 7, 'five stages after the first right answer')
  pool = recordCorrect(pool, 's', { session: 'b', stage: 7 })
  assert.equal(skillEntry(pool, 's').dueAt, 18, 'eleven after the second')
})

test('a mastered skill is never due again', () => {
  let pool = {}
  for (const session of ['a', 'b', 'c']) pool = recordCorrect(pool, 's', { session, stage: 0 })
  assert.deepEqual(dueSkills(pool, 9999), [])
})

/* ── stages ────────────────────────────────────────────────────────── */

test('stages come from the content, not from slicing a list', () => {
  const stages = stagesForLevel(game, 'basics')
  assert.ok(stages.length >= 4, 'level 1 is built in short stages')
  assert.deepEqual(stages.map((s) => s.number), stages.map((_, i) => i + 1))
  for (const stage of stages) assert.ok(stage.questions.every((q) => Number(q.stage) === stage.number))
})

test('a pack with no stage numbers still plays as one stage per level', () => {
  const legacy = { questions: [{ level: 'basics', id: 'a' }, { level: 'basics', id: 'b' }] }
  const stages = stagesForLevel(legacy, 'basics')
  assert.equal(stages.length, 1)
  assert.equal(stages[0].questions.length, 2)
})

test('a stage ordinal counts across the WHOLE ladder, not within a level', () => {
  // Counting within a level would make a skill missed in the last stage of one
  // level come due in the first stage of the next — "two stages later" by the
  // number, one stage later in the learner's day.
  const first = globalStageOrdinal(game, 'basics', 1)
  const lastOfBasics = globalStageOrdinal(game, 'basics', stagesForLevel(game, 'basics').length)
  const firstOfEqual = globalStageOrdinal(game, 'equal', 1)
  assert.equal(first, 0)
  assert.equal(firstOfEqual, lastOfBasics + 1)
  assert.ok(totalStages(game) > 20)
})

test('a stage brings back what the learner missed, and only from EARLIER', () => {
  // A review question from later in the ladder would be teaching a skill the
  // learner has not reached, which is a different failure from the one review
  // is for.
  let pool = recordMiss({}, 'name-unit-fraction', { stage: 0 })
  pool = recordMiss(pool, 'divide-fractions', { stage: 0 })
  const composed = composeStage({ game, levelId: 'equal', stageNumber: 2, pool, salt: 'x' })
  const reviewed = composed.questions.filter((q) => composed.review.includes(q.id))
  assert.ok(reviewed.length >= 1, 'a due skill from level 1 must come back')
  for (const question of reviewed) {
    assert.notEqual(question.skill, 'divide-fractions', 'level 7 must not leak into level 2')
  }
})

test('the review draw is deterministic — a reload is not a reshuffle', () => {
  let pool = {}
  for (const skill of ['name-unit-fraction', 'shade-a-fraction', 'equal-parts', 'read-a-fraction']) {
    pool = recordMiss(pool, skill, { stage: 0 })
  }
  const a = composeStage({ game, levelId: 'equal', stageNumber: 2, pool, salt: 'seed' })
  const b = composeStage({ game, levelId: 'equal', stageNumber: 2, pool, salt: 'seed' })
  assert.deepEqual(a.review, b.review)
  assert.deepEqual(a.questions.map((q) => q.id), b.questions.map((q) => q.id))
})

test('review questions come FIRST, while the learner is freshest', () => {
  const pool = recordMiss({}, 'name-unit-fraction', { stage: 0 })
  const composed = composeStage({ game, levelId: 'equal', stageNumber: 2, pool, salt: 'x' })
  assert.ok(composed.review.length >= 1)
  assert.equal(composed.questions[0].id, composed.review[0])
})

test('a stage with nothing due plays exactly its own questions', () => {
  const composed = composeStage({ game, levelId: 'basics', stageNumber: 1, pool: {}, salt: 'x' })
  assert.deepEqual(composed.review, [])
  assert.deepEqual(
    composed.questions.map((q) => q.id),
    stagesForLevel(game, 'basics')[0].questions.map((q) => q.id),
  )
})

/* ── stars ─────────────────────────────────────────────────────────── */

test('stars are FIRST-TRY accuracy, never speed', () => {
  assert.equal(starsForStage(5, 5), 3)
  assert.equal(starsForStage(4, 5), 2)
  assert.equal(starsForStage(2, 5), 1)
  assert.equal(starsForStage(1, 5), 0)
  assert.equal(starsForStage(0, 0), 0, 'a stage with nothing in it earns nothing rather than dividing by zero')
})

test('a replay can RAISE a star count and can never add a second reward', () => {
  let progress = emptyProgress()
  progress = recordStage(progress, 'basics', 1, 1)
  assert.equal(starsFor(progress, 'basics', 1), 1)
  progress = recordStage(progress, 'basics', 1, 3)
  assert.equal(starsFor(progress, 'basics', 1), 3, 'a better replay counts')
  progress = recordStage(progress, 'basics', 1, 1)
  assert.equal(starsFor(progress, 'basics', 1), 3, 'a worse replay must not take stars away')
  assert.equal(Object.keys(progress.stars).length, 1, 'one stage, one entry — never two')
})

test('a level is passed when every stage is played, whatever the stars', () => {
  let progress = emptyProgress()
  const stages = stagesForLevel(game, 'basics')
  for (const stage of stages.slice(0, -1)) progress = recordStage(progress, 'basics', stage.number, 3)
  assert.equal(levelPassed(progress, game, 'basics'), false, 'one stage short is not passed')
  progress = recordStage(progress, 'basics', stages[stages.length - 1].number, 0)
  assert.equal(levelPassed(progress, game, 'basics'), true,
    'zero stars on the last stage still passes — a learner who scrapes it moves on')
  assert.deepEqual(passedLevels(progress, game), ['basics'])
})

test('the star totals add up across a level and the ladder', () => {
  let progress = emptyProgress()
  const stages = stagesForLevel(game, 'basics')
  for (const stage of stages) progress = recordStage(progress, 'basics', stage.number, 2)
  const level = levelStars(progress, game, 'basics')
  assert.equal(level.earned, stages.length * 2)
  assert.equal(level.possible, stages.length * 3)
  assert.equal(totalStars(progress, game).possible, totalStages(game) * 3)
})

test('the next stage is the first unplayed one, and wraps once they are all done', () => {
  let progress = emptyProgress()
  assert.equal(nextStageNumber(progress, game, 'basics'), 1)
  progress = recordStage(progress, 'basics', 1, 3)
  assert.equal(nextStageNumber(progress, game, 'basics'), 2)
  for (const stage of stagesForLevel(game, 'basics')) progress = recordStage(progress, 'basics', stage.number, 3)
  assert.equal(nextStageNumber(progress, game, 'basics'), 1, 'a finished level offers a replay from the start')
})

/* ── stored progress ───────────────────────────────────────────────── */

test('a learner who climbed four levels on the OLD shape keeps them', () => {
  // The first version stored a bare array of passed level ids. Reading that as
  // "nothing" would empty a real child's ladder on a deploy.
  const progress = readProgress(['basics', 'equal', 'compare', 'add'])
  assert.deepEqual(passedLevels(progress, game), ['basics', 'equal', 'compare', 'add'])
  assert.equal(levelPassed(progress, game, 'sub'), false)
})

test('a missing, broken or hostile stored value reads as a fresh start', () => {
  for (const raw of [null, undefined, 'nonsense', 42, { stars: 'not an object' }]) {
    const progress = readProgress(raw)
    assert.equal(typeof progress.stars, 'object')
    assert.equal(typeof progress.pool, 'object')
    assert.deepEqual(passedLevels(progress, game), [])
  }
})

/* ── refresh recovery ──────────────────────────────────────────────── */

test('a stage abandoned part way is resumable, with its answers and its score', () => {
  const progress = {
    ...emptyProgress(),
    resume: snapshotStage({
      levelId: 'basics',
      stageNumber: 1,
      index: 2,
      answered: [{ id: 'fr-b1-1', correct: true, firstTry: true }, { id: 'fr-b1-2', correct: false, firstTry: false }],
      score: 20,
      session: 's1',
    }),
  }
  const resume = resumable(progress, game)
  assert.ok(resume)
  assert.equal(resume.answered.length, 2)
  assert.equal(resume.score, 20, 'the score comes back, so the questions are not paid for twice')
})

test('a resume plays the list the learner was playing, not a new draw', () => {
  const pool = recordMiss({}, 'name-unit-fraction', { stage: 0 })
  const first = composeStage({ game, levelId: 'equal', stageNumber: 2, pool, salt: 'x' })
  assert.ok(first.review.length >= 1, 'the first draw has a review question')
  // Answering it moved its return date, so the same stage composes without it.
  const again = composeStage({ game, levelId: 'equal', stageNumber: 2, pool: {}, salt: 'x' })
  assert.notDeepEqual(again.questions.map((q) => q.id), first.questions.map((q) => q.id))

  const ids = first.questions.map((q) => q.id)
  const answered = [{ id: ids[0], correct: true, firstTry: true }]
  const resume = snapshotStage({ levelId: 'equal', stageNumber: 2, index: 1, answered, questionIds: ids })
  const held = resumeStage({ game, resume, composed: again })
  assert.deepEqual(held.questions.map((q) => q.id), ids)
  assert.deepEqual(held.review, first.review)

  // Saved before the list was: the answered one leads, then what is left.
  const old = resumeStage({ game, resume: { answered }, composed: again })
  assert.equal(old.questions[0].id, ids[0])
  assert.deepEqual(old.questions.slice(1).map((q) => q.id), again.questions.map((q) => q.id))

  // A question that left the pack: start the stage again.
  assert.equal(resumeStage({ game, resume: { answered, questionIds: ['gone', ...ids] }, composed: again }), null)
})

test('a snapshot for a FINISHED stage is refused — that is how a stage reopens itself', () => {
  let progress = {
    ...emptyProgress(),
    resume: snapshotStage({ levelId: 'basics', stageNumber: 1, index: 1, answered: [{ id: 'x', correct: true, firstTry: true }], score: 20 }),
  }
  progress = recordStage(progress, 'basics', 1, 3)
  assert.equal(resumable(progress, game), null)
})

test('a snapshot for a stage that no longer exists is refused, not resumed onto another', () => {
  const progress = {
    ...emptyProgress(),
    resume: snapshotStage({ levelId: 'basics', stageNumber: 99, index: 1, answered: [{ id: 'x', correct: true, firstTry: true }], score: 20 }),
  }
  assert.equal(resumable(progress, game), null)
})

test('an empty snapshot is not a resume', () => {
  const progress = { ...emptyProgress(), resume: snapshotStage({ levelId: 'basics', stageNumber: 1, index: 0, answered: [], score: 0 }) }
  assert.equal(resumable(progress, game), null)
})

test('clearing the resume leaves everything else alone', () => {
  const progress = recordStage({ ...emptyProgress(), resume: { levelId: 'basics' } }, 'basics', 1, 2)
  const cleared = clearResume(progress)
  assert.equal(cleared.resume, null)
  assert.equal(starsFor(cleared, 'basics', 1), 2)
})

test('the snapshot keeps only what it needs, and nothing that could be forged into a reward', () => {
  const snap = snapshotStage({
    levelId: 'basics', stageNumber: 1, index: 1, score: 40, session: 's',
    answered: [{ id: 'q', correct: true, firstTry: true, stars: 3, extra: 'nope' }],
  })
  assert.deepEqual(Object.keys(snap.answered[0]).sort(), ['correct', 'firstTry', 'id'])
})

/* ── the whole ladder still holds ──────────────────────────────────── */

test('every level of the shipped pack has stages, and every stage has questions', () => {
  for (const level of FRACTION_LEVELS) {
    const stages = stagesForLevel(game, level.id)
    assert.ok(stages.length > 0, `${level.id} has no stages`)
    for (const stage of stages) assert.ok(stage.questions.length > 0)
  }
})

test('stageDone is false for a stage nobody has played', () => {
  assert.equal(stageDone(emptyProgress(), 'basics', 1), false)
  assert.equal(stageDone(recordStage(emptyProgress(), 'basics', 1, 0), 'basics', 1), true,
    'zero stars still counts as played — the stage happened')
})

/* ── a replay is practice: stars only, nothing for the leaderboard ──
 *
 * Owner decision, 2026-12-19: the first play of a stage counts for the weekly
 * games leaderboard and a replay earns stars only — the rule Number Path
 * already follows. Before it, every finished stage saved its score, so a
 * finished stage could be replayed for points for ever.
 */
test('the first finish of a stage counts, and pays its score as XP', () => {
  const round = stageRound(emptyProgress(), 'basics', 1, 60)
  assert.deepEqual(round, { isReplay: false, counts: true, xp: 60 })
})

test('a finished stage whose score was saved, played again, is a replay: not counted, no XP', () => {
  const progress = claimStage(recordStage(emptyProgress(), 'basics', 1, 2), 'basics', 1)
  assert.deepEqual(stageRound(progress, 'basics', 1, 80), { isReplay: true, counts: false, xp: 0 })
  // Only that stage. The next stage's first play still counts.
  assert.equal(stageRound(progress, 'basics', 2, 80).counts, true)
  assert.equal(stageRound(progress, 'equal', 1, 80).counts, true)
})

test('a stage that ended on no stars still makes the next go a replay', () => {
  // The farm this closes: fail a stage on purpose, bank the points, repeat.
  const progress = claimStage(recordStage(emptyProgress(), 'basics', 1, 0), 'basics', 1)
  assert.equal(stageRound(progress, 'basics', 1, 40).isReplay, true)
  assert.equal(stageRound(progress, 'basics', 1, 40).xp, 0)
})

test('a level carried over from the old stored shape still gets one counted play per stage', () => {
  // `legacyPassed` marks the LEVEL passed and records no stage, so nothing in
  // it was ever scored stage by stage.
  const progress = readProgress(['basics'])
  assert.equal(levelPassed(progress, game, 'basics'), true, 'the fixture really is a passed level')
  assert.equal(stageRound(progress, 'basics', 1, 50).counts, true)
})

/* ── points count once they are SAVED, for the learner who saved them ──
 *
 * Stars are kept the moment a stage ends; a stage is only "paid" once its
 * score save succeeds. Before, finishing was enough, so a save that failed —
 * or a stage played signed out — turned the stage into a replay for good, and
 * on a shared phone one learner's stages were every other learner's replays.
 */

/** A localStorage stand-in for learnerProgressStore. */
function memoryStore() {
  const map = new Map()
  return {
    map,
    read: (key) => (map.has(key) ? JSON.parse(map.get(key)) : null),
    write: (key, value) => { map.set(key, JSON.stringify(value)) },
  }
}
const BASE = 'zedexams:fraction-ladder:math_fraction_ladder_g7'

test('(a) a stage whose save failed still counts next time', () => {
  // The stage ended — stars recorded — but `onSaved` never ran.
  const progress = recordStage(emptyProgress(), 'basics', 1, 3)
  assert.equal(stageDone(progress, 'basics', 1), true)
  assert.equal(stageClaimed(progress, 'basics', 1), false)
  assert.deepEqual(stageRound(progress, 'basics', 1, 60), { isReplay: false, counts: true, xp: 60 })
  // Once the save succeeds, the same stage is practice.
  const saved = claimStage(progress, 'basics', 1)
  assert.equal(stageRound(saved, 'basics', 1, 60).counts, false)
  assert.equal(claimStage(saved, 'basics', 1), saved, 'claiming twice changes nothing')
  assert.equal(starsFor(saved, 'basics', 1), 3, 'the claim leaves the stars alone')
})

test('claims survive the stored round trip, and junk claims are dropped', () => {
  const saved = claimStage(recordStage(emptyProgress(), 'basics', 1, 2), 'basics', 1)
  const back = readProgress(JSON.parse(JSON.stringify(saved)))
  assert.equal(stageClaimed(back, 'basics', 1), true)
  assert.deepEqual(readProgress({ claimed: ['basics:1', 7, null] }).claimed, ['basics:1'])
  assert.deepEqual(readProgress({ claimed: 'basics:1' }).claimed, [])
  assert.deepEqual(readProgress(['basics']).claimed, [], 'the legacy array shape has no claims')
})

test('(b) stages played signed out keep their stars after sign-in, and still count once', () => {
  const store = memoryStore()
  // Signed out: the original key, as before this change.
  const guest = recordStage(emptyProgress(), 'basics', 1, 3)
  store.write(BASE, guest)
  assert.deepEqual(readLearnerProgress(store, BASE, null), guest)
  // The learner signs in: their record starts from what the device had…
  const mine = readProgress(readLearnerProgress(store, BASE, 'learner-a'))
  assert.equal(starsFor(mine, 'basics', 1), 3, 'no stars are lost')
  // …and the stage was never saved, so its first signed-in play counts.
  assert.equal(stageRound(mine, 'basics', 1, 60).counts, true)
  assert.ok(store.map.has(learnerProgressKey(BASE, 'learner-a')), 'the copy is now the learner\'s own record')
  assert.deepEqual(readLearnerProgress(store, BASE, null), guest, 'the original key is left as it was')
})

test('(b) a claim carried in the original key is never taken over', () => {
  // Whatever wrote a claim there, the original key cannot say whose it was.
  const store = memoryStore()
  store.write(BASE, claimStage(recordStage(emptyProgress(), 'basics', 1, 3), 'basics', 1))
  const mine = readProgress(readLearnerProgress(store, BASE, 'learner-a'))
  assert.equal(stageClaimed(mine, 'basics', 1), false)
  assert.equal(starsFor(mine, 'basics', 1), 3)
})

test('(c) on a shared device each learner has their own stages and claims', () => {
  const store = memoryStore()
  store.write(BASE, recordStage(emptyProgress(), 'basics', 1, 2))
  // Learner A opens first and takes over the device's old record.
  const keyA = learnerProgressKey(BASE, 'learner-a')
  readLearnerProgress(store, BASE, 'learner-a')
  store.write(keyA, claimStage(readProgress(store.read(keyA)), 'basics', 1))
  assert.equal(stageRound(readProgress(readLearnerProgress(store, BASE, 'learner-a')), 'basics', 1, 50).counts, false,
    'A\'s saved stage is practice for A')
  // Learner B on the same phone starts fresh: nothing of A's is a replay for B.
  const b = readProgress(readLearnerProgress(store, BASE, 'learner-b'))
  assert.equal(stageDone(b, 'basics', 1), false, 'B does not inherit A\'s stages')
  assert.equal(stageRound(b, 'basics', 1, 50).counts, true)
  assert.equal(store.map.has(learnerProgressKey(BASE, 'learner-b')), false, 'nothing was copied for B')
})

test('a read-only look (no write) moves nothing', () => {
  const store = memoryStore()
  store.write(BASE, recordStage(emptyProgress(), 'basics', 1, 2))
  const peek = readLearnerProgress({ read: store.read }, BASE, 'learner-a')
  assert.equal(starsFor(readProgress(peek), 'basics', 1), 2)
  assert.equal(store.map.size, 1)
})

test('a junk score never becomes XP', () => {
  assert.equal(stageRound(emptyProgress(), 'basics', 1, 'x').xp, 0)
  assert.equal(stageRound(emptyProgress(), 'basics', 1, -5).xp, 0)
  assert.equal(stageRound(emptyProgress(), 'basics', 1, 12.9).xp, 12)
  assert.equal(stageRound(null, 'basics', 1, 10).counts, true)
})

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
