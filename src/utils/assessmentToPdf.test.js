/**
 * Regression tests for the Assessment → Print-window PDF renderer.
 *
 * These tests cover the three bug classes that caused content to be silently
 * dropped from the printed paper while still appearing in the on-screen
 * preview (PaperBlocks.jsx) and the Word export (assessmentToDocx.js):
 *
 *   B1 — Catalog shape diagrams (imageDiagram: {libraryKey, params}) were never
 *         rendered — neither on question stems, passage blocks, nor MCQ options.
 *   B2 — Fill-in-the-Blanks questions printed a bare word-bank line (shared with
 *         MCQ) but never rendered the statements with blank spans, nor replaced
 *         blanks with green-highlighted answers in scheme mode.
 *   B3 — answerFormat 'none'/'labelled_blanks', explicit answerLines=0, essay
 *         line-count (was hard-coded 10, should be DEFAULT_ANSWER_LINES.essay=8),
 *         and sub-part "(a)(b)(c)" blocks were all ignored.
 *
 * All tests use `buildPrintableHtml` (exported for test purposes) directly —
 * no DOM, no open browser window.
 *
 * Run:  node src/utils/assessmentToPdf.test.js
 */

import assert from 'node:assert/strict'
import { buildPrintableHtml, picturesReady } from './assessmentToPdf.js'
import { DEFAULT_ANSWER_LINES } from './assessmentPaperLayout.js'

// ─── helpers ────────────────────────────────────────────────────────────────

const BASE_ASSESSMENT = {
  schoolName: 'Test School', subject: 'Science', grade: '7',
  assessmentType: 'end_of_term', term: '1',
  showNameField: false, showDateField: false, showClassField: false, showMarksField: false,
}

function html(extraAssessment = {}, questions = [], mode = 'paper') {
  return buildPrintableHtml(
    { ...BASE_ASSESSMENT, ...extraAssessment },
    questions,
    mode,
  )
}

function makeQ(overrides) {
  return { id: 'q1', order: 0, marks: 1, text: 'Q text', options: [], ...overrides }
}

let failures = 0
function ok(cond, msg) {
  if (cond) {
    console.log(`  ✓ ${msg}`)
  } else {
    failures += 1
    console.error(`  ✗ ${msg}`)
  }
}

// ─── B1 — imageDiagram on question stem ──────────────────────────────────────

console.log('\nB1 — catalog shape diagrams')

{
  const out = html({}, [makeQ({
    type: 'short_answer',
    imageDiagram: { libraryKey: 'triangle', params: {} },
  })])
  ok(out.includes('<svg'), 'question stem imageDiagram renders an <svg element')
  ok(out.includes('q-diagram'), 'question stem imageDiagram is wrapped in .q-diagram')
}

{
  // MCQ with image-mode options, one using a catalog diagram
  const out = html({}, [makeQ({
    type: 'mcq',
    optionsMode: 'image',
    options: ['A', 'B', 'C', 'D'],
    correctAnswer: 0,
    optionMedia: [
      { diagram: { libraryKey: 'circle', params: {} } },
      { imageUrl: 'https://x/b.png' },
      null,
      null,
    ],
  })])
  ok(out.includes('<svg'), 'image-mode MCQ option with catalog diagram renders <svg')
  ok(out.includes('img-box'), 'image-mode option box is present')
}

{
  // MCQ with mixed-mode options, one using a catalog diagram
  const out = html({}, [makeQ({
    type: 'mcq',
    optionsMode: 'mixed',
    options: ['one', 'two', 'three', 'four'],
    correctAnswer: 0,
    optionMedia: [
      { diagram: { libraryKey: 'rectangle', params: {} } },
      null, null, null,
    ],
  })])
  ok(out.includes('<svg'), 'mixed-mode MCQ option with catalog diagram renders <svg')
}

{
  // Passage with imageDiagram
  const out = html({
    passages: [{
      id: 'ps1', order: 0,
      imageDiagram: { libraryKey: 'cylinder', params: { r: '3', h: '6' } },
      title: 'Study the shape',
    }],
  }, [makeQ({ order: 1, passageId: 'ps1', type: 'short_answer' })])
  ok(out.includes('<svg'), 'passage-level imageDiagram renders <svg in the passage box')
  ok(out.includes('q-diagram'), 'passage imageDiagram wrapped in .q-diagram')
}

// ─── B2 — fill_blanks rendering ──────────────────────────────────────────────

console.log('\nB2 — fill-in-the-blanks')

{
  const q = makeQ({
    type: 'fill_blanks',
    wordBank: ['soap', 'clean', 'water'],
    statements: [
      { text: 'We use ____ to wash our hands.', answers: ['soap'] },
      { text: 'Plants need ____ and ____', answers: ['water', 'sunlight'] },
    ],
  })
  const out = html({}, [q])
  ok(out.includes('fill-word-bank'), 'fill_blanks: word-bank box rendered (.fill-word-bank)')
  ok(out.includes('Word Bank:'), 'fill_blanks: "Word Bank:" label present')
  ok(out.includes('soap'), 'fill_blanks: word-bank word "soap" present')
  ok(out.includes('fill-row'), 'fill_blanks: statement rows rendered (.fill-row)')
  ok(out.includes('fill-label'), 'fill_blanks: statement labels rendered (.fill-label)')
  ok(out.includes('A.'), 'fill_blanks: first statement labelled "A."')
  ok(out.includes('B.'), 'fill_blanks: second statement labelled "B."')
  ok(out.includes('fill-gap'), 'fill_blanks: blank spans rendered (.fill-gap)')
  // The generic word-bank line must NOT be duplicated
  const wbOccurrences = (out.match(/Word Bank:/g) || []).length
  ok(wbOccurrences === 1, 'fill_blanks: "Word Bank:" appears exactly once (not duplicated by generic path)')
}

{
  // Scheme mode: blanks replaced by green answer text
  const q = makeQ({
    type: 'fill_blanks',
    showAnswer: true,
    wordBank: ['soap'],
    statements: [
      { text: 'We use ____ to wash our hands.', answers: ['soap'] },
    ],
  })
  const out = html({}, [q], 'scheme')
  ok(out.includes('fill-answer'), 'fill_blanks scheme mode: answer span rendered (.fill-answer)')
  ok(out.includes('soap'), 'fill_blanks scheme mode: the answer text is present')
  ok(!out.includes('class="fill-gap"'), 'fill_blanks scheme mode: no blank gap spans (answers fill them)')
  // renderAnswerBlock must not add a redundant "Expected answer:" block
  ok(!out.includes('Expected answer:'), 'fill_blanks scheme mode: no redundant "Expected answer:" block')
}

// ─── B3 — answer-space, sub-parts, defaults ──────────────────────────────────

console.log('\nB3 — answer space + sub-parts + defaults')

{
  // answerFormat 'none' → no lines at all. Use the HTML attribute form so the
  // CSS rule .answer-line { … } in the <style> block doesn't produce a false positive.
  const out = html({}, [makeQ({
    type: 'short_answer',
    answerFormat: 'none',
  })])
  ok(!out.includes('class="answer-line"'), 'answerFormat "none": no ruled lines printed')
}

{
  // labelled_blanks
  const out = html({}, [makeQ({
    type: 'short_answer',
    answerFormat: 'labelled_blanks',
    blankLabels: ['P', 'Q', 'R'],
  })])
  ok(out.includes('labelled-blank-row'), 'labelled_blanks: blank rows rendered')
  ok(out.includes('blank-label'), 'labelled_blanks: label spans present')
  ok(out.includes('P:'), 'labelled_blanks: label P present')
  ok(out.includes('Q:'), 'labelled_blanks: label Q present')
  ok(out.includes('R:'), 'labelled_blanks: label R present')
}

{
  // answerLines: 0 — explicit zero means no ruled space. Use the HTML attribute form
  // so the CSS rule .answer-line { … } doesn't produce a false positive.
  const out = html({}, [makeQ({
    type: 'short_answer',
    answerLines: 0,
  })])
  ok(!out.includes('class="answer-line"'), 'answerLines 0: no ruled lines (not coerced to 1)')
}

{
  // Essay default: must use DEFAULT_ANSWER_LINES.essay (= 8), not a hard-coded 10
  const out = html({}, [makeQ({ type: 'essay' })])
  const lineCount = (out.match(/class="answer-line"/g) || []).length
  ok(lineCount === DEFAULT_ANSWER_LINES.essay,
    `essay default: ${lineCount} lines === DEFAULT_ANSWER_LINES.essay (${DEFAULT_ANSWER_LINES.essay})`)
}

{
  // Short-answer default: DEFAULT_ANSWER_LINES.short (= 2)
  const out = html({}, [makeQ({ type: 'short_answer' })])
  const lineCount = (out.match(/class="answer-line"/g) || []).length
  ok(lineCount === DEFAULT_ANSWER_LINES.short,
    `short_answer default: ${lineCount} lines === DEFAULT_ANSWER_LINES.short (${DEFAULT_ANSWER_LINES.short})`)
}

{
  // Sub-parts: "(a) part sentence [marks]" rows
  const out = html({}, [makeQ({
    type: 'short_answer',
    subParts: [
      { text: 'Name the organ labelled P.', answer: 'heart', marks: 1, answerFormat: 'inline' },
      { text: 'State its function.', answer: 'pumps blood', marks: 2, answerFormat: 'lines', answerLines: 3 },
      { text: 'On the diagram.', answer: '', marks: 1, answerFormat: 'none' },
    ],
  })])
  ok(out.includes('subparts'), 'sub-parts: .subparts container rendered')
  ok(out.includes('subpart-row'), 'sub-parts: .subpart-row elements present')
  ok(out.includes('(a)'), 'sub-parts: first part labelled "(a)"')
  ok(out.includes('(b)'), 'sub-parts: second part labelled "(b)"')
  ok(out.includes('(c)'), 'sub-parts: third part labelled "(c)"')
  ok((out.match(/class="answer-line"/g) || []).length === 1 + 3, 'sub-parts: one line for a 1 mark question, and the 3 lines the teacher chose')
}

{
  // A part that asks a question gets one full line for each mark; a gap stays
  // inside a sentence, held to the word before it.
  const part = (text, marks = 1) => {
    const out = html({}, [makeQ({ type: 'short_answer', subParts: [{ text, marks, answerFormat: 'inline' }] })])
    return [/<span class="subpart-gap">/g, /class="answer-line"/g].map((re) => (out.match(re) || []).length).join()
  }
  ok(part('Name the largest organ') === '0,1', 'a 1 mark question: one full line')
  ok(part('Describe the process of fertilisation.', 3) === '0,3', 'a 3 mark question: three full lines')
  ok(part('The ____ is the largest organ') === '1,0', 'a gap typed in the sentence: that gap only')
  ok(part('3.47 + 2.86', 2) === '1,0', 'a sum: its short line stays beside it')
  const held = html({}, [makeQ({ type: 'short_answer', subParts: [{ text: 'Food goes to the ____.', marks: 1 }] })])
  ok(held.includes('<span class="gap-held">the <span class="subpart-gap"></span>.<em class="qmarks" style="font-size:9.5pt;">&nbsp;[1]</em></span>'), 'a gap never starts a row by itself')
}

{
  // One mark prints too, as in the preview and Word.
  ok(html({}, [makeQ({ type: 'short_answer', marks: 1 })]).includes('(1&nbsp;mark)'), 'a one-mark question prints "(1 mark)"')
  ok(html({}, [makeQ({ type: 'short_answer', marks: 3 })]).includes('(3&nbsp;marks)'), 'a three-mark question prints "(3 marks)"')
  ok(!html({ showQuestionMarks: false }, [makeQ({ type: 'short_answer', marks: 1 })]).includes('class="qmarks"'), 'marks switched off print nothing')
}

{
  // Sub-parts scheme mode: answer block shows "(a) answer (b) answer" pairs
  const out = html({}, [makeQ({
    type: 'short_answer',
    showAnswer: true,
    subParts: [
      { text: 'What is the organ?', answer: 'heart', marks: 1, answerFormat: 'inline' },
      { text: 'Describe its function.', answer: 'pumps blood', marks: 2, answerFormat: 'lines' },
    ],
  })], 'scheme')
  ok(out.includes('answer-block'), 'sub-parts scheme mode: answer-block div rendered')
  ok(out.includes('Answers:'), 'sub-parts scheme mode: "Answers:" label present')
  ok(out.includes('(a)'), 'sub-parts scheme mode: (a) pair present')
  ok(out.includes('heart'), 'sub-parts scheme mode: first answer text present')
  ok(out.includes('pumps blood'), 'sub-parts scheme mode: second answer text present')
}

// ─── Smoke — MCQ, matching, sequence don't crash ─────────────────────────────

console.log('\nSmoke — other question types')

{
  const out = html({}, [
    makeQ({ id: 'q1', order: 0, type: 'mcq', options: ['A', 'B', 'C', 'D'], correctAnswer: 2 }),
    makeQ({ id: 'q2', order: 1, type: 'matching',
      matchingLeft: ['Dog', 'Bird'], matchingRight: ['Bark', 'Sing'], matchingAnswer: [0, 1] }),
    makeQ({ id: 'q3', order: 2, type: 'sequence',
      sequenceItems: ['First', 'Second', 'Third'], sequenceAnswer: [1, 2, 3] }),
  ])
  ok(out.includes('options-text'), 'MCQ: options-text grid rendered')
  ok(out.includes('match-columns'), 'matching: match-columns rendered')
  ok(out.includes('seq-list'), 'sequence: seq-list rendered')
  ok(!out.includes('undefined'), 'no "undefined" strings leaked into output')
  ok(!out.includes('[object Object]'), 'no "[object Object]" leaked into output')
}

// ─── B4: figure labels — leader lines and collisions (§4.2) ──────────────────
//
// The print window drew the label pills and SILENTLY DROPPED the leader lines
// the preview and the Word export both draw, so a labelled diagram printed with
// labels floating and nothing pointing at the part. Nothing anywhere separated
// two labels dropped on the same spot either — they printed on top of each
// other. Both now come from the shared resolver, so all three renderers agree.

console.log('\nB4 — figure labels')
{
  const out = html({}, [makeQ({
    id: 'q1', order: 0, type: 'diagram', text: 'Name the parts.',
    imageUrl: 'https://example.test/heart.png',
    diagramMode: 'labeled',
    diagramLabels: [{ x: 0.25, y: 0.5, tx: 0.85, ty: 0.5, text: 'Aorta' }],
  })])
  ok(out.includes('<svg class="diagram-leaders"'), 'a leader-line layer is emitted at all')
  const line = /<line x1="([\d.]+)%" y1="[\d.]+%" x2="([\d.]+)%"/.exec(out)
  ok(Boolean(line), 'the leader line is drawn')
  if (line) {
    ok(Number(line[1]) > 25, `it starts outside the pill, toward the part (x1=${line[1]}%)`)
    ok(Math.abs(Number(line[2]) - 85) < 0.1, 'and ends exactly on the part')
  }
  ok(out.includes('<circle'), 'with a tip dot on the part')
}
{
  const out = html({}, [makeQ({
    id: 'q1', order: 0, type: 'diagram', text: 'Name the parts.',
    imageUrl: 'https://example.test/heart.png',
    diagramMode: 'labeled',
    diagramLabels: [{ x: 0.5, y: 0.5, text: 'Atrium' }, { x: 0.5, y: 0.5, text: 'Ventricle' }],
  })])
  const tops = [...out.matchAll(/class="diagram-label" style="left:([\d.]+)%;top:([\d.]+)%"/g)]
    .map(m => `${m[1]},${m[2]}`)
  ok(tops.length === 2, 'both pills are printed')
  ok(tops[0] !== tops[1], `and they no longer print at the same spot (${tops.join(' / ')})`)
}
{
  // A diagram whose labels carry no target keeps printing exactly as before —
  // this change must not start drawing lines on papers that never had them.
  const out = html({}, [makeQ({
    id: 'q1', order: 0, type: 'diagram', text: 'Name the parts.',
    imageUrl: 'https://example.test/heart.png',
    diagramMode: 'labeled',
    diagramLabels: [{ x: 0.2, y: 0.2, text: 'Aorta' }, { x: 0.8, y: 0.8, text: 'Apex' }],
  })])
  // (the stylesheet always carries the .diagram-leaders rule — look for the markup)
  ok(!out.includes('<svg class="diagram-leaders"'), 'no targets and no collisions → no leader layer')
  ok(out.includes('>Aorta<') && out.includes('>Apex<'), 'the labels still print')
}

// ─── B5: the marking key's twin figure (§4.3) ────────────────────────────────
//
// The brief asks for one source producing an unlabelled learner version and a
// labelled marking-scheme version with corresponding numbers. Only the first
// half existed: BOTH copies carried the same numbered figure and the answers
// appeared as a list underneath, so a teacher marking forty scripts had to
// cross-reference number → name → position for every question.
//
// The first assertion here is the one that matters most: the learner's copy
// must never carry an answer.

console.log('\nB5 — the marking key names the parts on the figure')

const HEART_Q = makeQ({
  id: 'q1', order: 0, type: 'diagram', text: 'Name the parts of the heart.',
  imageUrl: 'https://example.test/heart.png',
  diagramMode: 'identify',
  diagramLabels: [
    { x: 0.25, y: 0.3, text: 'Aorta' },
    { x: 0.6, y: 0.55, text: 'Left ventricle' },
  ],
})

{
  const paper = html({}, [HEART_Q], 'paper')
  ok(!paper.includes('Aorta'), 'the learner copy never prints an answer')
  ok(!paper.includes('Left ventricle'), 'not even the second one')
  // (the stylesheet always carries the rule — look for the markup)
  ok(!paper.includes('diagram-label diagram-label-answer'), 'and carries no answer pills')
  ok(paper.includes('diagram-label-num'), 'it still gets its numbered markers')
}
{
  const scheme = html({}, [HEART_Q], 'scheme')
  ok(scheme.includes('diagram-label diagram-label-answer'), 'the key names the parts on the picture')
  const names = [...scheme.matchAll(/class="diagram-label diagram-label-answer"/g)]
  ok(names.length === 2, `one pill per answered marker (${names.length})`)
  ok(scheme.includes('diagram-label-num'), 'and keeps the numbers so the two copies correspond')
}
{
  // Correspondence is only real if the numbers do not move between copies.
  const positions = (out) => [...out.matchAll(
    /class="diagram-label diagram-label-num" style="left:([\d.]+)%;top:([\d.]+)%"/g,
  )].map(m => `${m[1]},${m[2]}`)
  const learner = positions(html({}, [HEART_Q], 'paper'))
  const key = positions(html({}, [HEART_Q], 'scheme'))
  ok(learner.length === 2 && key.length === 2, 'both copies show both markers')
  ok(learner.join('|') === key.join('|'),
    `the numbers sit in the same places on both copies (${learner.join(' ')} vs ${key.join(' ')})`)
}
{
  // A labelled (annotation) diagram is NOT an answer key — "5 cm" on a maths
  // figure belongs on the learner's paper. This must not start hiding it.
  const annotated = html({}, [makeQ({
    id: 'q1', order: 0, type: 'diagram', text: 'Find the area.',
    imageUrl: 'https://example.test/rect.png',
    diagramMode: 'labeled',
    diagramLabels: [{ x: 0.5, y: 0.9, text: '5 cm' }],
  })], 'paper')
  ok(annotated.includes('5 cm'), 'an annotation still prints on the learner copy')
  ok(!annotated.includes('diagram-label diagram-label-answer'), 'and is not treated as an answer')
}

// ─── Header designs (paperHeaderDesign.js) ───────────────────────────────────

console.log('\nHeader designs — the current header is untouched; A, B and D print their own')
{
  const fields = { showNameField: true, showDateField: true, showClassField: true, showMarksField: true, duration: 60 }
  const q = [makeQ({ id: 'q1', order: 0, type: 'short_answer', text: 'Name a planet.', marks: 5 })]

  // A paper that never chose a design gets the SAME document as before: no
  // design stylesheet, no design markup, the old banner.
  const plain = html(fields, q)
  ok(!plain.includes('phd'), 'no design → no design stylesheet and no design markup')
  ok(plain.includes('class="banner"'), 'no design → the current banner')
  ok(html({ ...fields, headerStyle: { design: 'current', accent: 'navy' } }, q) === plain,
    'choosing "current" prints byte-for-byte what no choice prints')

  const classic = html({ ...fields, headerStyle: { design: 'classic', accent: 'maroon' } }, q)
  ok(classic.includes('.phd-d-classic .phd-band'), 'design A → the design stylesheet is in the document')
  ok(/<div id="pb-0" data-block-index="0" class="phd phd-d-classic phd-a-centre" style="--phd-accent:#7A1F2B">/.test(classic),
    'design A → the header is block 0, centred, with the chosen line colour')
  ok(!classic.includes('class="banner"'), 'design A replaces the current banner')
  ok(classic.includes('class="learner-row"'), 'design A keeps the standard name line')

  const badge = html({ ...fields, headerStyle: { design: 'badge' } }, q)
  ok(badge.includes('<span class="phd-time">TIME: 60 MINUTES</span>'), 'design B prints the time beside the title')
  ok(/<div id="pb-1" data-block-index="1" class="phd-fields phd-fields-boxed"/.test(badge), 'design B draws the name line as block 1, boxed')
  ok(!badge.includes('class="learner-row"'), 'design B does not also print the standard name line')
  ok(badge.includes('<span class="phd-cell-label">Total marks:</span><span class="phd-cell-total">/ 5</span>'),
    'design B puts the paper total in the boxed row')

  const bold = html({ ...fields, headerStyle: { design: 'bold' } }, q)
  ok(bold.includes('<div class="phd-subject">Science</div>'), 'design D prints the subject as typed')
  ok(bold.includes('<div class="phd-marks-total">/ 5</div>'), 'design D puts the paper total in the marks box')
  ok(bold.includes('class="phd-fields phd-fields-lines"') && !bold.includes('class="total-marks"'),
    'design D rules the name line and prints no second marks line')

  // Every field off: a design prints no name line at all — not the standard
  // rows the current header would fall back to.
  const none = html({ headerStyle: { design: 'badge' } }, q)
  ok(!none.includes('class="phd-fields') && !none.includes('class="learner-row"'),
    'design B with every field off prints no name line')
}

// ─── Cover pages (paperCoverDesign.js) ───────────────────────────────────────

console.log('\nCover pages — a full first sheet, then the questions on page 2')
{
  const fields = {
    showNameField: true, showDateField: true, showClassField: true, showMarksField: true, duration: 60,
    coverInstructions: 'Answer all the questions.\nUse a pen.',
  }
  const q = [makeQ({ id: 'q1', order: 0, type: 'short_answer', text: 'Name a planet.', marks: 5 })]
  const plain = html(fields, q)
  ok(!plain.includes('pcv'), 'no cover → no cover stylesheet and no cover markup')
  ok(html({ ...fields, firstPage: { kind: 'header', cover: 'bold' } }, q) === plain,
    'first page "header" prints byte-for-byte what no choice prints')

  for (const cover of ['classic', 'framed', 'bold', 'banner', 'sidebar']) {
    const out = html({ ...fields, firstPage: { kind: 'cover', cover } }, q)
    ok(new RegExp(`<div id="pb-0" data-block-index="0" class="pcv pcv-d-${cover}" style="--pcv-accent:#111111;min-height:\\d+mm">`).test(out),
      `${cover}: the cover is block 0 and fills its sheet`)
    ok(out.includes('<div id="pb-1" data-block-index="1" class="question'), `${cover}: the first question is block 1, straight after the cover`)
  }

  const cover = html({ ...fields, firstPage: { kind: 'cover', cover: 'classic' } }, q)
  ok(/\.pcv \{[^}]*break-after: page;/.test(cover), 'the cover stylesheet carries the page break after the cover')
  ok(!cover.includes('.phd {'), 'a cover does not pull in the header-design stylesheet')
  ok(!cover.includes('class="banner"') && !cover.includes('class="learner-row"') && !cover.includes('class="instructions"'),
    'the cover replaces the banner, the name lines and the instructions box')
  ok(cover.includes('<span class="pcv-instr-text">Answer all the questions.</span>') && cover.includes('<span class="pcv-instr-text">Use a pen.</span>'),
    'the paper\'s own instructions print on the cover, one per line')
  ok(cover.includes('Total marks: 5') && cover.includes('Time: 60 minutes'), 'the cover prints the paper total and the time')

  // The marking key keeps its ordinary header, whatever the paper opens with.
  const scheme = html({ ...fields, firstPage: { kind: 'cover', cover: 'classic' } }, q, 'scheme')
  ok(scheme.includes('class="banner"') && !scheme.includes('pcv'), 'the marking key prints the ordinary header, never a cover')
}

console.log('\nHow the sheet reads: one line per question, whole questions, the right order')
{
  const css = html()
  ok(/\.qbody > p:first-child \{ display: inline; \}/.test(css), 'the number, the question and its marks start on one line')
  ok(/\.question \.qline:last-child \{ break-after: auto;/.test(css), 'a question with nothing under it does not hold on to the next one')
  ok(css.includes('object-fit: contain') && /\.has-labels \{ width: fit-content; \}/.test(css), 'pictures keep their shape')
  ok(css.includes('"Page " counter(page) " of " counter(pages)'), 'every sheet has a page number')
  ok(!css.includes('@page :first'), 'a paper with no cover numbers its first sheet')
  ok(html({ firstPage: { kind: 'cover', cover: 'classic' } }).includes('@page :first { @top-right { content: none; } }'), 'a cover has no page number')

  const plain = html()
  ok(plain.includes('class="banner-top no-badge"') && !plain.includes('<div class="logo"'), 'no badge: no empty box, and the names sit in the middle')
  ok(!html({ schoolLogoUrl: 'https://example.com/b.png' }).includes('class="banner-top no-badge"'), 'a school with a badge keeps its column')
  ok(!plain.includes('class="line-2"') && plain.split('END OF TERM 1 TEST').length === 2 + (plain.match(/<title>[^<]*END OF TERM 1 TEST/) ? 1 : 0), 'the title prints once')

  const draw = html({}, [makeQ({ type: 'diagram', drawingHeight: 200, answerLines: 2 })])
  const body = draw.slice(draw.indexOf('class="qline"'))
  ok(body.indexOf('class="draw-canvas"') > 0 && body.indexOf('class="draw-canvas"') < body.indexOf('class="answer-lines"'), 'the drawing box comes before the answer lines')

  const cls = (q) => (html({}, [makeQ(q)]).match(/class="(question[^"]*)"/) || [])[1]
  ok(cls({ type: 'short_answer', answerLines: 3 }).includes('q-short'), 'a short answer and its lines stay on one sheet')
  ok(!cls({ type: 'short_answer', answerLines: 12 }).includes('q-short') && !cls({ type: 'essay' }).includes('q-short'), 'a long answer may run on')
  ok(cls({ type: 'short_answer', oral: true }).includes('keep-next'), 'an oral item is kept with its tick line')

  const passage = html({ passages: [{ id: 'p', order: 0, passageText: 'One day.\nIt rained.\n\nThe river rose.' }] })
  ok(passage.includes('<p>One day.<br>It rained.</p><p>The river rose.</p>'), 'a passage keeps its paragraphs and lines')

  const across = html({ mcqOptionLayout: 'horizontal' }, [makeQ({ type: 'mcq', options: ['a', 'b', 'c'], correctAnswer: 0 })])
  ok(across.includes('grid-template-columns:repeat(3,minmax(0,1fr))'), 'choices set side by side print side by side')

  const key = html({ showNameField: true, coverInstructions: 'Write your name.' }, [makeQ({ type: 'essay', correctAnswer: 'Any' })], 'scheme')
  ok(key.includes('>Marking key</span>') && key.includes('Total marks: 1'), 'the marking key is headed and gives the total')
  ok(!key.includes('Write your name.') && !key.includes('class="learner-row"') && !key.includes('class="answer-lines"'), 'and has no name line, learner instructions or answer lines')
}

console.log('\nPrinting waits for the pictures')
{
  const picture = (complete) => ({
    complete, on: {}, addEventListener(type, fn) { this.on[type] = fn },
  })
  const fakeWindow = (images) => {
    const notes = []
    return {
      notes,
      document: {
        images,
        body: { prepend: (el) => notes.push(el) },
        createElement: () => ({ setAttribute() {}, remove() { notes.length = 0 } }),
      },
    }
  }
  const settled = async (promise) => {
    let done = false
    promise.finally(() => { done = true })
    await new Promise((r) => setTimeout(r, 0))
    return done
  }
  ok(await settled(picturesReady(fakeWindow([picture(true)]))), 'pictures already there: no wait')
  const a = picture(false)
  const b = picture(false)
  const win = fakeWindow([a, b])
  const waiting = picturesReady(win)
  ok(!(await settled(waiting)) && win.notes[0]?.textContent === 'Getting the pictures ready…', 'it waits, and says why')
  a.on.load()
  ok(!(await settled(waiting)), 'one of two is not enough')
  b.on.error()
  ok(await settled(waiting) && win.notes.length === 0, 'a picture that fails does not hold the paper back, and the note goes')
  await picturesReady(fakeWindow([picture(false)]), 5)
  ok(true, 'a picture that never answers is given up on')
}

// ─── Result ───────────────────────────────────────────────────────────────────

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`)
  process.exit(1)
}
console.log('\nAll assessmentToPdf tests passed.')
