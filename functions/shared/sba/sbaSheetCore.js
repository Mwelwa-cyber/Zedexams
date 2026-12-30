/**
 * One School Based Assessment task, read into the parts a sheet is printed from.
 *
 * The AI writes a task as text. This module is the only place that text is
 * turned into a stem, parts (a) (b) (c), tables, blanks and room to answer, so
 * the screen, the PDF and the Word file cannot read the same task differently.
 * `checkSbaTask` lives beside it because it judges the same reading: the
 * generator asks the AI again when it finds a fault, and the studio stops a
 * learner's sheet that still has one.
 *
 * Pure: imported by the Cloud Functions and by the browser. No DOM, no Firebase.
 */

const PART_LETTERS = 'abcdefghij'
const str = (v) => (typeof v === 'string' ? v.trim() : '')
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0)
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

/* ── Text ──────────────────────────────────────────────────────────────── */

const BLANK = '__________'

/** The model's text with stray markdown removed and every blank one length. */
function tidy(text) {
  return str(text)
    .replace(/\r\n?/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/`+/g, '')
    .replace(/\\_/g, '_')
    .replace(/[_]{3,}(?:\s+_{3,})*/g, BLANK)
}

/** `**bold**` and `*italic*` as runs. A star between numbers is a times sign. */
export function inlineRuns(text) {
  const runs = []
  const re = /\*\*(\S(?:[^*]*?\S)?)\*\*|(^|[\s(“"'])\*(?!\*)(\S(?:[^*\n]*?\S)?)\*(?=$|[\s.,;:!?)”"'])/g
  const source = String(text ?? '')
  let last = 0
  const push = (value, style) => { if (value) runs.push({ text: value, ...style }) }
  for (let m = re.exec(source); m; m = re.exec(source)) {
    push(source.slice(last, m.index) + (m[2] || ''))
    push(m[1] || m[3], m[1] ? { bold: true } : { italic: true })
    last = m.index + m[0].length
  }
  push(source.slice(last))
  return runs.map((r) => ({ ...r, text: r.text.replace(/\*\*/g, '') })).filter((r) => r.text)
}

export const runsText = (runs) => (runs || []).map((r) => r.text).join('')

const isTableLine = (line) => /^\s*\|.*\|\s*$/.test(line) || (line.match(/\|/g) || []).length >= 2
const isRuleLine = (line) => /^[\s|:-]+$/.test(line) && line.includes('-')

/** A cell the learner fills in: empty, dots or a blank line. */
const cellText = (cell) => {
  const value = str(cell).replace(/\\\|/g, '|')
  return /^[_.…\s?-]*$/.test(value) ? '' : value
}

function readTable(lines) {
  const rows = lines.filter((l) => !isRuleLine(l))
    .map((l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(cellText))
  if (rows.length < 2) return null
  return normaliseTable({ headers: rows[0], rows: rows.slice(1) })
}

/** A `{headers, rows}` table with every row the same width, or null. */
export function normaliseTable(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) return null
  // Saved tasks hold each row as {cells: []}; the database has no array of arrays.
  const cells = (row) => (Array.isArray(row) ? row : Array.isArray(row?.cells) ? row.cells : [])
    .map((c) => cellText(c == null ? '' : String(c)))
  const headers = cells(raw.headers).slice(0, 7)
  const rows = raw.rows.map(cells).filter((r) => r.length).slice(0, 24)
  const width = Math.min(7, Math.max(headers.length, ...rows.map((r) => r.length), 0))
  if (width < 2 || rows.length === 0) return null
  const pad = (row) => Array.from({ length: width }, (_, i) => row[i] || '')
  return { headers: headers.some(Boolean) ? pad(headers) : [], rows: rows.map(pad) }
}

const tableHasRoom = (table) => Boolean(table) && table.rows.some((r) => r.some((c) => !c || c.includes('___')))

/**
 * Read a piece of text into blocks:
 *   {t:'p', runs}  {t:'list', ordered, items:[runs]}  {t:'table', headers, rows}
 *   {t:'field', label}  a named line to write on      {t:'lines', n}
 */
export function readBlocks(text) {
  const lines = tidy(text).split('\n')
  const out = []
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].trim()
    if (!line) continue
    if (isTableLine(line)) {
      const start = i
      while (i + 1 < lines.length && (isTableLine(lines[i + 1]) || isRuleLine(lines[i + 1]))) i += 1
      const table = readTable(lines.slice(start, i + 1))
      if (table) { out.push({ t: 'table', ...table }); continue }
      i = start
    }
    if (/^[_\s]+$/.test(line)) {
      const last = out[out.length - 1]
      if (last && last.t === 'lines') last.n = Math.min(20, last.n + 1)
      else out.push({ t: 'lines', n: 1 })
      continue
    }
    // "Work it out. Answer: ____" is a sentence and then a named line.
    const tail = line.match(/^(.*[.?!])\s+([^.?!_]{1,30})[:=]\s*_{3,}\s*$/)
    if (tail) out.push({ t: 'p', runs: inlineRuns(tail[1]) })
    if (tail) line = `${tail[2]}: ${BLANK}`
    // A blank after a finished sentence is only "write here"; the lines under
    // the question are that room.
    line = line.replace(/([.?!)\]])\s*_{3,}\s*$/, '$1')
    const field = line.match(/^([^.?!_]{1,60}?)[:=]\s*_{3,}\s*$/)
    if (field) { out.push({ t: 'field', label: field[1].replace(/\*\*/g, '').trim() }); continue }
    const item = line.match(/^(?:([-•])|(\d{1,2})[.)])\s+(.+)$/)
    if (item) {
      const ordered = Boolean(item[2])
      const last = out[out.length - 1]
      if (last && last.t === 'list' && last.ordered === ordered) last.items.push(inlineRuns(item[3]))
      else out.push({ t: 'list', ordered, items: [inlineRuns(item[3])] })
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/)
    out.push({ t: 'p', runs: heading ? [{ text: heading[1].replace(/\*\*/g, ''), bold: true }] : inlineRuns(line) })
  }
  return out
}

const TAIL_MARKS = /\s*[[(]\s*(\d{1,3})\s*(?:marks?|mks?)?\s*[\])]\s*\.?\s*$/i

/** "… [2 marks]" → the text without it, and 2. */
export function takeTailMarks(text) {
  const m = String(text || '').match(TAIL_MARKS)
  // A bare "(7)" at the end may be part of the sentence; "[7]" and "(7 marks)" are not.
  if (!m || (/\(\s*\d+\s*\)\s*\.?\s*$/.test(m[0]))) return { text: str(text), marks: 0 }
  return { text: str(text).slice(0, m.index).trim(), marks: Number(m[1]) }
}

/**
 * Split "stem (a) … (b) …". The letters must run a, b, c in order, and each must
 * start a line or follow the end of a sentence, so "the angle in (b)" stays put.
 */
export function splitParts(text) {
  const source = tidy(text)
  const marks = []
  const re = /(^|\n|[.:?!;\]…]["”']?\s+|_{3,}\s*)(?:\*\*)?\(?([a-j])\)(?:\*\*)?\s+(?=\S)/g
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m[2] !== PART_LETTERS[marks.length]) continue
    marks.push({ at: m.index + m[1].length, from: m.index + m[0].length })
    re.lastIndex = m.index + m[0].length
  }
  if (marks.length < 2) return { stem: source, parts: [] }
  return {
    stem: source.slice(0, marks[0].at).trim(),
    parts: marks.map((mark, i) => {
      const body = source.slice(mark.from, marks[i + 1] ? marks[i + 1].at : undefined).trim()
      const tail = takeTailMarks(body)
      return { label: PART_LETTERS[i], prompt: tail.text, marks: tail.marks }
    }),
  }
}

/* ── Room to answer ────────────────────────────────────────────────────── */

const DRAWS = /\b(draw|sketch|construct|plot)\b(?!\s+(?:a\s+|the\s+)?(?:conclusions?|attention|lots?|water)\b)/i
const WORKS_OUT = /\b(calculate|work out|solve|evaluate|simplify|find the|how (?:many|much|far|long)|show (?:all )?your working|what is the (?:area|perimeter|volume|size|cost|total|value|sum|difference|product|average|mean))\b/i

function answerSpace({ text, marks, blocks, table, figure, asked, lines, maths }) {
  const size = marks || 1
  const lineCount = clamp(num(lines) || (size >= 8 ? Math.round(size * 1.6) : size <= 2 ? size : size + 1), 1, 24)
  if (asked === 'none') return { kind: 'none' }
  if (asked === 'drawing') return { kind: 'drawing', mm: clamp(40 + size * 7, 50, 90) }
  if (asked === 'working') return { kind: 'working', mm: clamp(12 + size * 5, 18, 50) }
  if (asked === 'lines') return { kind: 'lines', n: lineCount }
  if (tableHasRoom(table) || blocks.some((b) => b.t === 'lines' || b.t === 'field' || (b.t === 'table' && tableHasRoom(b)))) {
    return { kind: 'none' }
  }
  if (figure && /label-it/.test(String(figure.params?.labels || ''))) return { kind: 'none' }
  // Every blank to fill is in the sentence itself.
  if (blocks.some((b) => b.t === 'p' && runsText(b.runs).includes(BLANK))) return { kind: 'none' }
  if (DRAWS.test(text)) return { kind: 'drawing', mm: clamp(40 + size * 7, 50, 90) }
  if (maths && WORKS_OUT.test(text)) return { kind: 'working', mm: clamp(12 + size * 5, 18, 50) }
  return { kind: 'lines', n: lineCount }
}

/* ── Questions ─────────────────────────────────────────────────────────── */

/** The working box brings its own "Answer" line, so the text's own is dropped. */
const withoutAnswerLine = (blocks, text, maths) => (maths && WORKS_OUT.test(text)
  ? blocks.filter((b) => !(b.t === 'field' && /^(final )?answer$/i.test(b.label)))
  : blocks)

const figureOf = (d) => (d && d.libraryKey ? { libraryKey: d.libraryKey, params: d.params || {} } : null)

const isMaths = (task) => task?.markingScheme?.style === 'method_marks'
  || /math/i.test(String(task?.header?.subject || ''))

function readQuestion(q, index, maths) {
  // `prompt` repeats the parts and the table for phones that read only text.
  let text = str(q.stem === undefined ? q.prompt : q.stem)
  let section = str(q.section)
  const heading = text.match(/^\s*(?:\*\*)?\s*(section\s+[a-h]\b[^\n]*)\n+([\s\S]+)$/i)
  if (heading) {
    section = section || heading[1].replace(/\*\*/g, '').trim()
    text = heading[2].trim()
  }
  const split = q.parts?.length
    ? { stem: tidy(text), parts: q.parts.map((p, i) => ({ ...p, label: PART_LETTERS[i], ...withTail(p) })) }
    : splitParts(text)
  const stem = takeTailMarks(split.stem)
  const marks = num(q.marks)
  const figure = figureOf(q.diagram)
  const table = normaliseTable(q.table)
  const blocks = withoutAnswerLine(readBlocks(stem.text), stem.text, maths)
  const room = (part, partMarks, ownBlocks, ownTable, ownFigure) => answerSpace({
    text: part.prompt ?? stem.text, marks: partMarks, blocks: ownBlocks, table: ownTable, figure: ownFigure,
    asked: str(part.answerSpace), lines: part.lines, maths,
  })
  const parts = split.parts.map((part) => {
    const own = withoutAnswerLine(readBlocks(part.prompt), part.prompt, maths)
    const partTable = normaliseTable(part.table)
    return {
      label: part.label, marks: num(part.marks), blocks: own, table: partTable,
      space: room(part, num(part.marks), own, partTable, null),
    }
  })
  return {
    number: num(q.number) || index + 1,
    section, marks, blocks, figure, table, parts,
    space: parts.length ? { kind: 'none' } : room({ answerSpace: q.answerSpace, lines: q.lines }, marks, blocks, table, figure),
  }
}

function withTail(part) {
  const tail = takeTailMarks(tidy(part.prompt))
  return { prompt: tail.text, marks: num(part.marks) || tail.marks }
}

/** Every question of a task, read for printing. Never carries an answer. */
export function readQuestions(task) {
  return (Array.isArray(task?.questions) ? task.questions : [])
    .map((q, i) => readQuestion(q || {}, i, isMaths(task)))
    .filter((q) => q.blocks.length || q.parts.length || q.table || q.figure)
}

/**
 * The words a teacher reads aloud. A listening passage or a dictation printed
 * on the learner's sheet is the answer sheet.
 */
export function isReadAloud(task) {
  const header = task?.header || {}
  return /listening[\s_-]*comp|dictation/i.test(`${header.taskType || ''} ${header.title || ''}`)
}

/** A task the learner answers by writing one long piece. */
export function isComposition(task) {
  const header = task?.header || {}
  return /composition|essay|creative writing/i.test(`${header.taskType || ''}`)
}

/* ── Marking scheme ────────────────────────────────────────────────────── */

const partOf = (text) => String(text || '').match(/^\s*(?:Q?\d+\s*)?\(?([a-j])\)[\s:.–-]+/i)

/**
 * One row for each question, or for each part when both the answer and the
 * marks can be told apart by part.
 */
export function readScheme(task) {
  const rows = []
  const source = (Array.isArray(task?.questions) ? task.questions : [])
  readQuestions(task).forEach((question, i) => {
    const q = source.find((x) => num(x?.number) === question.number) || source[i] || {}
    const points = (Array.isArray(q.markAllocation) ? q.markAllocation : [])
      .filter((m) => str(m?.description)).map((m) => ({ text: str(m.description), marks: num(m.marks) }))
    if (q.parts?.some((p) => str(p.answer))) {
      q.parts.forEach((p, k) => {
        const own = (Array.isArray(p.markAllocation) ? p.markAllocation : [])
          .filter((m) => str(m?.description)).map((m) => ({ text: str(m.description), marks: num(m.marks) }))
        rows.push({ no: `${question.number}(${PART_LETTERS[k]})`, blocks: readBlocks(p.answer), points: own, marks: num(p.marks) })
      })
      return
    }
    const answers = question.parts.length ? splitParts(`\n${str(q.answer)}`).parts : []
    if (answers.length && answers.length === question.parts.length) {
      const taken = new Set()
      question.parts.forEach((part, k) => {
        const own = points.filter((p, j) => {
          const letter = partOf(p.text)?.[1]?.toLowerCase()
          if (letter !== part.label) return false
          taken.add(j)
          return true
        }).map((p) => ({ ...p, text: p.text.replace(partOf(p.text)[0], '') }))
        rows.push({
          no: `${question.number}(${part.label})`, blocks: readBlocks(answers[k].prompt), points: own,
          marks: part.marks || own.reduce((s, p) => s + p.marks, 0),
        })
      })
      const rest = points.filter((_, j) => !taken.has(j))
      if (rest.length) rows.push({ no: String(question.number), blocks: [], points: rest, marks: rest.reduce((s, p) => s + p.marks, 0) })
      return
    }
    rows.push({ no: String(question.number), blocks: readBlocks(q.answer), points, marks: question.marks })
  })
  return rows
}

/* ── The check ─────────────────────────────────────────────────────────── */

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const toCount = (word) => (/^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(String(word).toLowerCase()))

const blockText = (blocks) => (blocks || []).map((b) => {
  if (b.t === 'p') return runsText(b.runs)
  if (b.t === 'list') return b.items.map(runsText).join('\n')
  if (b.t === 'table') return [b.headers, ...b.rows].map((r) => r.join(' ')).join('\n')
  return b.label || ''
}).join('\n')

export const questionText = (q) => [blockText(q.blocks), blockText(q.table ? [{ t: 'table', ...q.table }] : []),
  ...q.parts.map((p) => `${blockText(p.blocks)}\n${blockText(p.table ? [{ t: 'table', ...p.table }] : [])}`)].join('\n')

const PRINTED_ANSWER = /\b(?:model |correct |expected )?answers?\s*[:=]\s*(?!_|\.{3}|…|\s*$)\S/im
const ASKS_FOR_FIGURE = /\b(?:diagram|figure|graph|bar chart|pie chart|chart|picture|drawing|map|shape)s?\b[^.?!\n]{0,24}\b(?:below|above|shown|beside|shows|provided|given)\b|\b(?:study|look at|use|label) the (?:diagram|figure|graph|chart|picture|drawing|map|t-chart)\b/i
const ASKS_TO_FILL = /\b(?:complete|fill in|copy and complete)\b[^.?!\n]{0,40}\btable\b/i
// Figures that mean nothing until they are given their own values.
const NEEDS_VALUES = { barchart: ['values'], linegraph: ['values', 'points'], piechart: ['values'], pictogram: ['values'], timeline: ['events'], flowchart: ['a'], foodchain: ['a'], mindmap: ['centre'], venn: ['a'] }

// Drawings that can print numbered empty boxes in place of their names.
const NUMBERED_FIGURES = { digestivesystem: 6, humanheart: 6, floweringplant: 5, leafstructure: 5, watercycle: 5, simplecircuit: 5 }
export const isNumberedFigure = (figure) => Boolean(figure && Object.hasOwn(NUMBERED_FIGURES, figure.libraryKey))
// Drawings whose names are part of the picture.
const NAMED_FIGURES = ['plantcell', 'animalcell', 'circuit']
const LETTERED = /\b(?:label+ed|marked|letter(?:ed|s)|parts?)\s+(?:with\s+(?:the\s+)?letters?\s+)?\(?[A-H]\)?(?=\s*(?:,|to\b|and\b|–|-|[.?!)]|$))/
const ASKS_FOR_NAMES = /\b(?:identify|name|label|write (?:down )?the names?(?: of)?)\b[^.?!\n]{0,50}\b(?:parts?|organs?|label+ed|marked|number(?:s|ed)|letter(?:s|ed)|components?)\b/i

/** Does this question ask learners to name what its picture shows? */
export const asksForNames = (words, figure) => {
  const pictureWords = /\b(?:diagram|figure|picture|drawing|label+ed|marked|number(?:s|ed)|letter(?:s|ed)|shown|below|above)\b/i
  return Boolean(figure) && ASKS_FOR_NAMES.test(words) && pictureWords.test(words)
}

/** A figure as the learner may see it: never with the answer to its question. */
export function figureForLearners(figure, words = '') {
  if (!figure) return figure
  if (figure.libraryKey === 'fractionbar') return { ...figure, params: { ...figure.params, value: 'off' } }
  if (isNumberedFigure(figure) && (asksForNames(words, figure) || /\bbox(?:es)?\b/i.test(words))) {
    return { ...figure, params: { ...figure.params, labels: 'off' } }
  }
  return figure
}

/** "Write each name in its box" is answered on the drawing itself. */
export const namesInBoxes = (q) => {
  const words = questionText(q)
  return isNumberedFigure(q.figure) && /\b(?:in|inside|into)\b[^.?!\n]{0,20}\bbox(?:es)?\b/i.test(words)
}

/**
 * The rows a "name the parts numbered 1 to 6" question is answered in. The
 * boxes on the drawing hold the numbers and are tight for a long name.
 */
export function namingTable(q) {
  const words = questionText(q)
  if (namesInBoxes(q) || !isNumberedFigure(q.figure) || q.parts.length || q.table || !asksForNames(words, q.figure)) return null
  const said = words.match(/\b(?:number(?:s|ed)|label+ed|marked|parts?)\s+((?:\d(?:\s*(?:,|to|and|–|-)\s*)?)+)/i)?.[1] || ''
  const digits = (said.match(/\d/g) || []).map(Number)
  const last = NUMBERED_FIGURES[q.figure.libraryKey]
  const range = /\d\s*(?:to|–|-)\s*\d/.test(said)
  const from = range ? digits[0] : 1
  const to = range ? digits[digits.length - 1] : last
  const rows = (digits.length && !range ? digits : Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i))
    .filter((n) => n >= 1 && n <= last)
  return rows.length > 1 ? { headers: ['Number', 'Name of the part'], rows: rows.map((n) => [String(n), '']) } : null
}

/** "540° ÷ 5 = 108°" → "108°": a result long enough to know when it is seen again. */
function finalValue(answer) {
  const tail = str(answer).split('=').pop().trim().replace(/\.$/, '')
  if (!str(answer).includes('=')) return ''
  return /^(?:K\s?)?\d[\d,.]*\s?(?:°|%|[a-zA-Z²³]{1,6})$/.test(tail) || /^\d+\s?\/\s?\d+$/.test(tail) ? tail : ''
}

/**
 * What is wrong with a task, in words a teacher can act on.
 *
 * `stop: true` faults make the learner's sheet unusable: a question is missing,
 * the marks do not add up, an answer is printed. The rest are worth a look.
 *
 * @param {object} task
 * @param {object} [opts]
 * @param {number} [opts.marks]  the marks that were asked for
 * @returns {Array<{stop: boolean, code: string, message: string}>}
 */
export function checkSbaTask(task, { marks: asked } = {}) {
  const found = []
  const stop = (code, message) => found.push({ stop: true, code, message })
  const look = (code, message) => found.push({ stop: false, code, message })
  const questions = readQuestions(task)
  const raw = Array.isArray(task?.questions) ? task.questions : []
  const criteria = Array.isArray(task?.markingScheme?.criteria) ? task.markingScheme.criteria : []
  const readAloud = isReadAloud(task)
  const stimulus = blockText(readBlocks(task?.stimulus))
  const learnerWords = [blockText(readBlocks(task?.instructions)), readAloud ? '' : stimulus].join('\n')

  if (!questions.length && !criteria.length) stop('empty', 'The sheet has no questions.')

  // Marks
  const wanted = num(asked) || num(task?.header?.askedMarks)
  const total = questions.reduce((s, q) => s + q.marks, 0)
  const rubric = criteria.reduce((s, c) => s + num(c?.maxMarks), 0)
  // A rubric may carry the marks of a task that also has questions.
  const byRubric = rubric > 0 && total !== wanted
  if (questions.length && wanted && total !== wanted && (!criteria.length || rubric !== wanted)) {
    stop('marks-total', `The questions add up to ${total} marks, not ${wanted}.`)
  }
  if (!questions.length && rubric && wanted && rubric !== wanted && num(task?.header?.rubricTotal) !== rubric) {
    stop('marks-total', `The marking guide adds up to ${rubric} marks, not ${wanted}.`)
  }
  questions.forEach((q) => {
    if (!q.marks && !byRubric) stop('marks-missing', `Question ${q.number} has no marks.`)
    const partMarks = q.parts.reduce((s, p) => s + p.marks, 0)
    if (q.parts.length && q.parts.every((p) => p.marks) && q.marks && partMarks !== q.marks) {
      stop('marks-parts', `The parts of question ${q.number} add up to ${partMarks} marks, not ${q.marks}.`)
    }
  })
  raw.forEach((q, i) => {
    const n = num(q?.number) || i + 1
    const shared = (q?.markAllocation || []).reduce((s, m) => s + num(m?.marks), 0)
    if (shared && num(q?.marks) && shared !== num(q.marks)) {
      look('marks-shared', `The marking of question ${n} shares out ${shared} marks, but the question has ${num(q.marks)}.`)
    }
    const earned = [q, ...(Array.isArray(q?.parts) ? q.parts : [])].flatMap((x) => x?.markAllocation || [])
    if (earned.some((m) => num(m?.marks) && /\bbonus\b/i.test(str(m?.description)))) {
      look('marks-bonus', `Question ${n} gives bonus marks that learners are not told about.`)
    }
    if (!str(q?.answer) && !(q?.parts || []).some((p) => str(p?.answer)) && !(q?.markAllocation || []).length) {
      look('answer-missing', `Question ${n} has no answer in the marking scheme.`)
    }
    const parts = Array.isArray(q?.parts) ? q.parts : []
    parts.forEach((p, k) => {
      if (parts.some((x) => str(x?.answer)) && !str(p?.answer)) {
        look('answer-missing', `Question ${n}(${PART_LETTERS[k]}) has no answer in the marking scheme.`)
      }
      const own = (p?.markAllocation || []).reduce((s, m) => s + num(m?.marks), 0)
      if (own && num(p?.marks) && own !== num(p.marks)) {
        look('marks-shared', `The marking of question ${n}(${PART_LETTERS[k]}) shares out ${own} marks, but the part has ${num(p.marks)}.`)
      }
    })
  })

  // Questions the sheet promises but does not have
  const promised = learnerWords.match(/\b(?:all|the)\s+(?:the\s+)?(\d{1,2}|[a-z]+)\s+(?:questions|tasks)\b/i)
  const count = promised ? toCount(promised[1]) : -1
  if (questions.length && count > 0 && count !== questions.length) {
    stop('questions-missing', `The instructions say ${promised[1].toLowerCase()} questions, but the sheet has ${questions.length}.`)
  }
  questions.forEach((q) => {
    if (!q.blocks.length && !q.parts.length && !q.table) stop('question-empty', `Question ${q.number} has no words.`)
    const letters = questionText(q).match(/\bparts?\s+\(?a\)?\s*(?:to|-|–)\s*\(?([b-j])\)?/i)
    const need = letters ? PART_LETTERS.indexOf(letters[1].toLowerCase()) + 1 : 0
    if (need && q.parts.length < need && !q.table) stop('parts-missing', `Question ${q.number} speaks of parts (a) to (${letters[1]}), but they are not on the sheet.`)
  })

  // Pictures and tables
  const sharedFigure = figureOf(task?.stimulusDiagram)
  const sharedTable = readBlocks(task?.stimulus).some((b) => b.t === 'table')
  questions.forEach((q, i) => {
    const words = questionText(q)
    const earlier = questions.slice(0, i).some((x) => x.figure)
    if (ASKS_FOR_FIGURE.test(words) && !q.figure && !sharedFigure && !earlier && !q.table && !sharedTable
      && !q.parts.some((p) => p.table) && !q.blocks.some((b) => b.t === 'table') && !DRAWS.test(words)) {
      stop('figure-missing', `Question ${q.number} speaks of a picture, but there is no picture on the sheet.`)
    }
    const tables = [q.table, ...q.parts.map((p) => p.table), ...q.blocks.filter((b) => b.t === 'table'),
      ...q.parts.flatMap((p) => p.blocks.filter((b) => b.t === 'table'))].filter(Boolean)
    if (ASKS_TO_FILL.test(words)) {
      if (!tables.length && !sharedTable) stop('table-missing', `Question ${q.number} asks learners to fill in a table, but there is no table.`)
      else if (tables.length && !tables.some(tableHasRoom)) stop('table-filled', `The table in question ${q.number} is already filled in, so it gives the answers.`)
    }
  })
  ;[sharedFigure, ...questions.map((q) => q.figure)].filter(Boolean).forEach((figure) => {
    const needs = NEEDS_VALUES[figure.libraryKey]
    if (needs && !needs.some((key) => str(String(figure.params[key] ?? '')))) {
      stop('figure-empty', 'A chart on the sheet has no values in it.')
    }
    if (figure.libraryKey === 'tchart') stop('figure-empty', 'The chart on the sheet is empty.')
  })

  // A picture that prints the names its question asks for
  questions.forEach((q, i) => {
    const words = questionText(q)
    const figure = q.figure || (ASKS_FOR_FIGURE.test(words) && (questions.slice(0, i).reverse().find((x) => x.figure)?.figure || sharedFigure))
    if (!figure || !asksForNames(words, figure)) return
    const labels = Object.entries(figure.params || {}).filter(([k]) => k !== 'cap').map(([, v]) => str(String(v ?? '')))
    const tells = labels.filter((v) => /^\(?[A-H1-9]\)?\s*(?:[—–:.)=-]\s*)+[a-z]{3,}/i.test(v)).length > 1
    if (tells || NAMED_FIGURES.includes(figure.libraryKey)) {
      stop('figure-answers', `The picture in question ${q.number} already prints the names learners must give.`)
    } else if (isNumberedFigure(figure) && LETTERED.test(words)) {
      stop('figure-letters', `Question ${q.number} asks about letters, but its picture has numbers.`)
    }
  })

  // Answers a learner could read
  if (PRINTED_ANSWER.test(learnerWords)) stop('answer-printed', 'The learner’s sheet prints an answer above the questions.')
  questions.forEach((q) => {
    if (PRINTED_ANSWER.test(questionText(q))) stop('answer-printed', `Question ${q.number} prints its own answer.`)
  })
  raw.forEach((q, i) => {
    const n = num(q?.number) || i + 1
    const values = [q?.answer, ...(q?.parts || []).map((p) => p?.answer)].flatMap((a) => String(a || '').split('\n')).map(finalValue).filter(Boolean)
    for (const value of new Set(values)) {
      const own = questions.find((x) => x.number === n)
      const elsewhere = questions.find((x) => x.number !== n && questionText(x).includes(value))
      if (elsewhere && own && !questionText(own).includes(value)) {
        look('answer-elsewhere', `The answer to question ${n}, ${value}, can be read in question ${elsewhere.number}.`)
      }
    }
  })

  const seen = new Set()
  return found.filter((f) => !seen.has(f.message) && seen.add(f.message))
}

/** Faults as one short instruction for the model that wrote the task. */
export function repairNote(problems) {
  return problems.map((p) => `- ${p.message}`).join('\n')
}

/** Term 1 and 2 papers made in November or December are for next year. */
export function sbaPaperYear(term, now = new Date()) {
  const year = now.getFullYear()
  return /[12]/.test(String(term || '')) && now.getMonth() >= 10 ? year + 1 : year
}
