import assert from 'node:assert/strict'
import {
  subPartLabel,
  countPartBlanks,
  splitPartBlanks,
  normalizeSubPart,
  normalizeSubParts,
  sumSubPartMarks,
  hasSubParts,
  emptySubPart,
  partAnswerSpace,
  gluedBlanks,
  partPieces,
  SUBPART_FORMATS,
} from './questionParts.js'

// ── subPartLabel: a, b, c … z, aa ──────────────────────────────────────────
function runLabelTest() {
  assert.equal(subPartLabel(0), 'a')
  assert.equal(subPartLabel(1), 'b')
  assert.equal(subPartLabel(2), 'c')
  assert.equal(subPartLabel(25), 'z')
  assert.equal(subPartLabel(26), 'aa')
  assert.equal(subPartLabel(-1), '', 'negative index → empty label')
  assert.equal(subPartLabel(1.5), '', 'non-integer → empty label')
  console.log('runLabelTest passed')
}

// ── Blank detection: underscores, dots and ellipsis all count ──────────────
function runBlankTest() {
  assert.equal(countPartBlanks('called ____ here'), 1, 'underscore run = one blank')
  assert.equal(countPartBlanks('called .... here'), 1, 'dot run = one blank')
  assert.equal(countPartBlanks('called … here'), 1, 'ellipsis = one blank')
  assert.equal(countPartBlanks('a __ b __ c'), 2, 'two blanks counted')
  assert.equal(countPartBlanks('no blanks here'), 0)

  const segs = splitPartBlanks('Foods belong to the group called ____ today')
  assert.equal(segs.length, 2, 'one blank → two segments')
  assert.equal(segs[0], 'Foods belong to the group called ')
  assert.equal(segs[1], ' today')
  assert.deepEqual(splitPartBlanks(''), [''], 'empty text → ["" ]')
  console.log('runBlankTest passed')
}

// ── normalizeSubPart: defaults, aliases, clamps ────────────────────────────
function runNormalizeTest() {
  const def = normalizeSubPart({})
  assert.equal(def.text, '')
  assert.equal(def.answer, '')
  assert.equal(def.marks, 1, 'marks default to 1')
  assert.equal(def.answerFormat, 'inline', 'format defaults to inline')
  assert.equal(def.answerLines, null)

  // `prompt`/`correctAnswer` aliases (AI + lesson-activity convention).
  const aliased = normalizeSubPart({ prompt: 'P', correctAnswer: 'A', marks: 2 })
  assert.equal(aliased.text, 'P', 'prompt aliases text')
  assert.equal(aliased.answer, 'A', 'correctAnswer aliases answer')
  assert.equal(aliased.marks, 2)

  // Bad format falls back to inline; lines clamp to 0..20.
  assert.equal(normalizeSubPart({ answerFormat: 'bogus' }).answerFormat, 'inline')
  assert.equal(normalizeSubPart({ answerFormat: 'lines', answerLines: 99 }).answerLines, 20)
  // Read twice (saved, then laid out) and still "not set", so the paper prints
  // the usual lines and not an empty space.
  const once = normalizeSubPart({ answerFormat: 'lines' })
  assert.equal(normalizeSubPart(once).answerLines, null)
  assert.equal(normalizeSubPart({ answerFormat: 'lines', answerLines: 0 }).answerLines, null)
  assert.equal(normalizeSubPart({ marks: -3 }).marks, 1, 'negative marks fall back to default 1')
  assert.equal(normalizeSubPart({ marks: 5000 }).marks, 99, 'marks clamp to 99')
  assert.ok(SUBPART_FORMATS.has('inline') && SUBPART_FORMATS.has('lines') && SUBPART_FORMATS.has('none'))
  console.log('runNormalizeTest passed')
}

// ── normalizeSubParts / sumSubPartMarks / hasSubParts ──────────────────────
function runArrayTest() {
  assert.deepEqual(normalizeSubParts(null), [])
  assert.deepEqual(normalizeSubParts('x'), [])
  const parts = normalizeSubParts([
    { text: 'a', marks: 1 },
    null,
    { text: 'b', marks: 2 },
    'junk',
  ])
  assert.equal(parts.length, 2, 'non-object entries dropped')
  assert.equal(sumSubPartMarks([{ marks: 1 }, { marks: 1 }, { marks: 1 }]), 3, 'marks auto-sum')
  assert.equal(sumSubPartMarks([]), 0)

  assert.equal(hasSubParts({ subParts: [{ text: 'a' }] }), true)
  assert.equal(hasSubParts({ subParts: [] }), false)
  assert.equal(hasSubParts({}), false)
  assert.equal(hasSubParts({ subParts: 'x' }), false)

  const blank = emptySubPart()
  assert.equal(blank.answerFormat, 'inline')
  assert.equal(blank.marks, 1)
  console.log('runArrayTest passed')
}

// ── partAnswerSpace: how much room a part leaves ──────────────────────────
function runAnswerSpaceTest() {
  const space = (text, marks = 1, extra = {}) => {
    const s = partAnswerSpace({ text, marks, ...extra })
    return s.kind === 'lines' ? `lines ${s.count}` : s.kind
  }
  // A whole question: one full line for each mark.
  assert.equal(space('State ONE cause of lightning.'), 'lines 1')
  assert.equal(space('Give TWO ways people can protect themselves from lightning.', 2), 'lines 2')
  assert.equal(space('Describe the process of fertilisation in a flowering plant.', 3), 'lines 3')
  assert.equal(space('Name the largest organ'), 'lines 1', 'the full stop may be missing')
  assert.equal(space('How many mandazi were left?', 0), 'lines 1', 'no marks still leaves a line')
  assert.equal(space('Explain.', 40), 'lines 10', 'a long question stops at ten')
  // A sentence to complete, and a sum, keep the short gap.
  assert.equal(space('The heart pumps ____ around the body.'), 'blanks')
  assert.equal(space('Foods such as meat belong to the group called ____.', 2), 'blanks')
  assert.equal(space('Foods such as meat belong to the group called'), 'after')
  assert.equal(space('3.47 + 2.86', 2), 'after')
  assert.equal(space('Work out 3/5 + 1/5.'), 'after')
  assert.equal(space('Half of 60 ='), 'after')
  assert.equal(space('3.47 + 2.86', 4), 'lines 4', 'a sum with marks for working gets the room')
  assert.equal(space(''), 'after')
  // A gap typed after a finished question cannot hold two answers.
  assert.equal(space('State one use of a stain. ____'), 'blanks')
  const two = partAnswerSpace({ text: 'Give TWO uses of a stain. ____', marks: 2 })
  assert.deepEqual(two, { kind: 'lines', text: 'Give TWO uses of a stain.', count: 2 })
  // What the teacher chose wins.
  assert.equal(space('Describe it.', 3, { answerFormat: 'none' }), 'none')
  assert.equal(space('Describe it.', 3, { answerFormat: 'lines', answerLines: 6 }), 'lines 6')
  assert.equal(space('Describe it.', 3, { answerFormat: 'lines' }), 'lines 2')
  console.log('runAnswerSpaceTest passed')
}

function runGluedBlanksTest() {
  assert.deepEqual(gluedBlanks(['Food goes to the ', '.']), [
    { text: 'Food goes to ' }, { before: 'the ', index: 0, after: '.' },
  ])
  assert.deepEqual(gluedBlanks(['', ' and ', ' are gases']), [
    { before: '', index: 0, after: '' }, { text: ' ' }, { before: 'and ', index: 1, after: '' }, { text: ' are gases' },
  ])
  // The marks stay with the last word, or with the gap that ends the part.
  assert.deepEqual(partPieces({ kind: 'lines', text: 'Say one advantage to the plant.' }, 1), [
    { text: 'Say one advantage to the ' }, { text: 'plant.', marks: 1 },
  ])
  assert.deepEqual(partPieces({ kind: 'after', text: '3 + 4' }, 2), [{ text: '3 + ' }, { before: '4 ', index: 0, after: '', marks: 2 }])
  assert.deepEqual(partPieces({ kind: 'none', text: 'On the diagram.' }), [{ text: 'On the diagram.' }])
  assert.deepEqual(gluedBlanks(['No gap here']), [{ text: 'No gap here' }])
  console.log('runGluedBlanksTest passed')
}

runLabelTest()
runBlankTest()
runNormalizeTest()
runArrayTest()
runAnswerSpaceTest()
runGluedBlanksTest()
console.log('All questionParts tests passed ✔')
