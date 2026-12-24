/**
 * Marks typed but not saved yet, kept on the device.
 *
 * A mark sheet can be an hour of typing, and a phone closes a page in the
 * background without asking. So every cell that differs from the saved record
 * is written to localStorage as it is typed and offered back the next time the
 * record is opened. Only the DIFFERENCES are kept, as the text the teacher
 * typed: a draft can never bring back a mark that has been saved since, and a
 * mark that was too high comes back exactly as it was typed.
 *
 * One draft per teacher, class and record. No React and no Firebase here;
 * the switch in Settings is the caller's to read (useAutosavePreference).
 * Node test: scripts/test-class-record.mjs.
 */

import { hasMark, readMark } from '../../../shared/utils/markSchedule.js'

const DRAFT_TTL = 30 * 24 * 60 * 60 * 1000

export function markDraftKey(uid, classId, recordId) {
  return uid && classId && recordId ? `zedexams:mark-draft:${uid}:${classId}:${recordId}` : null
}

/** Call fn(rosterId, colKey, value) for every cell of a { rosterId: { colKey: value } } map. */
function eachCell(cells, fn) {
  for (const [rosterId, row] of Object.entries(cells || {})) {
    for (const [colKey, value] of Object.entries(row || {})) fn(rosterId, colKey, value)
  }
}

function put(cells, rosterId, colKey, value) {
  if (!cells[rosterId]) cells[rosterId] = {}
  cells[rosterId][colKey] = value
}

export function countCells(cells) {
  let n = 0
  eachCell(cells, () => { n += 1 })
  return n
}

export function mergeCells(under, over) {
  const out = {}
  eachCell(under, (r, c, v) => put(out, r, c, v))
  eachCell(over, (r, c, v) => put(out, r, c, v))
  return out
}

/**
 * Put what was typed over the saved marks.
 *
 *   typed : { rosterId: { colKey: 'text in the box' } }
 *   saved : { rosterId: { colKey: number } }
 *
 * Returns
 *   live    marks as they read on screen: a wrong one counts as no mark
 *   toSave  the same, but a wrong one keeps the mark already saved, so saving
 *           never removes a good mark because of a slip in its box
 *   wrong   [{ rosterId, colKey, text, error }] in the order given by columns
 *   unsaved the typed cells the saved marks do not hold yet
 */
export function applyTyped(typed, saved, columns) {
  const maxOf = new Map((columns || []).map((c) => [c.key, c.max]))
  const live = mergeCells(saved, {})
  const toSave = mergeCells(saved, {})
  const wrong = []
  const unsaved = {}
  eachCell(typed, (rosterId, colKey, text) => {
    if (!maxOf.has(colKey)) return
    const stored = saved?.[rosterId]?.[colKey]
    const before = hasMark(stored) ? Number(stored) : undefined
    const { value, error } = readMark(text, maxOf.get(colKey))
    if (error) {
      wrong.push({ rosterId, colKey, text, error })
      put(unsaved, rosterId, colKey, text)
      if (live[rosterId]) delete live[rosterId][colKey]
      return
    }
    if (value === undefined) {
      if (live[rosterId]) delete live[rosterId][colKey]
      if (toSave[rosterId]) delete toSave[rosterId][colKey]
    } else {
      put(live, rosterId, colKey, value)
      put(toSave, rosterId, colKey, value)
    }
    if (before !== value) put(unsaved, rosterId, colKey, text)
  })
  const at = new Map((columns || []).map((c, i) => [c.key, i]))
  wrong.sort((a, b) => (a.rosterId === b.rosterId ? at.get(a.colKey) - at.get(b.colKey) : 0))
  return { live, toSave, wrong, unsaved }
}

/** An offered draft without one cell: its box has been typed in again since. Null when nothing is left. */
export function withoutCell(offer, rosterId, colKey) {
  if (offer?.cells?.[rosterId]?.[colKey] === undefined) return offer
  const cells = mergeCells(offer.cells, {})
  delete cells[rosterId][colKey]
  const count = countCells(cells)
  return count ? { ...offer, cells, count } : null
}

/** Write the unsaved cells, or remove the draft when there are none left. */
export function writeMarkDraft(key, cells, now = Date.now()) {
  if (!key) return
  try {
    if (countCells(cells) === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify({ cells, savedAt: now }))
  } catch { /* storage full or blocked: the marks are still on the screen */ }
}

/**
 * The draft for a record, holding only what its saved marks do not:
 * { cells, count, savedAt }, or null. Learners and columns no longer on the
 * record are left out.
 */
export function readMarkDraft(key, record, now = Date.now()) {
  if (!key) return null
  let draft
  try { draft = JSON.parse(localStorage.getItem(key)) } catch { return null }
  if (!draft?.cells || typeof draft.savedAt !== 'number' || now - draft.savedAt > DRAFT_TTL) return null
  const known = new Set((record?.rosterSnapshot || []).map((s) => s.rosterId))
  const typed = {}
  eachCell(draft.cells, (r, c, v) => { if (known.has(r)) put(typed, r, c, String(v ?? '')) })
  const { unsaved } = applyTyped(typed, record?.marks || {}, record?.columns)
  const count = countCells(unsaved)
  return count ? { cells: unsaved, count, savedAt: draft.savedAt } : null
}

/**
 * The server has `marks` now, so drop those cells from the draft. Runs even
 * after the screen is closed: a save made offline is confirmed much later.
 */
export function settleMarkDraft(key, record, marks) {
  if (!key) return
  const left = readMarkDraft(key, { ...record, marks })
  writeMarkDraft(key, left?.cells || {}, left?.savedAt)
}
