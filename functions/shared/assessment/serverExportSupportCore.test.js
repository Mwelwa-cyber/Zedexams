/**
 * Which papers the server's Word/PDF renderer may draw.
 * Run: node functions/shared/assessment/serverExportSupportCore.test.js
 */
import assert from 'node:assert/strict'
import { assessServerExportSupport, fitsServerPdfFont } from './serverExportSupportCore.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ok  ${name}`) }

const doc = (...content) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content }] })
const paper = {
  title: 'Test', grade: '4', subject: 'Mathematics', schoolName: 'Lusaka Primary', schoolLogoUrl: '',
  coverInstructions: 'Answer all questions.', mcqOptionLayout: 'vertical', mcqAnswerChoiceCount: 4,
  answerChoiceCount: 4, showQuestionMarks: true, nameFieldStyle: 'name', optionLetterCase: 'auto', footerText: '',
  footerCode: 'MATH/G4/2026', footerCodeSource: 'auto', endOfPaperText: '— END OF PAPER —',
  layout: { pageSize: 'a4', orientation: 'portrait', margins: 'normal', bodyFont: 'auto', bodySize: 'auto' },
  headerStyle: { design: 'current', titleAlign: 'auto', accent: 'black', showBadge: true },
  firstPage: { kind: 'header', cover: 'classic' },
  parts: [{ id: 'p1', title: 'Multiple choice', instructions: '', answerChoiceCount: 0, marks: 0 }],
  passages: [], pagebreaks: [], ungroupedOrder: 0,
}
const mcq = {
  type: 'mcq', partId: 'p1', text: doc({ type: 'text', text: '2 + 2?' }), options: ['3', '4', '5', '6'], correctAnswer: 1,
  marks: 1, explanation: '', imageUrl: '', imageWidth: 'full', imageDiagram: null, diagramText: '', images: [],
  optionMedia: [], subParts: [], answerFormat: 'lines', answerLines: null, blankLabels: [],
}
const short = { ...mcq, type: 'short_answer', text: '<p>Name a shape.</p>', options: ['', '', '', ''], correctAnswer: 'circle' }
const reasons = (a, qs, opts) => assessServerExportSupport({ ...paper, ...a }, qs, opts).reasons

test('a plain paper as the studio saves it is drawn by the server, every format', () => {
  for (const opts of [{ format: 'docx', mode: 'paper' }, { format: 'pdf', mode: 'paper' }, { format: 'docx', mode: 'scheme' }]) {
    assert.deepEqual(reasons({}, [mcq, short], opts), [])
  }
})

test('everything the server renderer drops goes to the browser', () => {
  const cases = {
    diagram: { imageDiagram: { libraryKey: 'triangle' } },
    'extra-pictures': { images: [{ url: 'https://firebasestorage.googleapis.com/a' }] },
    'option-pictures': { optionMedia: [{ imageUrl: 'https://firebasestorage.googleapis.com/a' }] },
    table: { tableData: { rows: [] } },
    'sub-questions': { subParts: [{ text: 'a' }] },
    'word-bank': { wordBank: ['sun'] },
    matching: { matchingLeft: ['a'] },
    statements: { statements: ['I'] },
    oral: { oral: true },
    'answer-space': { answerFormat: 'drawing' },
    'picture-source': { imageUrl: 'https://example.com/x.png' },
  }
  for (const [reason, extra] of Object.entries(cases)) {
    assert.deepEqual(reasons({}, [{ ...short, ...extra }]), [reason], reason)
  }
  for (const type of ['matching', 'sequence', 'fill_blanks', 'numeric', 'diagram', 'something_new']) {
    assert.deepEqual(reasons({}, [{ ...short, type }]), ['question-type'], type)
  }
})

test('formatting that carries meaning is not flattened away', () => {
  for (const text of [
    '10<sup>2</sup>', '<p>The <u>big</u> dog</p>', '<ul><li>one</li></ul>', '<span data-math="x"></span>', '\\frac{1}{2}',
    doc({ type: 'text', text: 'big', marks: [{ type: 'underline' }] }), doc({ type: 'mathFraction' }),
  ]) assert.deepEqual(reasons({}, [{ ...short, text }]), ['rich-text'], text)
})

test('the page the teacher designed is kept', () => {
  const cases = {
    'cover-page': { firstPage: { kind: 'cover' } },
    'header-design': { headerStyle: { design: 'badge' } },
    'school-badge': { schoolLogoUrl: 'https://firebasestorage.googleapis.com/logo' },
    'footer-code': { footerCode: 'LPS/01', footerCodeSource: 'manual' },
    'closing-line': { endOfPaperText: 'Well done!' },
    'page-breaks': { pagebreaks: [{ id: 'b', order: 2 }] },
    'type-settings': { layout: { bodySize: 'large' } },
    'early-years': { grade: 'ECE_R' },
    'choice-count': { mcqAnswerChoiceCount: 5, answerChoiceCount: 5 },
    'passage-picture': { passages: [{ id: 'x', title: 'Map', imageUrl: 'https://a/b' }] },
  }
  const member = { ...mcq, passageId: 'x' }
  for (const [reason, a] of Object.entries(cases)) assert.deepEqual(reasons(a, [member]), [reason], reason)
})

test('the marking key goes to the browser when it has notes the server drops', () => {
  const q = { ...mcq, explanation: 'Because two and two make four.' }
  assert.deepEqual(reasons({}, [q], { mode: 'scheme' }), ['marking-notes'])
  assert.deepEqual(reasons({}, [q], { mode: 'paper' }), [])
})

test('the server PDF never gets a character its font lacks; Word still may', () => {
  for (const ch of ['√', '≤', 'π', 'Δ', 'ŋ', '⅓']) {
    assert.equal(fitsServerPdfFont(ch), false, ch)
    const q = { ...short, text: `Find ${ch}` }
    assert.deepEqual(reasons({}, [q], { format: 'pdf' }), ['pdf-characters'])
    assert.deepEqual(reasons({}, [q], { format: 'docx' }), [])
  }
  assert.ok(fitsServerPdfFont('5 × 3 ÷ 2 = 7½ – “café” °C'))
})

console.log(`\nserverExportSupport: ${passed} tests passed`)
