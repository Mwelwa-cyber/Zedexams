/**
 * teacherScriptCore — what the teacher reads aloud, and what they watch for.
 *
 * A Baby Class, Nursery or Reception child cannot read the paper, so the
 * teacher reads every item aloud, and many items have no written answer at all:
 * "Sound out the alphabet", "Count from 1 to 50", "Show me how you hold a
 * pencil". The Zambian ECE curriculum asks for exactly this — watching what a
 * child can do, not a written examination. The early-years band always
 * promised a teacher's script "alongside the worksheet", and nothing produced
 * one. This builds it from the paper itself:
 *
 *   - every item, in order, with the words to SAY (the item's own
 *     `teacherScript` when the teacher wrote one, otherwise its printed text)
 *     and whether the child answers on paper or the teacher watches and ticks;
 *   - a class checklist for the oral items — one row per child, one column per
 *     item — because an oral item is marked forty times, not once.
 *
 * Pure. The Word document is assembled in teacherScriptDocx.js.
 */

import { richTextToPlainText } from './quizRichText.js'

/** Columns that still fit across an A4 page beside a name column. */
export const MAX_CHECKLIST_ITEMS = 12

export const DEFAULT_CHECKLIST_ROWS = 30

function plain(value) {
  if (value == null || value === '') return ''
  return richTextToPlainText(value).replace(/\s+/g, ' ').trim()
}

/**
 * @param {Array} questions the serialized questions, in paper order
 * @returns {{
 *   items: Array<{number, say, oral, marks, written}>,
 *   oralItems: Array<{number, say}>,
 *   checklistItems: Array<{number, say}>,
 *   checklistTruncated: boolean,
 * }}
 */
export function buildTeacherScript(questions = []) {
  const list = Array.isArray(questions) ? questions : []
  const items = list.map((q, index) => {
    const own = String(q?.teacherScript ?? '').trim()
    const printed = plain(q?.text)
    return {
      number: index + 1,
      say: own || printed || '(no wording yet)',
      oral: Boolean(q?.oral),
      marks: Number(q?.marks) || 0,
      written: !q?.oral,
    }
  })
  const oralItems = items.filter((i) => i.oral).map(({ number, say }) => ({ number, say }))
  return {
    items,
    oralItems,
    checklistItems: oralItems.slice(0, MAX_CHECKLIST_ITEMS),
    checklistTruncated: oralItems.length > MAX_CHECKLIST_ITEMS,
  }
}

/** Should the studio offer the script for this paper? */
export function offersTeacherScript({ questions = [], earlyYears = false } = {}) {
  if (earlyYears) return true
  return (Array.isArray(questions) ? questions : []).some((q) => q?.oral)
}
