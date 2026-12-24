#!/usr/bin/env node
/**
 * Tests for the study-note block model + schema.
 * Run: npm run test:study-blocks  (also via npm run test:all)
 *
 * Guards two things in particular:
 *   1. Every block the editor can produce validates against the write schema.
 *   2. No block field is an array-of-arrays — Firestore rejects nested arrays,
 *      so keyterms/table rows must be maps, not tuples.
 */

const {
  blankStudyBlocks, newStudyBlock, STUDY_BLOCK_TYPES,
  buildStudyExcerpt, studyReadingTime, studySpeechText,
  studyBlocksByteSize, isStudyBlocksOverSize, STUDY_BLOCKS_MAX_BYTES,
} = await import('../src/features/notes/lib/studyBlocks.js')
const { publishProblems, hasNoteContent, learnersCanOpen } = await import('../src/features/notes/lib/publishCheck.js')
const { noteRemoved, putBack } = await import('../src/features/notes/lib/removedBlocks.js')
const { noteSignature, buildNoteDraft, parseNoteDraft } = await import('../src/features/notes/lib/noteDraftCore.js')
const { readFileSync } = await import('node:fs')
const { studyBlocksWriteSchema, coerceStudyBlocks } = await import('../src/features/notes/lib/studySchema.js')

let pass = 0, fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass++; console.log(`  ok  ${name}`) }
  catch (err) { fail++; failures.push({ name, err }); console.log(`  XX  ${name} — ${err.message}`) }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed') }

// Recursively confirm no array directly contains another array (Firestore rule).
function hasNestedArray(value) {
  if (Array.isArray(value)) {
    if (value.some(Array.isArray)) return true
    return value.some(hasNestedArray)
  }
  if (value && typeof value === 'object') return Object.values(value).some(hasNestedArray)
  return false
}

console.log('\nstudy blocks — schema + Firestore safety')

test('blankStudyBlocks() validates against the write schema', () => {
  studyBlocksWriteSchema.parse(blankStudyBlocks())
})

test('every block type validates and is Firestore-safe (no nested arrays)', () => {
  for (const type of STUDY_BLOCK_TYPES) {
    const block = newStudyBlock(type)
    studyBlocksWriteSchema.parse([block])
    assert(!hasNestedArray(block), `block "${type}" contains a nested array — Firestore will reject it`)
  }
})

test('keyterms rows are {term, def} maps (not tuples)', () => {
  const kt = newStudyBlock('keyterms')
  assert(kt.rows.every(r => r && typeof r === 'object' && !Array.isArray(r) && 'term' in r), 'keyterms rows must be maps')
})

test('table rows are {cells:[]} maps (not tuples)', () => {
  const tb = newStudyBlock('table')
  assert(tb.rows.every(r => r && typeof r === 'object' && Array.isArray(r.cells)), 'table rows must be {cells:[]} maps')
})

test('coerceStudyBlocks drops malformed blocks but keeps valid ones', () => {
  const out = coerceStudyBlocks([
    { type: 'paragraph', text: 'Keep me' },
    { type: 'bogus', whatever: 1 },
    null,
    { type: 'objectives' },                  // missing items → dropped
    { type: 'quiz', quizId: 'abc123' },
  ])
  assert(out.length === 2, `expected 2 valid blocks, got ${out.length}`)
  assert(out[0].type === 'paragraph' && out[1].type === 'quiz', 'wrong blocks survived')
})

test('coerceStudyBlocks returns [] for non-array input', () => {
  assert(coerceStudyBlocks(null).length === 0)
  assert(coerceStudyBlocks(undefined).length === 0)
  assert(coerceStudyBlocks('nope').length === 0)
})

test('helpers: excerpt is a string, reading time >= 1, speech includes the title', () => {
  const blocks = blankStudyBlocks()
  assert(typeof buildStudyExcerpt(blocks) === 'string', 'excerpt must be a string')
  assert(studyReadingTime(blocks) >= 1, 'reading time must be >= 1')
  assert(studySpeechText(blocks, 'My Topic').includes('My Topic'), 'speech text must include the title')
})

test('studyBlocksByteSize grows with content and is > 0', () => {
  const empty = studyBlocksByteSize([])
  const some  = studyBlocksByteSize(blankStudyBlocks())
  assert(empty >= 0 && some > empty, `expected size to grow: empty=${empty} some=${some}`)
})

test('isStudyBlocksOverSize is false for small notes, true past the cap', () => {
  assert(isStudyBlocksOverSize(blankStudyBlocks()) === false, 'a blank note must not be over size')
  const huge = [{ id: 'big', type: 'paragraph', text: 'x'.repeat(STUDY_BLOCKS_MAX_BYTES + 1000) }]
  assert(isStudyBlocksOverSize(huge) === true, 'a note past the byte cap must be flagged')
})

test('no shipped note is stopped by the publish check, and the starter note is', () => {
  for (const seed of ['grade4Seed', 'grade7Seed']) {
    const { notes } = JSON.parse(readFileSync(new URL(`../src/features/notes/seed/${seed}.json`, import.meta.url), 'utf8'))
    // The rest are held back by the import too: no learner page opens them.
    const shipped = notes.filter((n) => learnersCanOpen({ ...n, noteFormat: 'study' }))
    assert(shipped.length > notes.length / 2)
    for (const n of shipped) {
      const problems = publishProblems({ ...n, noteFormat: 'study' })
      assert(!problems.length, `${n.title}: ${problems[0]}`)
    }
  }
  const starter = { title: 'Leaves', subject: 'Integrated Science', noteFormat: 'study', blocks: blankStudyBlocks() }
  assert(publishProblems(starter).length > 0, 'a note that is only example words must not be published')
  assert(!hasNoteContent('study', starter), 'the starter blocks are not the author’s work')
  assert(publishProblems({ title: '', subject: '', noteFormat: 'rich_text', content: '<p> </p>' }).length === 3)
  assert(hasNoteContent('rich_text', { content: '<p>Words</p>' }) && !hasNoteContent('rich_text', { content: '<p></p>' }))
})

test('a note learners have no page for is not published', () => {
  const blocks = [{ id: 'a', type: 'paragraph', text: 'Leaves make food.' }]
  const note = { title: 'Leaves', subject: 'Integrated Science', noteFormat: 'study', blocks }
  assert(!learnersCanOpen(note) && publishProblems(note).length === 1)
  const fixed = { ...note, blocks: [...blocks, { id: 'k', type: 'keypoints', items: ['Leaves need light.'] }] }
  assert(learnersCanOpen(fixed) && publishProblems(fixed).length === 0)
  for (const other of [{ noteFormat: 'rich_text', content: '<p>Words</p>' }, { noteFormat: 'file', fileUrl: 'https://x/a.pdf' }]) {
    assert(!learnersCanOpen(other) && publishProblems({ ...note, ...other }).length === 1)
  }
  assert(learnersCanOpen({ slides: [{ t: 1 }] }), 'an old slide lesson opens in the lesson player')
})

test('deleted blocks go back to their own places, in any order', () => {
  const keyOf = (b) => b.id
  const start = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const remove = ({ blocks, removed }, id) => {
    const i = blocks.findIndex((b) => b.id === id)
    return {
      removed: noteRemoved(removed, { key: id, block: blocks[i], prevKey: i ? blocks[i - 1].id : null }),
      blocks: blocks.filter((b) => b.id !== id),
    }
  }
  const orders = [['b', 'c', 'a'], ['c', 'b', 'a'], ['a', 'b', 'c'], ['a', 'c', 'b']]
  for (const out of orders) for (const back of orders) {
    let state = { blocks: start, removed: [] }
    for (const id of out) state = remove(state, id)
    assert(state.blocks.map(keyOf).join('') === 'd')
    for (const id of back) state = putBack(state.removed, id, state.blocks, keyOf)
    assert(state.blocks.map(keyOf).join('') === 'abcd', `out ${out} back ${back}: ${state.blocks.map(keyOf).join('')}`)
    assert(!state.removed.length)
  }
})

test('a waiting draft knows whether its note has changed since', () => {
  const note = { title: 'Leaves', subject: 'Integrated Science', grade: 7, blocks: [{ type: 'paragraph', id: 'x', text: 'Hi' }] }
  assert(noteSignature(note) === noteSignature({ ...note, grade: '7', views: 9, blocks: [{ text: 'Hi', id: 'x', type: 'paragraph' }] }),
    'the order of the keys and other fields do not count')
  assert(noteSignature(note) !== noteSignature({ ...note, title: 'Roots' }))
  const draft = buildNoteDraft({ base: 'm', form: { noteFormat: 'study', blocks: [] }, now: 5 })
  assert(parseNoteDraft(JSON.stringify(draft)).savedAt === 5)
  assert(parseNoteDraft('{') === null && parseNoteDraft('{"v":1,"form":{}}') === null)
})

console.log(`\n─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) {
  for (const f of failures) console.error(`\n✖ ${f.name}\n  ${f.err.stack || f.err.message}`)
  process.exit(1)
}
