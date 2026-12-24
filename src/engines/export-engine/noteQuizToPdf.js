/**
 * Export a note's practice quiz as a printable .pdf for teachers.
 *
 * Teachers use the end-of-note quiz in class, on paper, rather than sitting it
 * as a timed quiz the way learners do. So the quiz prints as two SEPARATE
 * documents:
 *
 *   • the question paper (`includeAnswers: false`, the default) — questions,
 *     A/B/C/D choices and a name line, with no answers anywhere on it, so it
 *     can be copied and handed out;
 *   • the answer key (`includeAnswers: true`) — each question's correct
 *     answer, with the explanation where the quiz has one.
 *
 * Same two-layer contract as every exporter here (see index.js): a pure
 * `buildNoteQuizPrintableHtml` string builder, and `download…` / `print…`
 * wrappers around it through `makePdfExporter`.
 *
 * Input is the quiz document plus its ordered `questions` subcollection, as
 * `getQuizById` / `getQuestions` return them. Question text may be stored as
 * plain text, sanitised HTML or a Tiptap doc; `richTextToPlainText` (the same
 * reader the paper layout uses) turns any of them into readable text.
 */
import { makePdfExporter, escapeHtml as safe } from '../../utils/htmlPdfExport.js'
import { richTextToPlainText } from '../../utils/quizRichText.js'
import { canonicalizeQuestionType } from '../../utils/questionType.js'

const BRAND = '#059669'
const LETTERS = 'ABCDEFGHIJKLMNOPQRST'

function plain(value) {
  if (value == null || value === '') return ''
  if (typeof value === 'number') return String(value)
  return richTextToPlainText(value).replace(/\s+/g, ' ').trim()
}

/** Drop a letter the author baked into an option ("A. maize" at index 0). */
function stripLetter(text, index) {
  const letter = LETTERS[index]
  if (!letter) return text
  const re = new RegExp(`^\\(?${letter}[.)]\\s+`, 'i')
  return text.replace(re, '')
}

function imagesOf(q) {
  const urls = []
  if (typeof q?.imageUrl === 'string' && q.imageUrl) urls.push(q.imageUrl)
  for (const img of Array.isArray(q?.images) ? q.images : []) {
    const url = img?.url || img?.imageUrl
    if (typeof url === 'string' && url && !urls.includes(url)) urls.push(url)
  }
  return urls
}

/**
 * One question in the shape both documents read. Pure; exported for tests.
 * `answer` is display text ("B. maize", "True", "12 cm"); '' when the
 * question carries no usable key.
 */
export function printableQuestion(q, index) {
  const type = canonicalizeQuestionType(q?.type) || 'mcq'
  let options = (Array.isArray(q?.options) ? q.options : [])
    .map((o, i) => stripLetter(plain(o), i))
  if (type === 'tf' && !options.length) options = ['True', 'False']
  const isChoice = (type === 'mcq' || type === 'tf') && options.length > 0
  const raw = q?.correctAnswer
  let answer = ''
  let answerLetter = ''
  if (isChoice) {
    const at = typeof raw === 'number' ? raw : Number.parseInt(raw, 10)
    if (Number.isInteger(at) && at >= 0 && at < options.length) {
      answerLetter = LETTERS[at]
      answer = options[at]
    } else if (typeof raw === 'string' && raw.trim()) {
      // A key stored as the letter or the option text.
      const byLetter = LETTERS.indexOf(raw.trim().toUpperCase())
      const byText = options.findIndex((o) => o.toLowerCase() === plain(raw).toLowerCase())
      const hit = byLetter >= 0 && byLetter < options.length && raw.trim().length === 1 ? byLetter : byText
      if (hit >= 0) { answerLetter = LETTERS[hit]; answer = options[hit] }
    }
  } else {
    answer = plain(raw)
  }
  return {
    number: index + 1,
    type,
    isChoice,
    text: plain(q?.text) || plain(q?.sharedInstruction),
    options,
    images: imagesOf(q),
    marks: Number.isFinite(q?.marks) ? q.marks : 1,
    answer,
    answerLetter,
    explanation: plain(q?.explanation),
  }
}

function header(quiz, includeAnswers, schoolName) {
  const meta = [
    quiz?.grade ? `Grade ${quiz.grade}` : '',
    quiz?.subject || '',
  ].filter(Boolean).join(' · ')
  return `
  <div class="masthead">
    <div>
      ${schoolName ? `<div class="brand">${safe(schoolName)}</div><div class="brand-sub">ZedExams</div>` : '<div class="brand">ZedExams</div>'}
    </div>
    <div class="doc-type">${includeAnswers ? 'ANSWER KEY — Teacher Copy' : 'PRACTICE QUIZ — Learner Copy'}</div>
  </div>
  <h1>${safe(quiz?.title || 'Practice quiz')}</h1>
  ${meta ? `<p class="meta">${safe(meta)}</p>` : ''}`
}

/** Choices short enough to print side by side: 4, 2 or 1 across. */
export function optionColumns(options) {
  const longest = Math.max(0, ...options.map((o) => o.length))
  if (options.length >= 3 && longest <= 14) return 4
  return longest <= 38 ? 2 : 1
}

function questionHtml(item) {
  const pictures = item.images.map((src) => `<img class="q-img" src="${safe(src)}" alt="">`).join('')
  const body = item.isChoice
    ? `<ol class="opts opts-${optionColumns(item.options)}">${item.options.map((o, i) => `<li><span class="opt-letter">${LETTERS[i]}.</span> ${safe(o)}</li>`).join('')}</ol>`
    : '<div class="lines"><div></div><div></div></div>'
  return `
    <div class="question">
      <p><strong>${item.number}.</strong> ${safe(item.text || '(question text missing)')}</p>
      ${pictures}
      ${body}
    </div>`
}

function answerHtml(item) {
  const key = item.isChoice
    ? (item.answerLetter ? `${item.answerLetter}. ${item.answer}` : '')
    : item.answer
  return `
    <div class="answer">
      <p><strong>${item.number}.</strong> <span class="answer-text">${safe(key || 'No answer stored — check this question')}</span></p>
      ${item.explanation ? `<p class="why">${safe(item.explanation)}</p>` : ''}
    </div>`
}

/**
 * The printable HTML for the question paper or the answer key.
 * Pure string builder — exported for the plain-node export tests.
 *
 * @param {{ quiz: object, questions: object[] }} data
 * @param {{ includeAnswers?: boolean, schoolName?: string }} [opts]
 */
export function buildNoteQuizPrintableHtml(data, { includeAnswers = false, schoolName = '' } = {}) {
  const quiz = data?.quiz || {}
  const items = (Array.isArray(data?.questions) ? data.questions : []).map(printableQuestion)
  const totalMarks = items.reduce((s, q) => s + q.marks, 0)

  const content = includeAnswers
    ? `
  <div class="ak-banner">&#128273; Answer key — keep this copy for yourself</div>
  <h2>Answers</h2>
  ${items.map(answerHtml).join('')}`
    : `
  <div class="name-block">
    <div>Name: ______________________________________</div>
    <div>Class: __________</div>
    <div>Date: __________</div>
  </div>
  <div class="instructions">Answer all ${items.length} questions. For each choice question, circle the letter of the best answer.${totalMarks ? ` Total: ${totalMarks} marks.` : ''}</div>
  ${items.map(questionHtml).join('')}
  <div class="score">Score: ______ / ${totalMarks || items.length}</div>`

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${safe(quiz.title || 'Practice quiz')}${includeAnswers ? ' — Answer key' : ''}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{font-family:"Times New Roman",Georgia,serif;color:#0f172a;background:#fff;font-size:12pt;line-height:1.35}
  body{padding:22px 30px;max-width:210mm;margin:0 auto}

  .masthead{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid ${BRAND};padding-bottom:8px;margin-bottom:14px}
  .brand{font-size:15pt;font-weight:800;color:${BRAND}}
  .brand-sub{font-size:8.5pt;color:#64748b;text-transform:uppercase;letter-spacing:.7px;margin-top:1px}
  .doc-type{font-size:9pt;color:#64748b;text-align:right}

  h1{font-size:16pt;font-weight:800;text-align:center;margin:0 0 4px}
  .meta{text-align:center;color:#475569;font-size:10.5pt;margin-bottom:12px}
  h2{font-size:11.5pt;font-weight:800;color:${BRAND};text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid ${BRAND};padding-bottom:3px;margin:12px 0 8px}

  .name-block{display:flex;justify-content:space-between;gap:16px;border:1px solid #94a3b8;padding:6px 10px;font-size:10.5pt;margin-bottom:12px}
  .instructions{background:#f8fafc;border-left:3px solid ${BRAND};padding:7px 12px;margin-bottom:14px;font-size:10.5pt;font-style:italic}

  .question{margin-bottom:9px}
  .q-img{display:block;max-width:55%;max-height:220px;margin:6px 0 6px 18px}
  .opts{list-style:none;margin:3px 0 0 18px;display:flex;flex-wrap:wrap}
  .opts li{margin:1px 0;padding-right:10px;width:100%}
  .opts-2 li{width:50%}
  .opts-4 li{width:25%}
  .opt-letter{display:inline-block;min-width:22px;font-weight:700}
  .lines div{border-bottom:1px solid #94a3b8;height:24px;margin-left:18px}
  .score{text-align:right;font-weight:700;margin-top:18px}

  .ak-banner{background:#f0fdf4;border:1.5px solid #86efac;border-radius:4px;padding:6px 12px;margin-bottom:12px;color:#15803d;font-weight:700;font-size:10pt}
  .answer{margin-bottom:8px}
  .answer-text{color:${BRAND};font-weight:700}
  .why{font-size:10pt;color:#475569;margin-left:18px}

  /* Kept out of @media print: the PDF download rasterises in screen media and
     reads these to decide where NOT to cut a page. */
  .question,.answer,.name-block{page-break-inside:avoid;break-inside:avoid}

  @media print{
    body{padding:12mm 16mm;max-width:none}
    h2{page-break-after:avoid}
  }
</style>
</head>
<body>
  ${header(quiz, includeAnswers, String(schoolName || '').trim())}
  ${content}
</body>
</html>`
}

const exporter = makePdfExporter(buildNoteQuizPrintableHtml, { emptyMessage: 'This quiz has no questions to print.' })

/** A file name from the quiz title: "Fractions — Practice Quiz" → "fractions-practice-quiz". */
export function noteQuizFileName(title, includeAnswers = false) {
  const base = String(title || 'practice-quiz')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'practice-quiz'
  return `${base}${includeAnswers ? '-answer-key' : ''}.pdf`
}

/**
 * Download the question paper, or with `includeAnswers: true` the separate
 * answer key, as a real .pdf. Falls back to the print dialog if rendering
 * fails.
 */
export async function downloadNoteQuizPdf(data, { attribution = false, includeAnswers = false, schoolName = '' } = {}) {
  if (!data?.questions?.length) throw new Error('This quiz has no questions to print.')
  return exporter.download(data, noteQuizFileName(data?.quiz?.title, includeAnswers), { attribution, includeAnswers, schoolName })
}

export function printNoteQuizPdf(data, { attribution = false, includeAnswers = false, schoolName = '' } = {}) {
  return exporter.print(data, { attribution, includeAnswers, schoolName })
}
