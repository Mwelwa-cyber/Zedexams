/**
 * Tests for Story Trail (src/features/games/lib/storyTrailCore.js) and its
 * bundled reading pack (src/data/storyTrailPack.js).
 *
 * The pack is checked in full: every text exam length, five questions each,
 * four options each, every answer one of its own options. Then the rules the
 * game plays by: stars, the first-play-only leaderboard rule, the Second look
 * list, and the map the trail is drawn from.
 *
 * Run: node scripts/test-story-trail.mjs
 * Plain node script, throws on assertion failure — repo test convention.
 */
import assert from 'node:assert/strict'
import { STORY_TRAIL_CHAPTERS, STORY_TRAIL_STAGES } from '../src/data/storyTrailPack.js'
import {
  applySecondLook,
  applyStageRound,
  buildTrailMap,
  currentStage,
  highlightedRuns,
  isReplay,
  leavingEndsFirstPlay,
  missedKey,
  normalizeProgress,
  numberedStages,
  optionLetter,
  packProblems,
  pickGain,
  plainText,
  proofLines,
  roundResult,
  secondLookItems,
  starsForStage,
  textRuns,
  totalStars,
  wordCount,
} from '../src/features/games/lib/storyTrailCore.js'
import { STORY_TRAIL_STOP_NAMES, stopName } from '../src/features/games/lib/storyTrailStopNames.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

console.log('story-trail')

const stages = numberedStages(STORY_TRAIL_STAGES, STORY_TRAIL_CHAPTERS)
const answers = (rightList) => rightList.map((rightFirstTime, index) => ({ index, rightFirstTime }))

/* ── The pack ──────────────────────────────────────────────────── */

test('the bundled pack has no problems', () => {
  const problems = packProblems({ stages: STORY_TRAIL_STAGES, chapters: STORY_TRAIL_CHAPTERS })
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('every text is exam length and every stage has a tip and a source', () => {
  for (const stage of STORY_TRAIL_STAGES) {
    const words = wordCount(stage)
    assert.ok(words >= 120 && words <= 400, `${stage.id}: ${words} words`)
    assert.match(stage.source, /^(ECZ|PRISCA mock) \d{4}, text [123]$/, stage.id)
    assert.ok(stage.quizId, `${stage.id}: no quiz id to trace it back`)
    for (const q of stage.questions) assert.ok(q.n >= 46 && q.n <= 60, `${stage.id}: question ${q.n} is not in the reading part`)
  }
})

test('the trail runs shortest first within each chapter, and every chapter has texts', () => {
  for (const chapter of STORY_TRAIL_CHAPTERS) {
    const lengths = stages.filter((s) => s.chapter === chapter.id).map(wordCount)
    assert.ok(lengths.length > 0, `${chapter.id} is empty`)
    assert.deepEqual(lengths, [...lengths].sort((a, b) => a - b), `${chapter.id} is not shortest first`)
  }
  assert.deepEqual(stages.map((s) => s.number), stages.map((_, i) => i + 1))
})

test('packProblems can fail: it catches a short text, a missing answer and a bad option count', () => {
  const bad = {
    chapters: [{ id: 'c' }],
    stages: [{
      id: 'x', chapter: 'c', tip: 't', source: 's',
      paragraphs: ['Too short.'],
      questions: [{ n: 46, question: 'Q?', options: ['a', 'b', 'c'], answer: 5 }],
    }],
  }
  const problems = packProblems(bad).join('\n')
  assert.match(problems, /shorter than an exam text/)
  assert.match(problems, /1 questions, the paper sets 5/)
  assert.match(problems, /3 options, the paper gives 4/)
  assert.match(problems, /answer 5 is not one of its options/)
})

/* ── Text marks ────────────────────────────────────────────────── */

test('every question has a proof line from its own text, or null when the text does not answer it', () => {
  let lines = 0
  let none = 0
  for (const stage of STORY_TRAIL_STAGES) {
    for (const q of stage.questions) {
      assert.notEqual(q.says, undefined, `${stage.id} question ${q.n} has no says`)
      if (proofLines(q).length) lines += 1
      else none += 1
    }
  }
  // Most questions point at a line; only the know-it-already ones do not.
  assert.ok(lines >= 70, `only ${lines} questions have a proof line`)
  assert.ok(none <= 10, `${none} questions have no proof line`)
})

test('proofLines reads one line, two lines or none', () => {
  assert.deepEqual(proofLines({ says: 'A line.' }), ['A line.'])
  assert.deepEqual(proofLines({ says: ['One.', ' Two. '] }), ['One.', 'Two.'])
  assert.deepEqual(proofLines({ says: null }), [])
  assert.deepEqual(proofLines({}), [])
})

test('packProblems catches a proof line that is not in the text, and a question with none', () => {
  const stage = {
    id: 'x', chapter: 'c', tip: 't', source: 's',
    paragraphs: [Array.from({ length: 130 }, () => 'word').join(' ') + ' The __dog__ ran home.'],
    questions: [0, 1, 2, 3, 4].map((i) => ({ n: 46 + i, question: 'Q?', options: ['a', 'b', 'c', 'd'], answer: 0, says: 'The dog ran home.' })),
  }
  assert.deepEqual(packProblems({ chapters: [{ id: 'c' }], stages: [stage] }), [])
  stage.questions[0] = { ...stage.questions[0], says: 'The cat ran home.' }
  delete stage.questions[1].says
  const problems = packProblems({ chapters: [{ id: 'c' }], stages: [stage] }).join('\n')
  assert.match(problems, /proof line "The cat ran home\." is not in the text/)
  assert.match(problems, /no proof line \(says\), not even null/)
})

test('underline and bold marks become runs; plain text drops the marks', () => {
  assert.deepEqual(textRuns('the __ancient__ Chinese'), [
    { text: 'the ', underline: false, bold: false },
    { text: 'ancient', underline: true, bold: false },
    { text: ' Chinese', underline: false, bold: false },
  ])
  assert.deepEqual(textRuns('The word **peers** means'), [
    { text: 'The word ', underline: false, bold: false },
    { text: 'peers', underline: false, bold: true },
    { text: ' means', underline: false, bold: false },
  ])
  assert.equal(plainText('a __b__ **c**'), 'a b c')
  // An unmatched mark is text, not a swallowed paragraph.
  assert.equal(plainText('a __b c'), 'a __b c')
})

test('options are lettered A to D, as on the paper', () => {
  assert.deepEqual([0, 1, 2, 3].map(optionLetter), ['A', 'B', 'C', 'D'])
})

/* ── Scoring ───────────────────────────────────────────────────── */

test('stars: 5 of 5 = 3, 3 or 4 = 2, fewer = 1', () => {
  assert.equal(starsForStage(5), 3)
  assert.equal(starsForStage(4), 2)
  assert.equal(starsForStage(3), 2)
  assert.equal(starsForStage(2), 1)
  assert.equal(starsForStage(0), 1)
  // A Second look round of two questions: both right is three stars.
  assert.equal(starsForStage(2, 2), 3)
})

test('points are a flat 20 per right answer, whatever the streak', () => {
  assert.equal(pickGain(1), 20)
  assert.equal(pickGain(3), 20)
  assert.equal(pickGain(5), 20)
  assert.equal(pickGain(0), 20)
  // A perfect stage of five is 100 points, not 300.
  assert.equal([1, 2, 3, 4, 5].reduce((sum, c) => sum + pickGain(c), 0), 100)
})

test('roundResult maps right-first-time and misses onto the shared shape', () => {
  const r = roundResult({ game: { id: 'g' }, score: 120, rightFirstTime: 4, misses: 1, peakCombo: 3, timeSpent: 200.6 })
  assert.deepEqual(r, { game: { id: 'g' }, score: 120, correct: 4, wrong: 1, accuracy: 80, bestStreak: 3, timeSpent: 200 })
})

/* ── Progress and replays ──────────────────────────────────────── */

test('a fresh trail opens on stage 1 and normalizeProgress survives junk', () => {
  assert.equal(currentStage(null, stages.length), 1)
  assert.deepEqual(normalizeProgress('nonsense'), { completed: 0, best: 0, stars: {}, missed: [] })
  const p = normalizeProgress({ completed: 99, stars: { 1: 7, x: 2, 0: 3 }, missed: ['ok-1#2', 'bad key', 4] }, 16)
  assert.equal(p.completed, 16)
  assert.deepEqual(p.stars, { 1: 3 })
  assert.deepEqual(p.missed, ['ok-1#2'])
})

test('clearing the current stage opens the next and saves its misses for Second look', () => {
  const s1 = stages[0]
  const next = applyStageRound(null, { stage: 1, stageId: s1.id, score: 100, answers: answers([true, false, true, true, false]) }, stages.length)
  assert.equal(next.completed, 1)
  assert.equal(next.stars[1], 2)
  assert.equal(next.best, 100)
  assert.deepEqual(next.missed.sort(), [missedKey(s1.id, 1), missedKey(s1.id, 4)].sort())
  assert.equal(currentStage(next, stages.length), 2)
  assert.equal(isReplay(next, 1), true)
  assert.equal(isReplay(next, 2), false)
})

test('a replay can raise stars but never lower them, and never moves the trail on', () => {
  const s1 = stages[0]
  let p = applyStageRound(null, { stage: 1, stageId: s1.id, score: 300, answers: answers([true, true, true, true, true]) }, stages.length)
  p = applyStageRound(p, { stage: 2, stageId: stages[1].id, score: 20, answers: answers([true, false, false, false, false]) }, stages.length)
  const replayed = applyStageRound(p, { stage: 1, stageId: s1.id, score: 20, answers: answers([true, false, false, false, false]) }, stages.length)
  assert.equal(replayed.stars[1], 3)
  assert.equal(replayed.completed, 2)
  assert.equal(replayed.best, 300)
  const better = applyStageRound(p, { stage: 2, stageId: stages[1].id, score: 300, answers: answers([true, true, true, true, true]) }, stages.length)
  assert.equal(better.stars[2], 3)
  // Answered right first time on the replay: off the Second look list.
  assert.equal(better.missed.filter((k) => k.startsWith(`${stages[1].id}#`)).length, 0)
})

test('leaving a first play after an answer uses it up; reading only, or practice, does not', () => {
  assert.equal(leavingEndsFirstPlay({ mode: 'stage', answered: 1 }), true)
  assert.equal(leavingEndsFirstPlay({ mode: 'stage', answered: 4 }), true)
  // Only the text read, or the questions opened with nothing answered.
  assert.equal(leavingEndsFirstPlay({ mode: 'stage', answered: 0 }), false)
  // A replay and Second look are practice: leaving them costs nothing.
  assert.equal(leavingEndsFirstPlay({ mode: 'replay', answered: 3 }), false)
  assert.equal(leavingEndsFirstPlay({ mode: 'review', answered: 1 }), false)
})

test('a stage left early counts as played: stars out of the whole stage, only answered misses saved', () => {
  const s1 = stages[0]
  // Two answered (one right, one miss), then left.
  const left = applyStageRound(null, { stage: 1, stageId: s1.id, score: 20, answers: answers([true, false]), total: 5 }, stages.length)
  assert.equal(left.completed, 1)
  assert.equal(isReplay(left, 1), true, 'opening it again must be a replay, not a fresh first play')
  // One right of five is one star, not the three that "1 of 1" would give.
  assert.equal(left.stars[1], 1)
  assert.equal(left.best, 20)
  // The question missed is saved; the three never seen are not.
  assert.deepEqual(left.missed, [missedKey(s1.id, 1)])
  // Without `total`, stars stay out of the answers given (Second look rounds).
  assert.equal(applyStageRound(null, { stage: 1, stageId: s1.id, score: 20, answers: answers([true]) }, stages.length).stars[1], 3)
})

test('Second look lists saved misses with their texts, and a right answer clears one', () => {
  const s1 = stages[0]
  const p = applyStageRound(null, { stage: 1, stageId: s1.id, score: 0, answers: answers([false, true, true, true, false]) }, stages.length)
  const items = secondLookItems(p, stages)
  assert.deepEqual(items.map((i) => [i.stage.id, i.index]), [[s1.id, 0], [s1.id, 4]])
  const after = applySecondLook(p, [{ key: items[0].key, rightFirstTime: true }, { key: items[1].key, rightFirstTime: false }], stages.length)
  assert.deepEqual(after.missed, [items[1].key])
  // Second look touches nothing else.
  assert.equal(after.completed, p.completed)
  assert.deepEqual(after.stars, p.stars)
  // A key for a text that is no longer in the pack is skipped, not shown broken.
  assert.equal(secondLookItems({ missed: ['gone-text#2'] }, stages).length, 0)
})

/* ── The map ───────────────────────────────────────────────────── */

test('the map: chapter 1 open, the rest locked, stage 1 current', () => {
  const map = buildTrailMap(null, stages, STORY_TRAIL_CHAPTERS)
  assert.equal(map.chapters.length, STORY_TRAIL_CHAPTERS.length)
  assert.equal(map.currentStage, 1)
  assert.equal(map.currentChapter.id, STORY_TRAIL_CHAPTERS[0].id)
  assert.equal(map.chapters[0].locked, false)
  assert.ok(map.chapters.slice(1).every((c) => c.locked))
  assert.equal(map.chapters[0].nodes[0].state, 'current')
  assert.equal(map.totalStars, 0)
  assert.equal(map.chapters.flatMap((c) => c.nodes).length, stages.length)
})

test('the map shows the Second look stop only while something is saved for it', () => {
  const s1 = stages[0]
  const p = applyStageRound(null, { stage: 1, stageId: s1.id, score: 0, answers: answers([false, true, true, true, true]) }, stages.length)
  const map = buildTrailMap(p, stages, STORY_TRAIL_CHAPTERS)
  const stop = map.currentChapter.nodes.find((n) => n.kind === 'tricky')
  assert.ok(stop, 'no Second look stop')
  assert.equal(stop.label, 'Second look')
  assert.equal(stop.words, 1)
  assert.equal(map.chapters[0].nodes[0].state, 'done')
  assert.equal(map.chapters[0].nodes[0].stars, 2)
  assert.equal(totalStars(p), 2)
  const clear = applySecondLook(p, [{ key: missedKey(s1.id, 0), rightFirstTime: true }], stages.length)
  assert.ok(!buildTrailMap(clear, stages, STORY_TRAIL_CHAPTERS).currentChapter.nodes.some((n) => n.kind === 'tricky'))
})

test('a finished trail has no current stage and keeps every node playable', () => {
  const done = { completed: stages.length, stars: Object.fromEntries(stages.map((s) => [s.number, 3])), missed: [] }
  const map = buildTrailMap(done, stages, STORY_TRAIL_CHAPTERS)
  assert.equal(map.currentStage, null)
  assert.ok(map.chapters.flatMap((c) => c.nodes).every((n) => n.state === 'done'))
  assert.equal(map.totalStars, stages.length * 3)
})

/* ── stop names ─────────────────────────────────────────────────── */

test('every stage has a short stop name, and every name is a stage', () => {
  const ids = STORY_TRAIL_STAGES.map((s) => s.id)
  assert.deepEqual(Object.keys(STORY_TRAIL_STOP_NAMES).sort(), [...ids].sort())
  const names = ids.map(stopName)
  assert.equal(new Set(names).size, names.length, 'two stops share a name')
  for (const name of names) {
    assert.ok(name.length >= 3 && name.length <= 24, `"${name}" is not a short name`)
    assert.ok(name.split(' ').length <= 4, `"${name}" is more than four words`)
  }
  assert.equal(stopName('no-such-stage'), '')
})

test('a stop name never gives away the answer to one of its own questions', () => {
  const words = (text) => plainText(text).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean)
  const small = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'to', 'it', 'is', 'at', 'on', 'by', 'with', 'for', 'from'])
  for (const stage of STORY_TRAIL_STAGES) {
    const name = stopName(stage.id).toLowerCase()
    for (const q of stage.questions) {
      const answer = words(q.options[q.answer]).filter((w) => !small.has(w))
      if (!answer.length) continue
      // Every telling word of the right answer inside the name is a give-away.
      const told = answer.every((w) => words(name).includes(w))
      assert.ok(!told, `${stage.id}: the stop name "${stopName(stage.id)}" holds the answer to question ${q.n}`)
    }
  }
})

test('the map carries each stop name to its node', () => {
  const named = stages.map((s) => ({ ...s, title: stopName(s.id) }))
  const map = buildTrailMap({ completed: 0, stars: {}, missed: [] }, named, STORY_TRAIL_CHAPTERS)
  const nodes = map.chapters.flatMap((c) => c.nodes)
  assert.deepEqual(nodes.map((n) => n.title), named.map((s) => s.title))
  // A stage with no name has an empty title, and the map falls back to "Stage N".
  assert.equal(buildTrailMap({}, stages, STORY_TRAIL_CHAPTERS).chapters[0].nodes[0].title, '')
})

/* ── the yellow proof words ─────────────────────────────────────── */

test('the proof words are marked in the line they come from, and nowhere else', () => {
  const line = 'Bees live in  colonies. The swarm then __collects__ in a group on a branch. Done.'
  const runs = highlightedRuns(line, ['then collects in a group', 'not in this line'])
  assert.equal(runs.map((r) => r.text).join(''), plainText(line))
  assert.equal(runs.filter((r) => r.hit).map((r) => r.text).join(''), 'then collects in a group')
  // The paper's underline survives inside the marked part.
  assert.deepEqual(runs.find((r) => r.text === 'collects'), { text: 'collects', underline: true, bold: false, hit: true })
  assert.ok(highlightedRuns(line, []).every((r) => !r.hit))
  assert.ok(highlightedRuns(line, ['a line from another paragraph']).every((r) => !r.hit))
  // Spaces are compared loosely: the pack line has two, the proof has one.
  assert.equal(highlightedRuns(line, ['Bees live in colonies.']).filter((r) => r.hit).map((r) => r.text).join(''), 'Bees live in  colonies.')
})

test("every proof line in the pack is found in one of its text's paragraphs", () => {
  let checked = 0
  for (const stage of STORY_TRAIL_STAGES) {
    for (const q of stage.questions) {
      for (const proof of proofLines(q)) {
        const found = stage.paragraphs.some((p) => highlightedRuns(p, [proof]).some((r) => r.hit))
        assert.ok(found, `${stage.id} question ${q.n}: its proof line is not inside one paragraph, so nothing turns yellow`)
        checked += 1
      }
    }
  }
  assert.ok(checked > 40)
})

console.log(`story-trail — all ${passed} passed`)
