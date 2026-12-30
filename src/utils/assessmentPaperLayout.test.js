/**
 * Tests for the assessment paper layout helpers:
 *   - computeSmartWarnings flags duplicate MCQ options and image options
 *     that are missing alt text (mirrors the save-time validator early).
 *   - buildPaperLayout threads imageAlt onto question + passage blocks so
 *     the PDF / DOCX / preview renderers can emit it.
 *
 * Run: node src/utils/assessmentPaperLayout.test.js
 */

import {
  computeSmartWarnings, buildPaperLayout, buildPaperHeadBlocks, buildPaperCoverBlock, paperCoverFacts,
  passageParagraphs,
} from './assessmentPaperLayout.js'
import { latexToReadableText } from './quizRichText.js'

let failures = 0
function assert(cond, msg) {
  if (cond) {
    console.log(`  ✓ ${msg}`)
  } else {
    failures += 1
    console.error(`  ✗ ${msg}`)
  }
}

const baseAssessment = { schoolName: 'Test School', subject: 'Integrated Science', grade: '4' }
const keys = (ws) => ws.map(w => w.key)

console.log('computeSmartWarnings — duplicate options')
{
  const ws = computeSmartWarnings(baseAssessment, [
    { type: 'mcq', marks: 1, options: ['Lungs', 'Heart', 'Lungs', 'Liver'], correctAnswer: 0 },
  ])
  assert(keys(ws).includes('dup-options'), 'flags a question with duplicate options')
}
{
  const ws = computeSmartWarnings(baseAssessment, [
    { type: 'mcq', marks: 1, options: ['Lungs', 'Heart', 'Liver', 'Kidney'], correctAnswer: 0 },
  ])
  assert(!keys(ws).includes('dup-options'), 'does not flag distinct options')
}
{
  // Empty options should never count as duplicates of each other.
  const ws = computeSmartWarnings(baseAssessment, [
    { type: 'mcq', marks: 1, options: ['Lungs', '', '', ''], correctAnswer: 0 },
  ])
  assert(!keys(ws).includes('dup-options'), 'empty option slots are not duplicates')
}

console.log('\ncomputeSmartWarnings — option image missing alt')
{
  const ws = computeSmartWarnings(baseAssessment, [
    {
      type: 'mcq', marks: 1, options: ['', '', '', ''], correctAnswer: 0,
      optionMedia: [{ imageUrl: 'https://x/a.png', alt: '' }, null, null, null],
    },
  ])
  assert(keys(ws).includes('option-alt'), 'flags an image option with no alt text')
}
{
  const ws = computeSmartWarnings(baseAssessment, [
    {
      type: 'mcq', marks: 1, options: ['', '', '', ''], correctAnswer: 0,
      optionMedia: [{ imageUrl: 'https://x/a.png', alt: 'A red apple' }, null, null, null],
    },
  ])
  assert(!keys(ws).includes('option-alt'), 'does not flag an image option that has alt text')
}

console.log('\ncomputeSmartWarnings — timing budget')
{
  // Five 6-mark essays in a 20-minute slot is far too long.
  const longPaper = Array.from({ length: 5 }, (_, i) => ({ type: 'essay', marks: 6, text: `Essay ${i}` }))
  const ws = computeSmartWarnings({ ...baseAssessment, duration: 20 }, longPaper)
  assert(keys(ws).includes('timing-over'), 'flags a paper that overruns its duration')
  assert(!keys(ws).includes('timing-under'), 'does not also flag under')
}
{
  // One short MCQ in a 60-minute slot leaves lots of spare time.
  const ws = computeSmartWarnings({ ...baseAssessment, duration: 60 }, [{ type: 'mcq', marks: 1, options: ['A', 'B', 'C', 'D'], correctAnswer: 0 }])
  assert(keys(ws).includes('timing-under'), 'flags a paper well under its duration')
}
{
  // No duration set → no timing warning either way.
  const ws = computeSmartWarnings(baseAssessment, [{ type: 'essay', marks: 6, text: 'x' }])
  assert(!keys(ws).some(k => k.startsWith('timing-')), 'no duration → no timing warning')
}

console.log('\nbuildPaperLayout — a picture\'s words never carry the answers')
{
  const brief = 'Letters at the end of thin lines: P = cell membrane (plasma membrane); Q = nucleus. A large oval animal cell. The nucleus is labelled Q.'
  const layout = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, imageUrl: 'https://x/cell.png', imageAlt: brief, passageText: 'Study the diagram.' }] },
    [
      { localId: 'q1', order: 1, type: 'short_answer', marks: 2, text: 'Name part 1.', imageUrl: 'https://x/g.png', imageAlt: '1 = mouth; 2 = stomach.' },
      { localId: 'q2', order: 2, type: 'short_answer', marks: 1, text: 'Name it.', imageUrl: 'https://x/t.png', imageAlt: 'The mouth (1) and the stomach (2). A digestive system, side view.' },
    ],
  )
  const text = JSON.stringify(layout)
  assert(!/plasma membrane|labelled Q|mouth|stomach/.test(text), 'the paper does not say what the pointers are')
  assert(text.includes('A large oval animal cell.') && text.includes('A digestive system, side view.'), 'what the picture shows is still said')
}

console.log('\nbuildPaperLayout — imageAlt threads onto blocks')
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, imageUrl: 'https://x/map.png', imageAlt: 'Map of Zambia', passageText: 'Read this.' }] },
    [
      { localId: 'q1', order: 1, type: 'short_answer', marks: 2, text: 'Name the capital.', imageUrl: 'https://x/q.png', imageAlt: 'A diagram of a city' },
      { localId: 'q2', order: 2, passageId: 'p1', type: 'mcq', marks: 1, text: 'Where?', options: ['A', 'B', 'C', 'D'], correctAnswer: 0 },
    ],
  )
  const q = blocks.find(b => b.kind === 'question' && b.imageUrl)
  assert(q && q.imageAlt === 'A diagram of a city', 'question block carries imageAlt')
  const passage = blocks.find(b => b.kind === 'passage')
  assert(passage && passage.imageAlt === 'Map of Zambia', 'passage block carries imageAlt')
}
{
  // Falls back to the passage title when no explicit alt is set.
  const blocks = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, title: 'Forest food web', imageUrl: 'https://x/web.png', passageText: 'x' }] },
    [{ localId: 'q1', order: 1, passageId: 'p1', type: 'mcq', marks: 1, text: 'Q', options: ['A', 'B'], correctAnswer: 0 }],
  )
  const passage = blocks.find(b => b.kind === 'passage')
  assert(passage && passage.imageAlt === 'Forest food web', 'passage imageAlt falls back to the title')
}

console.log('\nbuildPaperLayout — strips baked-in option letter prefixes')
{
  // The generator/author sometimes stores "A. Foo" at index 0; every renderer
  // also prepends its own A/B/C/D, so the paper showed "A. A. Foo".
  const blocks = buildPaperLayout(baseAssessment, [
    {
      localId: 'q1', order: 1, type: 'mcq', marks: 1, correctAnswer: 2,
      text: 'The system that helps us breathe is the …',
      options: ['A. digestive system', 'B) circulatory system', 'C: respiratory system', 'D - nervous system'],
    },
  ])
  const q = blocks.find(b => b.kind === 'question')
  assert(q.options[0] === 'digestive system', 'strips "A. " prefix')
  assert(q.options[1] === 'circulatory system', 'strips "B) " prefix')
  assert(q.options[2] === 'respiratory system', 'strips "C: " prefix')
  assert(q.options[3] === 'nervous system', 'strips "D - " prefix')
  assert(q.optionsPlain[0] === 'digestive system', 'optionsPlain mirror is also stripped')
}
{
  // Never strip real content that merely starts with a capital letter.
  const blocks = buildPaperLayout(baseAssessment, [
    {
      localId: 'q1', order: 1, type: 'mcq', marks: 1, correctAnswer: 0,
      text: 'Pick one', options: ['Arteries', 'A car is faster', 'Bring it', 'D'],
    },
  ])
  const q = blocks.find(b => b.kind === 'question')
  assert(q.options[0] === 'Arteries', 'leaves "Arteries" untouched')
  assert(q.options[1] === 'A car is faster', 'leaves "A car is faster" untouched (no delimiter)')
  assert(q.options[3] === 'D', 'leaves a bare letter option untouched')
}

console.log('\nbuildPaperLayout — strips duplicate SECTION label from part title')
{
  const blocks = buildPaperLayout(
    {
      ...baseAssessment,
      parts: [{ id: 'pA', title: 'SECTION A: Multiple Choice' }, { id: 'pB', title: 'Sections of a plant' }],
    },
    [
      { localId: 'q1', order: 1, partId: 'pA', type: 'mcq', marks: 1, text: 'Q1', options: ['x', 'y'], correctAnswer: 0 },
      { localId: 'q2', order: 2, partId: 'pB', type: 'short_answer', marks: 2, text: 'Q2' },
    ],
  )
  const heads = blocks.filter(b => b.kind === 'sectionHeader')
  assert(heads[0].title === 'Multiple Choice', 'drops "SECTION A:" leaving "Multiple Choice"')
  assert(heads[1].title === 'Sections of a plant', 'keeps a real title that merely starts with "Sections"')
}

console.log('\nbuildPaperLayout — drops duplicated name/date header from instructions')
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, coverInstructions: 'NAME: ______ DATE: ______ TOTAL MARKS: ______ INSTRUCTIONS: Answer ALL the questions.' },
    [{ localId: 'q1', order: 1, type: 'mcq', marks: 1, text: 'Q', options: ['x', 'y'], correctAnswer: 0 }],
  )
  const instr = blocks.find(b => b.kind === 'instructions')
  assert(instr.text === 'Answer ALL the questions.', 'keeps only the real instruction prose')
}
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, coverInstructions: 'Answer ALL questions. Show your working.' },
    [{ localId: 'q1', order: 1, type: 'mcq', marks: 1, text: 'Q', options: ['x', 'y'], correctAnswer: 0 }],
  )
  const instr = blocks.find(b => b.kind === 'instructions')
  assert(instr.text === 'Answer ALL questions. Show your working.', 'leaves normal instructions unchanged')
}

console.log('\nbuildPaperLayout — answer-space format threads onto question blocks')
{
  const blocks = buildPaperLayout(baseAssessment, [
    {
      localId: 'q1', order: 1, type: 'short_answer', marks: 3,
      text: 'Name the parts labelled P, Q and R.',
      answerFormat: 'labelled_blanks', blankLabels: ['P', 'Q', 'R'],
    },
    {
      localId: 'q2', order: 2, type: 'short_answer', marks: 1,
      text: 'State the function.', answerFormat: 'none',
    },
  ])
  const q1 = blocks.find(b => b.kind === 'question' && b.number === 1)
  assert(q1.answerFormat === 'labelled_blanks', 'labelled_blanks format threads onto the block')
  assert(Array.isArray(q1.blankLabels) && q1.blankLabels.join(',') === 'P,Q,R', 'blankLabels thread onto the block')
  const q2 = blocks.find(b => b.kind === 'question' && b.number === 2)
  assert(q2.answerFormat === 'none', "answerFormat 'none' threads onto the block")
}

console.log('\nbuildPaperLayout — stimulus passage emits a total-marks footer')
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, title: 'Study the diagram below.', passageKind: 'diagram', imageUrl: 'https://x/lungs.png' }] },
    [
      { localId: 'a', order: 1, passageId: 'p1', type: 'short_answer', marks: 3, text: 'Name P, Q, R.' },
      { localId: 'b', order: 2, passageId: 'p1', type: 'short_answer', marks: 1, text: 'Function of R.' },
      { localId: 'c', order: 3, passageId: 'p1', type: 'short_answer', marks: 1, text: 'Gas breathed out.' },
    ],
  )
  // Order must be: passage (instruction + image) → its questions → total footer.
  const passageIdx = blocks.findIndex(b => b.kind === 'passage')
  const footerIdx = blocks.findIndex(b => b.kind === 'passageTotal')
  assert(passageIdx >= 0 && footerIdx > passageIdx, 'passage comes before its total footer')
  const footer = blocks[footerIdx]
  assert(footer && footer.totalMarks === 5, 'auto-sums sub-question marks to 5')
  // The instruction (title) and image sit on the passage block, before the questions.
  const passage = blocks[passageIdx]
  assert(passage.title === 'Study the diagram below.' && passage.imageUrl === 'https://x/lungs.png', 'instruction + diagram render before the questions')
}

console.log('\nbuildPaperLayout — the stimulus total adds the marks that print')
{
  const blocks = buildPaperLayout(
    {
      ...baseAssessment,
      parts: [{ id: 's1', title: 'Section A', order: 0, marksMode: 'uniform', marksPerQuestion: 2 }],
      passages: [{ id: 'p1', order: 1, partId: 's1', title: 'Study the diagram.', passageKind: 'diagram' }],
    },
    ['a', 'b', 'c'].map((localId, i) => (
      { localId, order: i + 1, partId: 's1', passageId: 'p1', type: 'short_answer', marks: 1, text: 'Q' }
    )),
  )
  const printed = blocks.filter(b => b.kind === 'question').reduce((n, b) => n + b.marks, 0)
  const total = blocks.find(b => b.kind === 'passageTotal')
  assert(printed === 6 && total?.totalMarks === 6, `a "same marks for every question" section decides the total too (${total?.totalMarks})`)
}

console.log('\nbuildPaperLayout — comprehension passage has no total footer')
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, title: 'A story', passageKind: 'comprehension', passageText: 'Once upon a time.' }] },
    [{ localId: 'a', order: 1, passageId: 'p1', type: 'mcq', marks: 1, text: 'Q', options: ['x', 'y'], correctAnswer: 0 }],
  )
  assert(!blocks.some(b => b.kind === 'passageTotal'), 'comprehension passages keep their historical no-total layout')
}

console.log('\nbuildPaperLayout — pinned manual total overrides the auto-sum')
{
  const blocks = buildPaperLayout(
    { ...baseAssessment, passages: [{ id: 'p1', order: 1, title: 'Diagram', passageKind: 'diagram', manualMarks: 10 }] },
    [{ localId: 'a', order: 1, passageId: 'p1', type: 'short_answer', marks: 3, text: 'Q' }],
  )
  const footer = blocks.find(b => b.kind === 'passageTotal')
  assert(footer && footer.totalMarks === 10, 'manualMarks overrides the auto-sum')
}

console.log('\nbuildPaperLayout — identify-mode keeps blank-text hotspots, labeled mode drops them')
{
  // A teacher drops 3 numbered hotspots on a diagram but only types the
  // expected answer for the middle one. In identify mode the marker is the
  // NUMBER, so all 3 must survive (and keep their order) — dropping the two
  // blank ones would delete markers and renumber the rest on the paper.
  const identifyBlocks = buildPaperLayout(baseAssessment, [
    {
      localId: 'q1', order: 1, type: 'diagram', marks: 3, text: 'Identify the labelled parts.',
      imageUrl: 'https://x/heart.png', diagramMode: 'identify',
      diagramLabels: [
        { x: 0.2, y: 0.3, text: '' },
        { x: 0.5, y: 0.5, text: 'Aorta' },
        { x: 0.8, y: 0.7, text: '' },
      ],
    },
  ])
  const qi = identifyBlocks.find(b => b.kind === 'question')
  assert(qi.diagramLabels.length === 3, 'identify mode keeps all 3 hotspots even when 2 have blank text')
  assert(qi.diagramLabels[1].text === 'Aorta', 'identify hotspot order is preserved (Aorta stays 2nd)')
}
{
  // Labeled mode renders the text as a visible pill, so an empty pill is just
  // noise and is still dropped (unchanged behaviour).
  const labeledBlocks = buildPaperLayout(baseAssessment, [
    {
      localId: 'q1', order: 1, type: 'diagram', marks: 3, text: 'Study the diagram.',
      imageUrl: 'https://x/heart.png', diagramMode: 'labeled',
      diagramLabels: [
        { x: 0.2, y: 0.3, text: '' },
        { x: 0.5, y: 0.5, text: 'Aorta' },
        { x: 0.8, y: 0.7, text: '' },
      ],
    },
  ])
  const ql = labeledBlocks.find(b => b.kind === 'question')
  assert(ql.diagramLabels.length === 1, 'labeled mode still drops the 2 blank-text pills')
  assert(ql.diagramLabels[0].text === 'Aorta', 'labeled mode keeps only the named pill')
}

console.log('\nbuildPaperLayout — true/false renders as a 2-option MCQ block')
{
  // A true/false question stored with explicit options + index renders with
  // optionsMode 'text' so the renderers print "A. True / B. False" and the
  // marking key can resolve the correct letter.
  const blocks = buildPaperLayout(baseAssessment, [
    { localId: 'q1', order: 1, type: 'tf', marks: 1, text: 'The sun is a star.', options: ['True', 'False'], correctAnswer: 0 },
  ])
  const q = blocks.find(b => b.kind === 'question')
  assert(q.type === 'tf', 'block keeps the canonical tf type')
  assert(q.optionsMode === 'text', 'tf flows through the MCQ option pipeline (optionsMode text)')
  assert(q.options.join('/') === 'True/False', 'tf options thread onto the block')
  assert(q.optionsPlain.join('/') === 'True/False', 'tf optionsPlain mirror is populated')
}
{
  // Legacy 'truefalse' spelling must fold onto 'tf' so the renderers' `=== 'tf'`
  // checks match — previously it printed a question with no options at all.
  const blocks = buildPaperLayout(baseAssessment, [
    { localId: 'q1', order: 1, type: 'truefalse', marks: 1, text: 'Water boils at 100°C.', correctAnswer: 1 },
  ])
  const q = blocks.find(b => b.kind === 'question')
  assert(q.type === 'tf', "aliased 'truefalse' folds onto canonical tf")
  assert(q.options.join('/') === 'True/False', 'a tf authored without options defaults to True/False')
}

console.log('\nbuildPaperLayout — section placement relative to loose questions')
{
  // One loose (ungrouped) question + one empty section. Default ungroupedOrder
  // (0) keeps the loose question first, then the section — the historical
  // behaviour, so existing papers are unchanged.
  const assessment = { ...baseAssessment, parts: [{ id: 'pA', order: 0, title: '' }] }
  const questions = [{ localId: 'q1', order: 1, type: 'mcq', marks: 1, text: 'Loose Q', options: ['x', 'y'], correctAnswer: 0 }]
  const blocks = buildPaperLayout(assessment, questions)
  const seq = blocks.filter(b => b.kind === 'question' || b.kind === 'sectionHeader').map(b => b.kind)
  assert(seq.join(',') === 'question,sectionHeader', 'default keeps the loose question above the section')
}
{
  // ungroupedOrder = 1 pushes the loose-questions block below the first section,
  // so the section header now prints on top — what "move section up" produces.
  const assessment = { ...baseAssessment, parts: [{ id: 'pA', order: 0, title: '' }], ungroupedOrder: 1 }
  const questions = [{ localId: 'q1', order: 1, type: 'mcq', marks: 1, text: 'Loose Q', options: ['x', 'y'], correctAnswer: 0 }]
  const blocks = buildPaperLayout(assessment, questions)
  const seq = blocks.filter(b => b.kind === 'question' || b.kind === 'sectionHeader').map(b => b.kind)
  assert(seq.join(',') === 'sectionHeader,question', 'ungroupedOrder=1 puts the section header on top of the loose question')
}
{
  // Two sections + loose questions: ungroupedOrder=1 slots the loose block
  // between Section A and Section B, and the section letters follow parts order.
  const assessment = {
    ...baseAssessment,
    parts: [{ id: 'pA', order: 0, title: '' }, { id: 'pB', order: 1, title: '' }],
    ungroupedOrder: 1,
  }
  const questions = [
    { localId: 'q1', order: 1, partId: 'pA', type: 'mcq', marks: 1, text: 'A1', options: ['x', 'y'], correctAnswer: 0 },
    { localId: 'q2', order: 2, type: 'short_answer', marks: 2, text: 'Loose Q' },
    { localId: 'q3', order: 3, partId: 'pB', type: 'short_answer', marks: 2, text: 'B1' },
  ]
  const blocks = buildPaperLayout(assessment, questions)
  const sectionLetters = blocks.filter(b => b.kind === 'sectionHeader').map(b => b.letter)
  assert(sectionLetters.join('') === 'AB', 'section letters follow parts order (A then B)')
  const order = blocks.filter(b => ['sectionHeader', 'question'].includes(b.kind)).map(b => b.kind === 'sectionHeader' ? `S${b.letter}` : `Q${b.number}`)
  assert(order.join(',') === 'SA,Q1,Q2,SB,Q3', 'loose question slots between Section A and Section B')
}

console.log('\nlatexToReadableText — readable maths for non-JS exports')
assert(latexToReadableText('18') === '18', 'plain number unchanged')
assert(latexToReadableText('4 \\div 2 \\times 3') === '4 ÷ 2 × 3', 'div/times → ÷/×')
// A simple fraction no longer carries brackets it does not need — "1/3" reads
// better than "(1)/(3)" and means the same thing. Brackets now appear only where
// leaving them out would change the meaning (see the next two assertions).
assert(latexToReadableText('\\frac{1}{3}') === '1/3', 'simple fraction → 1/3')
// The regression that motivated replacing the regex converter: a numerator with
// nested braces used to lose the fraction bar entirely, so the quadratic formula
// printed as a product in every PDF and Word export.
assert(
  latexToReadableText('x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}') === 'x = (-b ± √(b²-4ac))/(2a)',
  'nested fraction keeps its bar and brackets both sides',
)
// A denominator of more than one token binds to everything after the slash.
assert(latexToReadableText('\\frac{1}{2a}') === '1/(2a)', 'multi-token denominator is bracketed')
assert(latexToReadableText('x^2') === 'x²', 'power → superscript')
assert(latexToReadableText('H_2O') === 'H₂O', 'subscript → ₂')
assert(latexToReadableText('5 \\geq 3') === '5 ≥ 3', 'geq → ≥')
assert(latexToReadableText('') === '', 'empty stays empty')

// ── Chemistry (mhchem) ──────────────────────────────────────────────────────
// The preview renders \ce{} through KaTeX + mhchem; the print window and the
// Word export do not run JavaScript, so this text form is the ONLY chemistry a
// printed paper carries. Before latexToUnicode.js it had no \ce{} handling at
// all: subscripts vanished, arrows stayed ASCII, and the precipitate marker
// printed as the letter "v" next to a formula — where it reads as an element.
console.log('\nlatexToReadableText — chemistry survives a paper with no JavaScript')
assert(latexToReadableText('\\ce{H2SO4}') === 'H₂SO₄', 'mhchem auto-subscripts after an element')
assert(latexToReadableText('\\ce{Ca(OH)2}') === 'Ca(OH)₂', 'a group subscript follows the bracket')
assert(latexToReadableText('\\ce{CO3^2-}') === 'CO₃²⁻', 'a charge is superscript')
assert(latexToReadableText('\\ce{Na+}') === 'Na⁺', 'a single-sign charge is superscript')
assert(
  latexToReadableText('\\ce{2H2 + O2 -> 2H2O}') === '2H₂ + O₂ → 2H₂O',
  'a leading digit is a coefficient, a following digit is a subscript',
)
assert(
  latexToReadableText('\\ce{N2(g) + 3H2(g) <=> 2NH3(g)}') === 'N₂(g) + 3H₂(g) ⇌ 2NH₃(g)',
  'state symbols survive and <=> is a reversible arrow',
)
assert(
  latexToReadableText('\\ce{AgNO3 + NaCl -> AgCl v + NaNO3}') === 'AgNO₃ + NaCl → AgCl↓ + NaNO₃',
  'the precipitate marker is an arrow, not the letter v',
)
assert(latexToReadableText('\\pu{22.4 L/mol}') === '22.4 L/mol', 'units pass through')

// A question's stem does not reach here as a plain string. `serializeRichField`
// writes a Tiptap doc to Firestore as a JSON STRING, and `hydrateRichField`
// parses it back to an OBJECT for the live studio, so the layout is handed both
// shapes depending on where the paper came from. When `plain()` stringified
// either one before extracting, the preview page printed the teacher's question
// as a wall of `{"type":"doc","content":[…]}` — reported from a phone running a
// build that predated the fix. `text` is the field PaperBlocks renders, so it is
// the one that has to be readable; `textHtml` is asserted alongside it because a
// build that predated the fix. `text` is the field PaperBlocks renders, so it is
// the one asserted here. The `textHtml` twin needs a DOM to build at all, so it
// is pinned in AssessmentQuestionEditors.spec.jsx under jsdom rather than here,
// where it would be '' and the assertion would pass without proving anything.
console.log('\nbuildPaperLayout — a Tiptap stem is readable, never raw JSON')
{
  const STEM = 'Who is a consumer?'
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: STEM }] },
    ],
  }
  const shapes = [
    ['object', doc],
    ['stringified', JSON.stringify(doc)],
  ]
  for (const [label, stem] of shapes) {
    const blocks = buildPaperLayout(baseAssessment, [
      {
        localId: 'q1', order: 1, type: 'mcq', marks: 1, text: stem, correctAnswer: 0,
        options: ['A person who buys goods', 'A farmer', 'A driver', 'A banker'],
      },
    ])
    const block = blocks.find(b => b.kind === 'question')
    assert(!!block, `${label} stem — a question block is produced`)
    assert(block.text === STEM, `${label} stem — block.text is the readable question`)
    for (const symbol of ['{', '"type"', 'textAlign', 'paragraph']) {
      assert(!block.text.includes(symbol), `${label} stem — no ${symbol} leaks into block.text`)
    }
    assert(!block.text.includes('[object Object]'), `${label} stem — never stringified to [object Object]`)
  }
}

console.log('\nbuildPaperLayout — header designs (paperHeaderDesign.js)')
{
  const paper = {
    schoolName: 'Kabulonga Primary', schoolLogoUrl: 'https://example.test/badge.png',
    subject: 'Integrated Science', grade: '4', assessmentType: 'end_of_term', term: '1', year: 2026,
    duration: 60,
  }
  const qs = [{ id: 'q1', order: 1, type: 'short_answer', text: 'Name a planet.', marks: 5 }]
  const find = (blocks, kind) => blocks.find((b) => b.kind === kind)

  // The promise the visual gate rests on: a paper that never chose a design
  // carries NO design on either block, so every renderer takes its old path.
  const plain = buildPaperLayout(paper, qs)
  assert(!('design' in find(plain, 'header')), 'no headerStyle → the header block has no design key')
  assert(!('design' in find(plain, 'learnerFields')), 'no headerStyle → the learner block has no design key')
  assert(Object.keys(find(plain, 'header')).join(',')
    === 'kind,schoolName,schoolLogoUrl,motto,address,emisNumber,title,subject,paperName,mode',
  'the default header block has exactly the fields it has always had')
  const current = buildPaperLayout({ ...paper, headerStyle: { design: 'current', accent: 'navy', titleAlign: 'left' } }, qs)
  assert(!('design' in find(current, 'header')), 'design "current" is not a design, whatever else is set')
  assert(find(plain, 'header').schoolLogoUrl === paper.schoolLogoUrl, 'the badge shows by default')

  const hidden = buildPaperLayout({ ...paper, headerStyle: { showBadge: false } }, qs)
  assert(find(hidden, 'header').schoolLogoUrl === '', 'showBadge: false leaves the badge off the header')

  const classic = buildPaperLayout({ ...paper, headerStyle: { design: 'classic', accent: 'maroon' } }, qs)
  assert(find(classic, 'header').design.id === 'classic', 'design A reaches the header block')
  assert(find(classic, 'header').design.accent === '#7A1F2B', 'the accent arrives as a colour')
  assert(find(classic, 'header').design.titleAlign === 'centre', 'design A centres the title by default')
  assert(find(classic, 'header').design.marksBox === null, 'design A has no marks box')
  assert(!('design' in find(classic, 'learnerFields')), 'design A leaves the standard name line alone')

  const badge = buildPaperLayout({ ...paper, headerStyle: { design: 'badge' } }, qs)
  assert(find(badge, 'header').design.durationMinutes === 60, 'the duration reaches the header for the time line')
  assert(find(badge, 'learnerFields').design.id === 'badge', 'design B draws the name line itself')
  assert(find(badge, 'header').design.marksBox === null, 'design B keeps the marks in the boxed row')

  const bold = buildPaperLayout({ ...paper, headerStyle: { design: 'bold' } }, qs)
  assert(find(bold, 'header').design.titleAlign === 'left', 'design D is left-aligned by default')
  assert(find(bold, 'header').design.subjectLabel === 'Integrated Science', 'design D keeps the subject as typed')
  assert(find(bold, 'header').subject === 'INTEGRATED SCIENCE', 'the header subject itself is unchanged')
  assert(find(bold, 'header').design.marksBox.total === 5, 'design D takes the paper total into its marks box')
  assert(find(bold, 'header').design.marksBox.label === 'Total marks', 'with the paper\'s own marks label')
  const boldNoMarks = buildPaperLayout({ ...paper, showMarksField: false, headerStyle: { design: 'bold' } }, qs)
  assert(find(boldNoMarks, 'header').design.marksBox === null, 'no marks field → no marks box')

  // The chooser draws its thumbnails from the same two blocks.
  const [headBlock, learnerBlock] = buildPaperHeadBlocks({ ...paper, headerStyle: { design: 'bold' } }, { totalMarks: 5 })
  assert(JSON.stringify(headBlock) === JSON.stringify(find(bold, 'header')), 'buildPaperHeadBlocks returns the header block the paper gets')
  assert(JSON.stringify(learnerBlock) === JSON.stringify(find(bold, 'learnerFields')), '…and the same learner block')
}

console.log('\nbuildPaperLayout — cover pages (paperCoverDesign.js)')
{
  const paper = {
    schoolName: 'Kabulonga Primary', schoolLogoUrl: 'https://example.test/badge.png',
    subject: 'Integrated Science', grade: '4', assessmentType: 'end_of_term', term: '1', year: 2026,
    duration: 60, showClassField: true,
    coverInstructions: '1. Answer all the questions.\n2. Use a pen.',
    parts: [{ id: 'pA', order: 0, title: 'Section A' }, { id: 'pB', order: 1, title: 'Section B' }],
  }
  const qs = [
    { id: 'q1', order: 1, partId: 'pA', type: 'mcq', text: 'Pick one.', options: ['a', 'b'], correctAnswer: 0, marks: 2 },
    { id: 'q2', order: 2, partId: 'pB', type: 'short_answer', text: 'Name a planet.', marks: 3 },
  ]
  const kinds = (blocks) => blocks.map((b) => b.kind)

  // A paper that never asked for a cover is laid out exactly as before.
  const plain = buildPaperLayout(paper, qs)
  assert(!kinds(plain).includes('cover'), 'no firstPage → no cover block')
  assert(kinds(plain).slice(0, 3).join(',') === 'header,learnerFields,instructions', 'no firstPage → header, learner fields, instructions, as always')
  assert(JSON.stringify(buildPaperLayout({ ...paper, firstPage: { kind: 'header', cover: 'bold' } }, qs)) === JSON.stringify(plain),
    'first page "header" lays out exactly as no choice does, whichever cover is remembered')

  const covered = buildPaperLayout({ ...paper, firstPage: { kind: 'cover', cover: 'bold' } }, qs)
  const cover = covered[0]
  assert(cover.kind === 'cover' && cover.design === 'bold', 'a cover page is the first block')
  assert(!kinds(covered).includes('header') && !kinds(covered).includes('learnerFields') && !kinds(covered).includes('instructions'),
    'the cover stands in for the header, the learner fields and the instructions')
  assert(JSON.stringify(covered.slice(1)) === JSON.stringify(plain.slice(3)), 'the pages behind the cover are untouched')
  assert(cover.title === 'GRADE 4 END OF TERM 1 TEST - 2026' && cover.levelHeading === 'GRADE 4' && cover.testLine === 'END OF TERM 1 TEST - 2026',
    'the cover carries the title, cut into its level and its test line')
  assert(cover.subject === 'INTEGRATED SCIENCE' && cover.subjectLabel === 'Integrated Science' && cover.levelLabel === 'Grade 4', 'subject and level in both cases')
  assert(cover.totalMarks === 5 && cover.showMarks === true && cover.durationMinutes === 60, 'total marks and duration come from the paper')
  assert(cover.fields.map((f) => f.key).join(',') === 'name,classField,date', 'only the name lines the paper shows, in order')
  assert(cover.instructions.join('|') === 'Answer all the questions.|Use a pen.', 'one line of the instructions is one instruction, without the typed numbers')
  assert(JSON.stringify(cover.sections) === JSON.stringify([{ label: 'Section A', marks: 2 }, { label: 'Section B', marks: 3 }]), 'sections and their marks for the teacher\'s table')
  assert(cover.questionCount === 2, 'the question count for the foot line')
  assert(cover.minHeightMm > 200 && cover.minHeightMm < 297, `the cover fills an A4 sheet without overflowing it (${cover.minHeightMm}mm)`)
  assert(cover.schoolLogoUrl === paper.schoolLogoUrl && cover.accent === '#111111', 'badge and line colour by default')

  const styled = buildPaperLayout({ ...paper, firstPage: { kind: 'cover', cover: 'classic' }, headerStyle: { accent: 'green', showBadge: false, design: 'badge' } }, qs)[0]
  assert(styled.accent === '#1F5A3A' && styled.schoolLogoUrl === '', 'the header\'s line colour and badge switch apply to the cover too')
  assert(styled.design === 'classic', 'the cover keeps its own design: the header design does not leak onto it')

  const off = buildPaperLayout({ ...paper, firstPage: { kind: 'cover' }, showNameField: false, showDateField: false, showClassField: false, showMarksField: false, coverInstructions: '' }, qs)[0]
  assert(off.fields.length === 0 && off.showMarks === false && off.instructions.length === 0, 'switched-off fields and empty instructions stay off the cover')

  // The marking key keeps its ordinary header.
  const scheme = buildPaperLayout({ ...paper, firstPage: { kind: 'cover', cover: 'bold' } }, qs, { mode: 'scheme' })
  assert(kinds(scheme)[0] === 'header' && !kinds(scheme).includes('cover'), 'the marking key never gets a cover')

  // The chooser's thumbnails come from the same builder and the same facts.
  const facts = paperCoverFacts(covered)
  assert(facts.questionCount === 2 && facts.sections.length === 2, 'paperCoverFacts reads sections and questions off the blocks')
  const again = buildPaperCoverBlock({ ...paper, firstPage: { kind: 'cover', cover: 'bold' } }, { design: 'bold', totalMarks: 5, ...facts, minHeightMm: cover.minHeightMm })
  assert(JSON.stringify(again) === JSON.stringify(cover), 'buildPaperCoverBlock returns the cover block the paper gets')
}

console.log('\nTrue/False, passages, the marking key and the paper code')
{
  const block = (q, mode = 'paper', extra = {}) => buildPaperLayout({ ...baseAssessment, ...extra }, [{ id: 'q1', order: 1, marks: 2, ...q }], { mode })
  const question = (...args) => block(...args).find((b) => b.kind === 'question')

  const old = question({ type: 'mcq', text: 'Ice is cold.', options: ['True', 'False', '', ''], correctAnswer: 1 })
  assert(old.type === 'tf' && old.options.length === 2 && old.correctAnswer === 1, 'a True/False saved as a multiple choice prints True and False only')
  assert(question({ type: 'mcq', text: 'Q', options: ['True', 'False', 'Not sure', ''], correctAnswer: 0 }).type === 'mcq', 'a third choice keeps it a multiple choice')

  const passage = buildPaperLayout({
    ...baseAssessment, passages: [{ id: 'p1', order: 0, passageText: 'One  day.\nIt rained.\n\n\nThe river rose.' }],
  }, [], { mode: 'paper' }).find((b) => b.kind === 'passage')
  assert(JSON.stringify(passageParagraphs(passage.text)) === JSON.stringify([['One day.', 'It rained.'], ['The river rose.']]),
    'a passage keeps its paragraphs and its lines')
  assert(passageParagraphs('').length === 0, 'an empty passage has no paragraphs')

  const essay = { type: 'essay', text: 'Write.', correctAnswer: 'Any', answerLines: 6, drawingHeight: 200 }
  const key = block(essay, 'scheme', { coverInstructions: 'Write your name.', headerStyle: { design: 'bold' } })
  assert(!key.some((b) => b.kind === 'learnerFields'), 'the marking key has no name line')
  const notice = key.find((b) => b.kind === 'instructions')
  assert(notice.isMarkingKey && notice.text === 'Total marks: 2', 'the marking key says so and gives the total, not the learner instructions')
  assert(!key[0].design.marksBox, 'the marking key has no box to write the marks in')
  const keyQ = key.find((b) => b.kind === 'question')
  assert(keyQ.answerFormat === 'none' && keyQ.drawingHeight === null, 'the marking key leaves no room to answer')
  const paperQ = question(essay)
  assert(paperQ.answerFormat !== 'none' && paperQ.drawingHeight === 200, 'the learner copy still does')
  const parts = { type: 'short_answer', text: 'Answer.', subParts: [{ text: 'A ____ flies.', answer: 'bird', marks: 1 }, { text: 'Why?', answer: 'x', marks: 1 }] }
  assert(question(parts, 'scheme').subParts.map((p) => p.answerFormat).join() === 'inline,none', 'a gap typed inside the sentence stays on the marking key')

  const oral = block({ type: 'short_answer', text: 'Count.', oral: true })
  assert(oral.find((b) => b.kind === 'question').keepWithNext === true && oral.some((b) => b.kind === 'teacherCheck'), 'an oral item is kept with its tick line')
  assert(!block({ type: 'short_answer', text: 'Count.', oral: true }, 'scheme').some((b) => b.kind === 'teacherCheck'), 'the marking key has no tick line')

  const code = (extra) => buildPaperLayout({ ...baseAssessment, ...extra }, [], { mode: 'paper' }).find((b) => b.kind === 'footerCode').code
  assert(code({ grade: 'ECE_R', footerCode: 'ECE_R/Pre-Mathematics/Term 3/2026' }) === 'Reception/Pre-Mathematics/Term 3/2026', 'a saved code that starts with the curriculum code prints the level')
  assert(code({ footerCode: 'KPS/SCI/01' }) === 'KPS/SCI/01', 'a code the teacher typed prints as typed')
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`)
  process.exit(1)
}
console.log('\nAll assessmentPaperLayout tests passed.')
