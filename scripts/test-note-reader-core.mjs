/**
 * Tests for src/features/notes/reader/readerCore.js — the pure logic of
 * the prototype-v3 note reader engine (learner redesign step 3): the
 * reader-note gate, mode visibility, keyword tokenizing/glossary,
 * paced-reveal steps, label-diagram scoring, and the meta estimate.
 */
import assert from 'node:assert/strict'
import {
  READER_BLOCK_TYPES,
  isReaderNote,
  blockVisibleInMode,
  blockPlacement,
  planNoteView,
  buildNoteSearchText,
  matchesNoteSearch,
  PLACEMENT,
  normalizeKeyword,
  buildGlossary,
  tokenizeInline,
  plainInline,
  assignRevealSteps,
  visibleAtStep,
  readerMeta,
  reviseMinutes,
  scoreLabelPlacement,
  labelSlotKey,
  labelBankOrder,
  scrollProgress,
  splitFractions,
  fractionSpeech,
  joinWordEndings, groupPuffBoxes, puffBox, puffParts, stripCalloutLabel, firstTryScore, nearestEmptySlot, noteSearchWords,
} from '../src/features/notes/reader/readerCore.js'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

// ── Gate ─────────────────────────────────────────────────────────────
test('isReaderNote: true only when an interactive reader block is present', () => {
  assert.equal(isReaderNote([{ type: 'paragraph', text: 'x' }]), false)
  assert.equal(isReaderNote([{ type: 'paragraph', text: 'x' }, { type: 'practice', q: '', options: [] }]), true)
  assert.equal(isReaderNote([{ type: 'glossary', entries: [] }]), true)
  assert.equal(isReaderNote([]), false)
  assert.equal(isReaderNote(null), false)
})

test('every reader block type gates the note into the engine', () => {
  for (const type of READER_BLOCK_TYPES) {
    assert.equal(isReaderNote([{ type }]), true, type)
  }
})

// ── Modes: one content source, two views ─────────────────────────────
test('Learn hides keypoints; Revise hoists them', () => {
  assert.equal(blockPlacement('keypoints', 'learn'), PLACEMENT.HIDDEN)
  assert.equal(blockPlacement('keypoints', 'revise'), PLACEMENT.TOP)
  assert.equal(blockVisibleInMode('keypoints', 'learn'), false)
  assert.equal(blockVisibleInMode('keypoints', 'revise'), true)
})

test('Revise collapses the exercises rather than deleting them', () => {
  for (const t of ['practice', 'sectioncheck']) {
    assert.equal(blockPlacement(t, 'learn'), PLACEMENT.MAIN, t)
    assert.equal(blockPlacement(t, 'revise'), PLACEMENT.PRACTICE, t)
    // Collapsed is not "on the page": the revise-time estimate must not
    // charge the learner for an accordion they never opened.
    assert.equal(blockVisibleInMode(t, 'revise'), false, t)
  }
})

test('Revise hides the one surface that leaves the note', () => {
  // The quiz navigates to /quiz/:id, so it ends the revision read.
  assert.equal(blockPlacement('quiz', 'learn'), PLACEMENT.MAIN)
  assert.equal(blockPlacement('quiz', 'revise'), PLACEMENT.HIDDEN)
})

test('Revise keeps the label diagram — it is a figure, not just a game', () => {
  // Hiding it threw away the labelled picture along with the exercise, and
  // for a topic examined as a labelled diagram that picture is the point of
  // revising. It never navigates away, so leaving it in costs nothing.
  for (const mode of ['learn', 'revise']) {
    assert.equal(blockPlacement('labeldiagram', mode), PLACEMENT.MAIN, mode)
    assert.equal(blockVisibleInMode('labeldiagram', mode), true, mode)
  }
})

test('tap-to-reveal cards read in both modes', () => {
  // `quickcheck` is a reveal card, not an exercise — Revise keeps it and
  // shows it open (the engine passes `revealed`), because revision must
  // not make a learner re-earn an answer they already worked through.
  assert.equal(blockPlacement('quickcheck', 'learn'), PLACEMENT.MAIN)
  assert.equal(blockPlacement('quickcheck', 'revise'), PLACEMENT.MAIN)
})

test('content blocks read in both modes', () => {
  for (const t of ['paragraph', 'heading', 'tip', 'keyterms', 'tapexplore', 'flow']) {
    assert.equal(blockVisibleInMode(t, 'learn'), true, t)
    assert.equal(blockVisibleInMode(t, 'revise'), true, t)
  }
})

// ── planNoteView ─────────────────────────────────────────────────────
const TWO_VIEW_BLOCKS = [
  { type: 'paragraph', text: 'Intro' },
  { type: 'heading', level: 2, text: 'One' },
  { type: 'paragraph', text: 'Body one' },
  { type: 'practice', q: 'p', options: [] },
  { type: 'heading', level: 2, text: 'Two' },
  { type: 'sectioncheck', q: 'c', options: [] },
  { type: 'keypoints', items: ['Photosynthesis needs sunlight'] },
  { type: 'quiz', quizId: 'q1' },
]

test('planNoteView: Learn places everything but the key points in the body', () => {
  const plan = planNoteView(TWO_VIEW_BLOCKS, 'learn')
  assert.equal(plan.top.length, 0)
  assert.equal(plan.practice.length, 0)
  assert.equal(plan.main.length, TWO_VIEW_BLOCKS.length - 1) // keypoints hidden
  assert.equal(plan.maxStep, 2)
  assert.ok(!plan.main.some((e) => e.block.type === 'keypoints'))
})

test('planNoteView: Revise hoists, collapses and hides — same blocks', () => {
  const plan = planNoteView(TWO_VIEW_BLOCKS, 'revise')
  assert.deepEqual(plan.top.map((e) => e.block.type), ['keypoints'])
  assert.deepEqual(plan.practice.map((e) => e.block.type), ['practice', 'sectioncheck'])
  // Section "Two" holds only a sectioncheck (collapsed), the keypoints
  // (hoisted) and the quiz (hidden), so Revise leaves nothing under its
  // heading and the heading goes with it — see the empty-section tests.
  assert.deepEqual(plan.main.map((e) => e.block.type), ['paragraph', 'heading', 'paragraph'])
  // Every authored block is still accounted for: placed somewhere, or the
  // one type Revise drops. Nothing is invented, nothing is lost — the
  // dropped HEADING is chrome for content that moved, not content.
  const placed = [...plan.top, ...plan.main, ...plan.practice].length
  assert.equal(placed, TWO_VIEW_BLOCKS.length - 2) // quiz hidden, heading "Two" emptied
})

test('planNoteView: a section that renders in both doorways keeps its number', () => {
  const nums = (mode) =>
    planNoteView(TWO_VIEW_BLOCKS, mode).main
      .filter((e) => e.sectionNumber != null)
      .map((e) => e.sectionNumber)
  assert.deepEqual(nums('learn'), [1, 2])
  // Section 2 is emptied by Revise, so it is absent — and section 1 is
  // still 1. Numbers are never recompacted: renumbering would make the
  // same heading a different number depending on the doorway, which is
  // exactly what stable numbering exists to prevent.
  assert.deepEqual(nums('revise'), [1])
})

// ── empty sections ───────────────────────────────────────────────────
// The live bug: "4 Label the diagram ✏️" rendered as a numbered heading
// with a gap under it, because the section held one `labeldiagram` block
// and Revise hid that type. A mode hides block TYPES, not sections.

test('planNoteView: drops a heading this mode left with nothing under it', () => {
  const blocks = [
    { type: 'heading', level: 2, text: 'Has content' },
    { type: 'paragraph', text: 'Body' },
    { type: 'heading', level: 2, text: 'Emptied' },
    { type: 'quiz', quizId: 'q1' }, // hidden in Revise
  ]
  assert.deepEqual(
    planNoteView(blocks, 'learn').main.map((e) => e.block.text || e.block.type),
    ['Has content', 'Body', 'Emptied', 'quiz'],
  )
  assert.deepEqual(
    planNoteView(blocks, 'revise').main.map((e) => e.block.text || e.block.type),
    ['Has content', 'Body'],
  )
})

test('planNoteView: a trailing heading with nothing after it is dropped', () => {
  const blocks = [
    { type: 'paragraph', text: 'Intro' },
    { type: 'heading', level: 2, text: 'Dangling' },
  ]
  for (const mode of ['learn', 'revise']) {
    assert.deepEqual(
      planNoteView(blocks, mode).main.map((e) => e.block.type),
      ['paragraph'],
      mode,
    )
  }
})

test('planNoteView: a sub-heading counts as content and keeps its section', () => {
  // Only level-2 headings open a section, so a level-3 heading under one
  // is content — a section that holds just a sub-heading is not empty.
  const blocks = [
    { type: 'heading', level: 2, text: 'Section' },
    { type: 'heading', level: 3, text: 'Sub' },
  ]
  assert.deepEqual(
    planNoteView(blocks, 'revise').main.map((e) => e.block.text),
    ['Section', 'Sub'],
  )
})

test('planNoteView: consecutive headings drop only the ones left empty', () => {
  const blocks = [
    { type: 'heading', level: 2, text: 'A' },
    { type: 'heading', level: 2, text: 'B' },
    { type: 'paragraph', text: 'Body' },
  ]
  assert.deepEqual(
    planNoteView(blocks, 'revise').main.map((e) => e.block.text || e.block.type),
    ['B', 'Body'],
  )
})

test('planNoteView: the Digestive System label section survives Revise', () => {
  // The exact shape that shipped broken: one labeldiagram under its own
  // heading. Both must be on the page in both doorways.
  const blocks = [
    { type: 'heading', level: 2, text: 'Label the diagram ✏️' },
    {
      type: 'labeldiagram',
      url: '/notes/g7-sci-1-1-label.jpg',
      items: [{ label: 'Mouth', x: 0.187, y: 0.188 }, { label: 'Liver', x: 0.143, y: 0.489 }],
    },
  ]
  for (const mode of ['learn', 'revise']) {
    assert.deepEqual(
      planNoteView(blocks, mode).main.map((e) => e.block.type),
      ['heading', 'labeldiagram'],
      mode,
    )
  }
})

test('planNoteView: steps let Learn pace the body one section at a time', () => {
  const plan = planNoteView(TWO_VIEW_BLOCKS, 'learn')
  const atStep = (n) => plan.main.filter((e) => e.step <= n).map((e) => e.block.type)
  assert.deepEqual(atStep(0), ['paragraph'])
  assert.deepEqual(atStep(1), ['paragraph', 'heading', 'paragraph', 'practice'])
  assert.equal(atStep(2).length, plan.main.length)
})

test('planNoteView survives a malformed note', () => {
  const plan = planNoteView([null, undefined, { type: 'paragraph', text: 'x' }], 'revise')
  assert.equal(plan.main.length, 1)
  assert.deepEqual(planNoteView(null, 'learn'), { top: [], main: [], practice: [], maxStep: 0 })
})

// ── Hub search ───────────────────────────────────────────────────────
test('buildNoteSearchText indexes title, subject, headings and key points', () => {
  const text = buildNoteSearchText(
    { title: 'The Digestive System', subject: 'Science' },
    TWO_VIEW_BLOCKS,
  )
  assert.ok(text.includes('digestive system'))
  assert.ok(text.includes('science'))
  assert.ok(text.includes('one'))          // heading
  assert.ok(text.includes('photosynthesis')) // key point — the acceptance check
  assert.ok(!text.includes('Body one'))    // body prose is deliberately out
  assert.equal(text, text.toLowerCase())
})

test('buildNoteSearchText strips inline marks so a keyword still matches', () => {
  const text = buildNoteSearchText({ title: 'T' }, [
    { type: 'keypoints', items: ['A **[[conjunction]]** joins two ideas'] },
  ])
  assert.ok(text.includes('conjunction joins two ideas'))
  assert.ok(!text.includes('[['))
})

test('matchesNoteSearch requires every term (AND), in any order', () => {
  const hay = buildNoteSearchText({ title: 'Digestive System', subject: 'Science' }, [])
  assert.equal(matchesNoteSearch(hay, ''), true)
  assert.equal(matchesNoteSearch(hay, 'digestive'), true)
  assert.equal(matchesNoteSearch(hay, 'science digestive'), true)
  assert.equal(matchesNoteSearch(hay, 'digestive science'), true)
  assert.equal(matchesNoteSearch(hay, 'digestive maths'), false)
})

// ── Keywords ─────────────────────────────────────────────────────────
test('normalizeKeyword folds case and ellipsis spacing', () => {
  assert.equal(normalizeKeyword('Either…or'), 'either … or')
  assert.equal(normalizeKeyword('  SO  '), 'so')
  assert.equal(normalizeKeyword('not  only …  but also'), 'not only … but also')
})

test('buildGlossary indexes entries by normalised word', () => {
  const g = buildGlossary([
    { type: 'paragraph', text: 'x' },
    { type: 'glossary', entries: [{ word: 'Because', meaning: 'gives the reason' }] },
    { type: 'glossary', entries: [{ word: 'either … or', meaning: 'a choice pair' }] },
  ])
  assert.equal(g.get('because').meaning, 'gives the reason')
  assert.equal(g.get(normalizeKeyword('Either…Or')).meaning, 'a choice pair')
  assert.equal(g.size, 2)
})

test('tokenizeInline splits text, bold and keyword marks', () => {
  assert.deepEqual(tokenizeInline('A [[conjunction]] is a **joining word**.'), [
    { t: 'text', v: 'A ' },
    { t: 'kw', v: 'conjunction' },
    { t: 'text', v: ' is a ' },
    { t: 'bold', v: 'joining word' },
    { t: 'text', v: '.' },
  ])
  assert.deepEqual(tokenizeInline('plain'), [{ t: 'text', v: 'plain' }])
  assert.deepEqual(tokenizeInline(''), [])
  assert.equal(plainInline('**b** and [[kw]]'), 'b and kw')
})

// ── Paced reveal ─────────────────────────────────────────────────────
test('assignRevealSteps breaks at level-2 headings; intro is step 0', () => {
  const blocks = [
    { type: 'paragraph', text: 'intro' },
    { type: 'heading', level: 2, text: 'One' },
    { type: 'paragraph', text: 'a' },
    { type: 'heading', level: 3, text: 'sub' }, // level 3 never breaks
    { type: 'heading', level: 2, text: 'Two' },
    { type: 'sectioncheck', q: 'x', options: [], remediation: { explain: '', retryQ: '', retryOptions: [] } },
  ]
  const { steps, maxStep } = assignRevealSteps(blocks)
  assert.deepEqual(steps, [0, 1, 1, 1, 2, 2])
  assert.equal(maxStep, 2)
  assert.equal(visibleAtStep(blocks, steps, 0).length, 1)
  assert.equal(visibleAtStep(blocks, steps, 1).length, 4)
  assert.equal(visibleAtStep(blocks, steps, 2).length, 6)
})

// ── Meta ─────────────────────────────────────────────────────────────
test('readerMeta counts sections and never reports zero minutes', () => {
  const meta = readerMeta([
    { type: 'heading', level: 2, text: 'One' },
    { type: 'paragraph', text: 'short text here' },
    { type: 'practice', q: 'q', options: [] },
  ])
  assert.equal(meta.sections, 1)
  assert.ok(meta.minutes >= 1)
  assert.deepEqual(readerMeta([]), { minutes: 1, sections: 1 })
})

test('reviseMinutes counts only revise-visible blocks and never reports zero', () => {
  const longText = Array.from({ length: 360 }, () => 'word').join(' ') // ≈2 min at 180wpm
  // Practice is revision-hidden — a note that is mostly exercises still
  // revises quickly; keypoints are what the pass actually reads.
  const minutes = reviseMinutes([
    { type: 'keypoints', items: [longText] },
    { type: 'practice', q: longText, options: [] },
  ])
  assert.equal(minutes, 2)
  assert.equal(reviseMinutes([]), 1)
  assert.ok(reviseMinutes([{ type: 'practice', q: longText, options: [] }]) === 1)
})

// ── Label diagram ────────────────────────────────────────────────────
const ITEMS = [
  { key: 'mouth', label: 'Mouth', x: 0.2, y: 0.2 },
  { key: 'liver', label: 'Liver', x: 0.1, y: 0.5 },
  { key: 'anus', label: 'Anus', x: 0.8, y: 0.9 },
]

test('scoreLabelPlacement judges only placed slots and detects perfection', () => {
  let r = scoreLabelPlacement(ITEMS, { mouth: 'Mouth' })
  assert.deepEqual({ placed: r.placed, correct: r.correct, total: r.total, perfect: r.perfect }, { placed: 1, correct: 1, total: 3, perfect: false })
  r = scoreLabelPlacement(ITEMS, { mouth: 'Mouth', liver: 'Anus', anus: 'Liver' })
  assert.equal(r.correct, 1)
  assert.equal(r.verdicts.liver, false)
  r = scoreLabelPlacement(ITEMS, { mouth: 'Mouth', liver: 'Liver', anus: 'Anus' })
  assert.equal(r.perfect, true)
})

test('labelSlotKey falls back to the label; bank order is alphabetical (never slot order)', () => {
  assert.equal(labelSlotKey({ key: 'k', label: 'L' }), 'k')
  assert.equal(labelSlotKey({ label: 'L' }), 'L')
  assert.deepEqual(labelBankOrder(ITEMS), ['Anus', 'Liver', 'Mouth'])
})

// ── Progress ─────────────────────────────────────────────────────────
test('scrollProgress clamps to 0–100 and survives a zero-height page', () => {
  assert.equal(scrollProgress(0, 1000), 0)
  assert.equal(scrollProgress(500, 1000), 50)
  assert.equal(scrollProgress(2000, 1000), 100)
  assert.equal(scrollProgress(10, 0), 0)
  assert.equal(scrollProgress(NaN, 100), 0)
})

// ── Fractions ────────────────────────────────────────────────────────
test('splitFractions finds simple and mixed fractions inside text', () => {
  assert.deepEqual(splitFractions('3/4'), [{ t: 'frac', whole: '', num: '3', den: '4', v: '3/4' }])
  const parts = splitFractions('Add 2 3/4 and 1/8 now')
  assert.deepEqual(parts.map((p) => p.t), ['text', 'frac', 'text', 'frac', 'text'])
  assert.equal(parts[1].whole, '2')
  assert.equal(parts[1].num, '3')
  assert.equal(parts[3].v, '1/8')
  assert.equal(parts[4].v, ' now')
  const ops = splitFractions('3/4 × 2/5 = 3/10')
  assert.deepEqual(ops.filter((p) => p.t === 'frac').map((p) => p.v), ['3/4', '2/5', '3/10'])
})

test('splitFractions leaves dates and plain text alone', () => {
  assert.deepEqual(splitFractions('1/2/2026'), [{ t: 'text', v: '1/2/2026' }])
  assert.deepEqual(splitFractions('no fractions here'), [{ t: 'text', v: 'no fractions here' }])
  assert.deepEqual(splitFractions(''), [])
})

test('fractionSpeech reads fractions aloud for screen readers', () => {
  assert.equal(fractionSpeech({ whole: '', num: '3', den: '4' }), '3 over 4')
  assert.equal(fractionSpeech({ whole: '2', num: '1', den: '2' }), '2 and 1 over 2')
})

// ── Words, labels and first tries ────────────────────────────────────
test('letters written after a keyword join it, and the meaning is looked up by the word', () => {
  assert.deepEqual(joinWordEndings(tokenizeInline('Some [[disease]]s spread.')).map((t) => [t.t, t.v, t.tail || '']),
    [['text', 'Some ', ''], ['kw', 'disease', 's'], ['text', ' spread.', '']])
  assert.equal(joinWordEndings(tokenizeInline('A [[cell]], then'))[1].tail || '', '')
  assert.deepEqual(joinWordEndings(tokenizeInline('[[cell]]s')).length, 1)
})

test('stripCalloutLabel takes off only the box label it is given', () => {
  assert.equal(stripCalloutLabel('Exam alert: do not mix them up.', ['Exam alert']), 'Do not mix them up.')
  assert.equal(stripCalloutLabel('**Note:** water is wet', ['Note', 'Remember']), 'Water is wet')
  assert.equal(stripCalloutLabel('Notes are short.', ['Note']), 'Notes are short.')
  assert.equal(stripCalloutLabel('Exam alert:', ['Exam alert']), 'Exam alert:')
  assert.equal(stripCalloutLabel(undefined, ['Note']), '')
})

test('puffBox: Puff speaks a tip and a question; a fact and an exam alert stay plain', () => {
  const head = (block) => { const { says, lead, lines } = puffBox(block); return [says, lead, lines] }
  assert.deepEqual(head({ type: 'tip', lines: ['Draw it.'] }), [true, 'Puff’s tip:', ['Draw it.']])
  assert.deepEqual(head({ type: 'think', lines: ['Why?'] }), [true, 'Think first:', ['Why?']])
  assert.deepEqual(head({ type: 'exam', q: 'Exam alert: say why.', a: 'Always.' }), [false, 'Exam alert!', ['Say why.', 'Always.']])
  assert.deepEqual(head({ type: 'note', lines: ['Note: water is wet', 'Note this.'] }), [false, 'Remember:', ['Water is wet', 'Note this.']])
  assert.deepEqual(head({ type: 'note', lines: ['**Did you know?** Bats eat fruit.', 'And figs.'] }), [false, 'Did you know?', ['Bats eat fruit.', 'And figs.']])
  assert.deepEqual(head({ type: 'note', lines: ['**Did you know?**'] }), [false, 'Remember:', ['**Did you know?**']])
  assert.deepEqual(head({ type: 'note' }), [false, 'Remember:', []])
  for (const other of [{ type: 'paragraph', text: 'x' }, {}, null, undefined]) assert.equal(puffBox(other), null)
})

test('groupPuffBoxes and puffParts: boxes that stand together are one group, in order', () => {
  const [p, n, t, k, e] = ['paragraph', 'note', 'think', 'tip', 'exam'].map((type) => ({ type }))
  assert.deepEqual(groupPuffBoxes([n, n, t, p, k, p, p, e, null, e]), [[n, n, t], [p], [k], [p], [p], [e], [null], [e]])
  assert.deepEqual(groupPuffBoxes([{ block: n }, { block: t }], (x) => x.block), [[{ block: n }, { block: t }]])
  assert.deepEqual(groupPuffBoxes(undefined), [])
  const shape = (blocks) => puffParts(blocks).map(({ says, boxes }) => [says, boxes.map((b) => b.type)])
  assert.deepEqual(shape([n, n, t]), [[false, ['note', 'note']], [true, ['think']]])
  assert.deepEqual(shape([t, k]), [[true, ['think', 'tip']]])
  assert.deepEqual(shape([t, n, k]), [[true, ['think']], [false, ['note']], [true, ['tip']]])
})

test('firstTryScore counts only what was answered, and lists the missed sections once', () => {
  assert.equal(firstTryScore({}), null)
  assert.deepEqual(firstTryScore({ 3: { ok: true, step: 1 }, 9: { ok: false, step: 4 }, 7: { ok: false, step: 2 }, 8: { ok: false, step: 2 } }),
    { total: 4, right: 1, missed: [2, 4] })
})

test('a tap near an empty label box finds it; a far one or a filled box does not', () => {
  const items = [{ key: 'a', x: 0.1, y: 0.1 }, { key: 'b', x: 0.3, y: 0.1 }]
  const at = (x, y) => ({ x, y, width: 300, height: 200 })
  assert.equal(nearestEmptySlot(items, {}, at(50, 25)), 'a')
  assert.equal(nearestEmptySlot(items, { a: 'x' }, at(65, 25)), 'b')
  assert.equal(nearestEmptySlot(items, {}, at(250, 180)), null)
  assert.equal(nearestEmptySlot(items, {}, { x: 1, y: 1, width: 0, height: 0 }), null)
})

test('noteSearchWords is the different words of headings and key points, once each', () => {
  const words = noteSearchWords([
    { type: 'heading', text: 'The [[heart]] and the blood' }, { type: 'paragraph', text: 'hidden' },
    { type: 'keypoints', items: ['The heart pumps **blood**.'] },
  ])
  assert.equal(words, 'the heart and blood pumps')
})

console.log(`\n✓ note-reader-core — ${passed} tests passed`)
