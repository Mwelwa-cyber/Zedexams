/**
 * One generated SBA (School Based Assessment) task as the standard A4 sheet:
 * the learner's sheet and the teacher's marking scheme, as plain data.
 *
 * Every SBA task, primary and secondary, prints in this one look (the owner's
 * pick, 2026-12-30): the grey band the Assessment Studio prints, name, date,
 * class and marks, boxed instructions, numbered questions with their marks at
 * the right-hand edge, and END OF PAPER. `sbaSheetHtml.js` draws it for the
 * screen and the PDF and `sbaTaskToDocx.js` for Word, both from this data, so
 * the three cannot differ in what they say.
 *
 * Nothing of the marking scheme is ever part of `buildSbaSheet`'s answer.
 *
 * Pure, so it is tested with plain `node`.
 */

import { SBA_GRADES, SBA_SUBJECTS } from '../../config/sba.js'
import { SBA_CBC_SUBJECTS } from '../../config/sbaCbc.js'
import {
  checkSbaTask, isComposition, isReadAloud, readBlocks, readQuestions, readScheme, sbaPaperYear,
  figureForLearners, namesInBoxes, namingTable, questionText,
} from '../../../functions/shared/sba/sbaSheetCore.js'

const GRADE_WORDS = {
  1: 'ONE', 2: 'TWO', 3: 'THREE', 4: 'FOUR', 5: 'FIVE', 6: 'SIX',
  7: 'SEVEN', 8: 'EIGHT', 9: 'NINE', 10: 'TEN', 11: 'ELEVEN', 12: 'TWELVE',
}

const text = (v) => String(v ?? '').trim()

// 'G5' / 'Grade 5' / '5' → 5
function gradeNumber(grade) {
  const m = String(grade || '').match(/\d+/)
  return m ? Number(m[0]) : null
}

// Secondary levels: 'F2' / 'Form 2'. Checked before the digit match, because
// 'F2' has a digit and would otherwise print as GRADE TWO.
const isForm = (grade) => /^\s*(f|form)\s*\d/i.test(String(grade || ''))

function levelWords(grade) {
  const n = gradeNumber(grade)
  const word = n != null ? (GRADE_WORDS[n] || String(n)) : text(grade).toUpperCase()
  return word ? `${isForm(grade) ? 'FORM' : 'GRADE'} ${word}` : ''
}

function levelCode(grade) {
  const n = gradeNumber(grade)
  if (n == null) return text(grade)
  if (isForm(grade)) return `F${n}`
  const hit = SBA_GRADES.find((g) => g.value === `G${n}`)
  return hit ? hit.value : `G${n}`
}

// The stored subject can be the taxonomy value ('english'), the label
// ('English Language'), or a free-text string the model returned.
function subjectLabel(subject) {
  const raw = text(subject)
  const lower = raw.toLowerCase()
  const hit = [...SBA_SUBJECTS, ...SBA_CBC_SUBJECTS].find(
    (s) => s.value === lower || s.label.toLowerCase() === lower,
  )
  return hit ? hit.label : raw
}

// 'Term 3' / '3' / 3 → 'Term 3'. Anything else the task says is kept.
function termLabel(term) {
  const raw = text(term)
  return /^[1-3]$/.test(raw) ? `Term ${raw}` : raw
}

// 'reading_comprehension' → 'Reading comprehension'
function plainLabel(value) {
  const raw = text(value).replace(/_/g, ' ')
  return raw ? raw[0].toUpperCase() + raw.slice(1) : ''
}

/**
 * The task's own name, without what the band already says. "Grade 5 English —
 * Reading Comprehension (SBA Task)" → "Reading Comprehension".
 */
function taskName(header, subject) {
  const said = [subject, text(header.subject)].filter(Boolean).map((s) => s.toLowerCase())
  const isSaid = (part) => {
    const rest = said.reduce((left, s) => left.replace(s, ''), part.toLowerCase())
      .replace(/\b(grade|form)\s*\w+/g, '').replace(/\bterm\s*\d/g, '')
      .replace(/\b(school based assessment|sba|task)\b/g, '').replace(/\b(language|english|the)\b/g, '')
    return !/[a-z]{3}/.test(rest)
  }
  const title = text(header.title)
    .replace(/\s*\([^()]*\bSBA\b[^()]*\)/gi, '')
    .replace(/\s*\(?\s*\bSBA(?:\s+task)?\b\s*\)?/gi, ' ').replace(/\s{2,}/g, ' ').trim()
  const parts = title.split(/\s+[—–|-]\s+|\s*:\s+/).map((p) => p.trim()).filter(Boolean)
  const own = parts.filter((p) => !isSaid(p))
  return (own.length ? own.join(': ') : plainLabel(header.taskType)) || title
}

/** Instructions as the short numbered list a paper prints. */
function instructionLines(value) {
  return text(value)
    .split(/\n+/)
    .flatMap((line) => line.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s+/, '').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/))
    .map((line) => line.trim())
    .filter(Boolean)
}

function band(task, { schoolName, year }) {
  const header = task.header || {}
  const subject = subjectLabel(header.subject)
  const term = termLabel(header.term)
  return {
    school: text(schoolName) || text(header.schoolName),
    line: [levelWords(header.grade), 'SCHOOL BASED ASSESSMENT', [term.toUpperCase(), year].filter(Boolean).join(' ')]
      .filter(Boolean),
    subject,
    task: taskName(header, subject),
  }
}

const codeOf = (header, year) => [
  levelCode(header.grade), subjectLabel(header.subject), termLabel(header.term), String(year),
].filter(Boolean).join('/')

/**
 * The learner's sheet.
 *
 * @param {object} task   the saved SBA task
 * @param {object} [opts]
 * @param {number} [opts.year]
 * @param {string} [opts.schoolName]  blank prints the "YOUR SCHOOL NAME" placeholder
 */
export function buildSbaSheet(task = {}, opts = {}) {
  const header = task.header || {}
  const year = opts.year || Number(header.year) || sbaPaperYear(header.term)
  // A picture also serves the questions after it that carry none of their own.
  const questions = readQuestions(task).map((q, i, all) => {
    const next = all.findIndex((x, k) => k > i && x.figure)
    const served = all.slice(i, next < 0 ? all.length : next)
    const naming = namingTable(q)
    return {
      ...q,
      figure: figureForLearners(q.figure, served.map(questionText).join('\n')),
      ...(naming ? { table: naming } : {}),
      ...(naming || namesInBoxes(q) ? { space: { kind: 'none' } } : {}),
    }
  })
  const readAloud = isReadAloud(task)
  const lines = instructionLines(task.instructions)
  // A spoken, practical or project task has no questions: its instructions ARE
  // the task, so they print as they are written.
  const brief = questions.length === 0
  const instructions = brief ? [] : (lines.length ? lines : ['Answer all the questions in the spaces provided.'])
  if (!brief && questions.some((q) => q.marks) && !instructions.some((l) => /\bbrackets?\b|\[\s*\]/i.test(l))) {
    instructions.push('The marks for each question are shown in brackets [ ].')
  }
  const figure = task.stimulusDiagram?.libraryKey
    ? { libraryKey: task.stimulusDiagram.libraryKey, params: task.stimulusDiagram.params || {} } : null
  const stimulus = readAloud ? [] : readBlocks(task.stimulus)
  const top = band(task, { ...opts, year })
  const kind = plainLabel(header.taskType)
  return {
    band: top,
    // The kind of task, unless the band has just said it.
    kind: top.task.toLowerCase().startsWith(kind.toLowerCase()) ? '' : kind,
    time: text(header.duration),
    total: Number(header.totalMarks) || null,
    instructions,
    // The box a listening sheet promises: "You may make notes in the space below."
    notesBox: readAloud && instructions.some((l) => /\bnotes?\b/i.test(l)),
    brief: brief ? readBlocks(task.instructions || 'Follow your teacher’s instructions.') : [],
    stimulus: stimulus.length || figure ? { blocks: stimulus, figure: figureForLearners(figure, questions.map(questionText).join('\n')) } : null,
    questions,
    // A composition has nothing but its brief, so the sheet carries the lines.
    writingLines: brief && isComposition(task) ? 19 : 0,
    code: codeOf(header, year),
  }
}

/**
 * The sheet's faults as plain sentences: `stops` keep the PDF from being made,
 * `looks` are for the teacher to check before marking.
 */
export function sbaSheetFaults(task) {
  if (!task) return { stops: [], looks: [] }
  const found = checkSbaTask(task)
  return {
    stops: found.filter((f) => f.stop).map((f) => f.message),
    looks: found.filter((f) => !f.stop).map((f) => f.message),
  }
}

/** The teacher's marking scheme for the same task. */
export function buildSbaScheme(task = {}, opts = {}) {
  const header = task.header || {}
  const ms = task.markingScheme || {}
  const year = opts.year || Number(header.year) || sbaPaperYear(header.term)
  const rows = readScheme(task)
  const criteria = (Array.isArray(ms.criteria) ? ms.criteria : []).filter((c) => text(c?.name))
  const readAloud = isReadAloud(task) ? readBlocks(text(task.stimulus).replace(/^\s*[-*_]{3,}\s*$/gm, '')) : []
  const runs = text(task.administration).split(/\n+/).flatMap((line) => instructionLines(line))
  const notes = text(ms.notes).split(/\n+/).flatMap((line) => instructionLines(line))
  const rubricTotal = criteria.reduce((s, c) => s + (Number(c.maxMarks) || 0), 0)
  return {
    band: band(task, { ...opts, year }),
    assesses: [
      ['Component', text(header.component)],
      ['Skill', text(header.skill)],
      ['Level', (header.bloomLevels || []).join(', ')],
      ['Syllabus outcomes', (header.outcomeRefs || []).join(', ')],
      ['Element of construct', text(header.eoc)],
      ['Key competences', (header.keyCompetences || []).join(', ')],
    ].filter(([, v]) => v),
    run: runs,
    readAloud,
    rows,
    criteria: criteria.map((c) => ({ name: text(c.name), marks: Number(c.maxMarks) || 0, text: text(c.descriptor) })),
    rubricTotal,
    total: rows.length ? rows.reduce((s, r) => s + (Number(r.marks) || 0), 0) : rubricTotal,
    notes,
    code: codeOf(header, year),
  }
}
