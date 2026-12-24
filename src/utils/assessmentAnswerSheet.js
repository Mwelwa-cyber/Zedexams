/**
 * Build a printable answer sheet for an assessment.
 *
 * Pure (no React, no DOM) so it's unit-testable. Reuses buildPaperLayout so
 * the question numbering matches the paper exactly, then reduces each question
 * to an answer-sheet row: MCQ → a bubble row (A, B, C…) sized to the number of
 * real options; everything else → a numbered write-in line.
 *
 * Used by the DOCX answer-sheet exporter.
 */

import { buildPaperLayout, buildPaperTitle } from './assessmentPaperLayout.js'

const MIN_BUBBLES = 2
const MAX_BUBBLES = 8

/**
 * How many answer bubbles an MCQ needs — one per option that actually has
 * content (text OR an image). Falls back sensibly for malformed data and is
 * clamped to 2–8 (A–H).
 */
export function answerSheetOptionCount(block) {
  const opts = Array.isArray(block?.options) ? block.options : []
  const plain = Array.isArray(block?.optionsPlain) ? block.optionsPlain : []
  const media = Array.isArray(block?.optionMedia) ? block.optionMedia : []
  let n = 0
  for (let i = 0; i < opts.length; i += 1) {
    const hasText = String(plain[i] ?? opts[i] ?? '').trim().length > 0
    const hasImg = Boolean(media[i] && media[i].imageUrl)
    if (hasText || hasImg) n += 1
  }
  if (n < MIN_BUBBLES) n = opts.length || 4
  return Math.min(Math.max(n, MIN_BUBBLES), MAX_BUBBLES)
}

// Rows that fit under the heading: on half an A4 sheet, and on a whole one.
const HALF_SHEET_ROWS = 16
const FULL_SHEET_ROWS = 38

/** How many columns of answers fit across the sheet without wrapping a row. */
function maxColumns(items) {
  if (items.some((i) => i.kind !== 'mcq')) return 2
  const widest = Math.max(0, ...items.map((i) => i.optionCount))
  if (widest <= 4) return 4
  return widest === 5 ? 3 : 2
}

/**
 * Where the answers go. Numbers run DOWN each column, as learners read them,
 * and a short sheet prints twice on one A4 page so a class of 50 needs 25.
 *
 * @param {object} opts `textScale` is the paper's text size against normal;
 *   `allowTwo: false` prints one to a page.
 * @returns {{ copies: 1|2, rows: Array<Array<object|null>> }}
 */
export function answerSheetLayout(items = [], { textScale = 1, allowTwo = true } = {}) {
  const most = textScale > 1 ? 2 : maxColumns(items)
  const columnsFor = (rowLimit) => {
    const needed = Math.ceil(items.length / Math.max(1, Math.floor(rowLimit / textScale)))
    return Math.max(2, needed)
  }
  const half = columnsFor(HALF_SHEET_ROWS)
  const copies = allowTwo && items.length > 0 && half <= most ? 2 : 1
  const columns = copies === 2 ? half : Math.min(most, columnsFor(FULL_SHEET_ROWS))
  const depth = Math.ceil(items.length / columns)
  const rows = Array.from({ length: depth }, (_, row) => (
    Array.from({ length: columns }, (__, column) => items[column * depth + row] || null)
  ))
  return { copies, rows }
}

/**
 * @returns {{ schoolName, title, subject, name, date, totalMarks, items, mcqCount }}
 *   items: [{ number, kind: 'mcq', optionCount } | { number, kind: 'written' }]
 */
export function buildAnswerSheet(assessment = {}, questions = []) {
  const blocks = buildPaperLayout(assessment, questions, { mode: 'paper' })
  // A paper whose first page is a COVER has no header or learner-fields block —
  // the cover block carries the same school, title, subject and total, and the
  // list of name lines the paper shows. Read from it, so the answer sheet of a
  // paper with a cover is not left without its school name and its total.
  const cover = blocks.find((b) => b.kind === 'cover')
  const header = blocks.find((b) => b.kind === 'header') || cover || {}
  const learner = blocks.find((b) => b.kind === 'learnerFields') || (cover
    ? {
      name: (cover.fields || []).some((f) => f.key === 'name'),
      date: (cover.fields || []).some((f) => f.key === 'date'),
      totalMarks: cover.totalMarks,
    }
    : {})

  const items = []
  for (const b of blocks) {
    if (b.kind !== 'question') continue
    // True/False is a 2-option MCQ on the paper, so it gets a bubble row on the
    // answer sheet too (A/B for True/False) rather than a write-in line.
    if (b.type === 'mcq' || b.type === 'tf') {
      items.push({ number: b.number, kind: 'mcq', optionCount: answerSheetOptionCount(b) })
    } else {
      items.push({ number: b.number, kind: 'written' })
    }
  }

  return {
    schoolName: header.schoolName || '',
    title: header.title || buildPaperTitle(assessment),
    subject: header.subject || '',
    // learnerFields stores these as booleans (default true unless turned off).
    name: learner.name !== false,
    date: learner.date !== false,
    totalMarks: learner.totalMarks || 0,
    items,
    mcqCount: items.filter((i) => i.kind === 'mcq').length,
  }
}
