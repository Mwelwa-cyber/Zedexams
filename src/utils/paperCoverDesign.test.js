/**
 * Cover pages — the pure half.
 *
 * What these pin:
 *
 *   1. A paper that never asked for a cover resolves to none, and so does the
 *      marking key whatever the paper asked for.
 *   2. Each cover prints the paper's own details — and only the name lines the
 *      paper shows, only the instructions the teacher wrote.
 *   3. The page break is the cover's own, and the cover is never forced to stay
 *      whole (a long cover must be able to spill, not jump off page 1).
 *   4. Nothing of an examination council is ever printed, and nothing is filled
 *      or coloured, so every cover prints in black and white.
 *
 * Run:  node src/utils/paperCoverDesign.test.js
 */

import assert from 'node:assert/strict'
import {
  COVER_DESIGNS,
  COVER_DESIGN_CSS,
  DEFAULT_COVER_DESIGN,
  buildCoverTree,
  coverDesignLabel,
  coverDurationText,
  coverInstructionLines,
  coverTreeToHtml,
  firstPageFormFields,
  firstPageFromForm,
  normalizeFirstPage,
  resolveCoverDesign,
  titleWithoutLevel,
} from './paperCoverDesign.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ✓ ${name}`)
  } catch (err) {
    console.error(`  ✗ ${name}`)
    console.error(err)
    process.exitCode = 1
  }
}

const COVER = {
  kind: 'cover',
  design: 'classic',
  accent: '#111111',
  schoolName: 'Jemareen Academy',
  schoolLogoUrl: 'https://example.test/badge.png',
  motto: 'Learn and serve',
  title: 'GRADE 4 END OF TERM 1 TEST - 2026',
  levelHeading: 'GRADE 4',
  levelLabel: 'Grade 4',
  testLine: 'END OF TERM 1 TEST - 2026',
  subject: 'INTEGRATED SCIENCE',
  subjectLabel: 'Integrated Science',
  paperName: 'PAPER 1',
  durationMinutes: 60,
  totalMarks: 20,
  showMarks: true,
  fields: [{ key: 'name', label: 'Name' }, { key: 'classField', label: 'Class' }, { key: 'date', label: 'Date' }],
  instructions: ['Answer all the questions.', 'Use a pen.'],
  sections: [{ label: 'Section A', marks: 10 }, { label: 'Section B', marks: 10 }],
  questionCount: 20,
  minHeightMm: 250,
  mode: 'paper',
}
const htmlOf = (design, extra = {}) => coverTreeToHtml(buildCoverTree({ ...COVER, design, ...extra }))
const ALL = COVER_DESIGNS.map((d) => d.id)

console.log('\n— a cover is opt-in —')

test('a paper with no firstPage has no cover', () => {
  assert.equal(resolveCoverDesign(undefined), null)
  assert.equal(resolveCoverDesign({}), null)
  assert.equal(resolveCoverDesign({ kind: 'header', cover: 'bold' }), null)
  assert.deepEqual(normalizeFirstPage(null), { kind: 'header', cover: DEFAULT_COVER_DESIGN })
})

test('a chosen cover resolves, and an unknown one falls back to Cover A', () => {
  assert.equal(resolveCoverDesign({ kind: 'cover', cover: 'sidebar' }), 'sidebar')
  assert.equal(resolveCoverDesign({ kind: 'cover', cover: 'neon' }), 'classic')
  assert.equal(resolveCoverDesign({ kind: 'cover' }), 'classic')
})

test('the marking key never gets a cover', () => {
  assert.equal(resolveCoverDesign({ kind: 'cover', cover: 'bold' }, 'scheme'), null)
  assert.equal(resolveCoverDesign({ kind: 'cover', cover: 'bold' }, 'paper'), 'bold')
})

test('the form fields and the saved map round-trip', () => {
  const form = { firstPageKind: 'cover', coverDesign: 'banner' }
  const saved = { firstPage: firstPageFromForm(form) }
  assert.deepEqual(saved.firstPage, { kind: 'cover', cover: 'banner' })
  assert.deepEqual(firstPageFormFields(saved), form)
  assert.deepEqual(firstPageFormFields({}), { firstPageKind: 'header', coverDesign: 'classic' })
})

test('the five covers are A to E, in order', () => {
  assert.deepEqual(ALL, ['classic', 'framed', 'bold', 'banner', 'sidebar'])
  assert.deepEqual(COVER_DESIGNS.map((d) => d.letter), ['Cover A', 'Cover B', 'Cover C', 'Cover D', 'Cover E'])
  assert.equal(coverDesignLabel('framed'), 'Cover B · Framed')
})

console.log('\n— helpers —')

test('the title is cut into its level and its test line, not derived twice', () => {
  assert.equal(titleWithoutLevel('GRADE 4 END OF TERM 1 TEST - 2026', 'GRADE 4'), 'END OF TERM 1 TEST - 2026')
  assert.equal(titleWithoutLevel('RECEPTION WEEKLY TEST - 2026', 'RECEPTION'), 'WEEKLY TEST - 2026')
  assert.equal(titleWithoutLevel('MOCK EXAMINATION - 2026', ''), 'MOCK EXAMINATION - 2026')
  // "GRADE 4" must not eat the front of "GRADE 40…" or a title that merely starts alike.
  assert.equal(titleWithoutLevel('GRADE 40 TEST', 'GRADE 4'), 'GRADE 40 TEST')
})

test('one line of the instructions field is one instruction, and typed numbering is dropped', () => {
  assert.deepEqual(coverInstructionLines('1. Answer all questions.\n2) Use a pen.\n\n- Write neatly.\n(a) Check your work.'),
    ['Answer all questions.', 'Use a pen.', 'Write neatly.', 'Check your work.'])
  assert.deepEqual(coverInstructionLines('Answer ALL the questions in Section A.'), ['Answer ALL the questions in Section A.'])
  // A sentence that merely begins with a one-letter word is not numbering.
  assert.deepEqual(coverInstructionLines('A pen must be used.'), ['A pen must be used.'])
  assert.deepEqual(coverInstructionLines(''), [])
  assert.deepEqual(coverInstructionLines(null), [])
})

test('the duration reads in words a learner reads', () => {
  assert.equal(coverDurationText(60), '60 minutes')
  assert.equal(coverDurationText(0), '')
})

console.log('\n— what every cover prints —')

test('only a cover block builds a cover', () => {
  assert.equal(buildCoverTree({ kind: 'header' }), null)
  assert.equal(buildCoverTree({ ...COVER, design: 'neon' }), null)
  assert.equal(coverTreeToHtml(null), '')
})

test('every cover prints the school, the subject, the test, the name lines and the instructions', () => {
  for (const id of ALL) {
    const html = htmlOf(id)
    assert.match(html, new RegExp(`^<div class="pcv pcv-d-${id}" style="--pcv-accent:#111111;min-height:250mm">`), `${id}: root`)
    assert.ok(html.includes('JEMAREEN ACADEMY'), `${id}: school`)
    assert.ok(/INTEGRATED SCIENCE|Integrated Science/.test(html), `${id}: subject`)
    assert.ok(html.includes('END OF TERM 1 TEST - 2026'), `${id}: test line`)
    assert.ok(html.includes('60 minutes') || html.includes('60 MINUTES'), `${id}: time`)
    assert.ok(html.includes('20'), `${id}: total marks`)
    assert.ok(html.includes('Name:') && html.includes('Class:') && html.includes('Date:'), `${id}: name lines`)
    assert.ok(html.includes('Answer all the questions.') && html.includes('Use a pen.'), `${id}: instructions`)
    assert.ok(html.includes('<span class="pcv-instr-n">1.</span>') && html.includes('<span class="pcv-instr-n">2.</span>'), `${id}: numbered`)
  }
})

test('a cover leaves out what the paper does not have', () => {
  const bare = { schoolLogoUrl: '', motto: '', paperName: '', durationMinutes: 0, showMarks: false, fields: [], instructions: [], sections: [] }
  for (const id of ALL) {
    const html = htmlOf(id, bare)
    assert.ok(!html.includes('<img'), `${id}: no badge`)
    assert.ok(!html.includes('pcv-motto'), `${id}: no motto`)
    assert.ok(!html.includes('pcv-names'), `${id}: no name lines`)
    assert.ok(!html.includes('pcv-instr'), `${id}: no instructions box`)
    assert.ok(!/minutes|MINUTES/.test(html), `${id}: no time`)
    assert.ok(!/Total marks|TOTAL MARKS|SCORE|FOR THE TEACHER/.test(html), `${id}: no marks`)
  }
})

test('only the name lines the paper shows are drawn, with its own labels', () => {
  const html = htmlOf('classic', { fields: [{ key: 'name', label: "Candidate's Name" }] })
  assert.ok(html.includes('Candidate&#39;s Name:'))
  assert.ok(!html.includes('Class:') && !html.includes('Date:'))
  assert.equal((html.match(/class="pcv-name-row"/g) || []).length, 1)
})

console.log('\n— each design —')

test('A · Classic centred: the level on its own line and the instructions in a box', () => {
  const html = htmlOf('classic')
  assert.ok(html.includes('<div class="pcv-level">GRADE 4</div>'))
  assert.ok(html.includes('<span class="pcv-fact">Time: 60 minutes</span><span class="pcv-fact">Total marks: 20</span>'))
  assert.ok(html.includes('<div class="pcv-instr"><div class="pcv-instr-title">INSTRUCTIONS</div>'))
  assert.ok(html.endsWith('<div class="pcv-foot">Do not turn this page until you are told to do so.</div></div>'))
})

test('B · Framed: the details in a small table', () => {
  const html = htmlOf('framed')
  for (const [label, value] of [['Subject', 'Integrated Science'], ['Level', 'Grade 4'], ['Paper', 'PAPER 1'], ['Duration', '60 minutes'], ['Total marks', '20']]) {
    assert.ok(html.includes(`<div class="pcv-detail"><div class="pcv-detail-label">${label}</div><div class="pcv-detail-value">${value}</div></div>`), label)
  }
})

test('C · Bold subject: a marks table for the teacher, one row per section and a total', () => {
  const html = htmlOf('bold')
  assert.ok(html.includes('<div class="pcv-subject">Integrated Science</div>'))
  assert.ok(html.includes('<div class="pcv-marks-title">FOR THE TEACHER</div>'))
  assert.ok(html.includes('<span class="pcv-mark-label">Section A</span><span class="pcv-mark-value">/ 10</span>'))
  assert.ok(html.includes('<div class="pcv-mark-row pcv-mark-total"><span class="pcv-mark-label">Total</span><span class="pcv-mark-value">/ 20</span></div>'))
  // No sections: still a total row.
  assert.equal((htmlOf('bold', { sections: [] }).match(/class="pcv-mark-row/g) || []).length, 1)
})

test('D · Badge banner: the badge beside the school, three boxes for time, marks and score', () => {
  const html = htmlOf('banner')
  assert.ok(html.includes('<div class="pcv-top"><img class="pcv-logo" src="https://example.test/badge.png" alt=""><div class="pcv-id">'))
  assert.ok(html.includes('<div class="pcv-test">GRADE 4 · END OF TERM 1 TEST - 2026</div>'))
  assert.equal((html.match(/class="pcv-factbox"/g) || []).length, 3)
  assert.ok(html.includes('<div class="pcv-factbox-label">SCORE</div><div class="pcv-factbox-value"></div>'))
})

test('E · Side bar: the whole title beside the bar, and the question count at the foot', () => {
  const html = htmlOf('sidebar')
  assert.ok(html.includes('<div class="pcv-bar">'))
  assert.ok(html.includes('<div class="pcv-test">GRADE 4 END OF TERM 1 TEST - 2026</div>'))
  assert.ok(html.includes('<span class="pcv-split-left">PAPER 1</span><span class="pcv-split-right">60 MINUTES</span>'))
  assert.ok(html.includes('<div class="pcv-total">TOTAL MARKS: 20</div>'))
  assert.ok(html.includes('WAIT UNTIL YOU ARE TOLD BEFORE YOU TURN THIS PAGE.'))
  assert.ok(html.endsWith('<div class="pcv-foot">This paper has 20 questions.</div></div>'))
  assert.ok(htmlOf('sidebar', { questionCount: 1 }).includes('This paper has 1 question.'))
  assert.ok(!htmlOf('sidebar', { questionCount: 0 }).includes('This paper has'))
})

console.log('\n— safe to print —')

test('teacher-typed text is escaped', () => {
  const html = htmlOf('banner', { schoolName: 'A <b>& B', instructions: ['Use <pen> & "ink".'] })
  assert.ok(html.includes('A &lt;B&gt;&amp; B'))
  assert.ok(html.includes('Use &lt;pen&gt; &amp; &quot;ink&quot;.'))
})

test('nothing of an examination council is ever printed', () => {
  for (const id of ALL) {
    const html = htmlOf(id)
    assert.ok(!/examinations?\s+council|\bECZ\b|copyright|©|serial|barcode|candidate number/i.test(html), id)
  }
})

test('the page break is the cover\'s own, and a long cover may spill', () => {
  assert.match(COVER_DESIGN_CSS, /\.pcv \{[^}]*break-after: page;[^}]*\}/)
  assert.ok(!/break-inside:\s*avoid/.test(COVER_DESIGN_CSS), 'a cover is never kept whole')
  // The cover's own rule sets no height: it grows from the min-height the
  // layout gives it, so a long cover is never clipped.
  const rootRule = COVER_DESIGN_CSS.match(/\n\.pcv \{([^}]*)\}/)[1]
  assert.ok(!/(?:^|[\s;])height:/.test(rootRule), 'no fixed height on the cover itself')
})

test('the stylesheet fills no background, colours no text and is scoped', () => {
  assert.ok(!/background/i.test(COVER_DESIGN_CSS), 'no background fills')
  const colours = COVER_DESIGN_CSS.match(/(?:^|[\s;{])color:\s*[^;]+/g) || []
  assert.ok(colours.length > 0 && colours.every((c) => /#111\b/.test(c)), 'text is always #111')
  const selectors = COVER_DESIGN_CSS.replace(/\{[^}]*\}/g, '\n').split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  assert.ok(selectors.every((sel) => sel.startsWith('.pcv')), 'every selector starts with a .pcv class')
})

console.log(`\n${passed} checks passed\n`)
