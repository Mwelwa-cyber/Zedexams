/**
 * SBA sheets (Mark Tracker / Year Planner) — which ones a teacher has.
 *
 * A sheet belongs to one curriculum + subject + grade, and there is one per
 * class and year. It lives as a draft (sbaComboDraftId), as a library document,
 * or both. Pure: the page reads the two lists, this file makes one of them.
 */

import { getSbaCurriculum, parseSbaDraftId } from '../../../config/sbaCurriculum.js'
import { isLiveDraft } from '../../../hooks/draft/draftCore.js'

const text = (v) => String(v ?? '').trim()

export const sheetKey = ({ curriculum, subject, grade, sheetId = '' }) =>
  `${curriculum}:${subject}:${grade}:${sheetId}`

export const sameCombo = (a, b) =>
  a.curriculum === b.curriculum && a.subject === b.subject && a.grade === b.grade

/** The sheet id used when a library document is opened that has no draft. */
export const sheetIdForDocument = (docId) => `doc-${docId}`

/** Is this a sheet the SBA pages can open? */
export function isRealCombo({ curriculum, subject, grade }) {
  const config = getSbaCurriculum(curriculum)
  return Boolean(config.getSubject(subject)) && config.grades.some((g) => g.value === grade)
}

/** What a class sheet is called in the picker: "4 Blue · 2026". */
export function sheetName({ className, year } = {}) {
  return [text(className) || 'No class name', text(year)].filter(Boolean).join(' · ')
}

/** Where a saved library sheet or plan belongs, or null when it can't say. */
export function documentPlace(output) {
  const h = output?.header || {}
  const place = {
    // Saved before the new curriculum existed = the old one.
    curriculum: h.curriculum === 'cbc' ? 'cbc' : 'obc',
    subject: text(h.subject),
    grade: text(h.grade),
  }
  return isRealCombo(place) ? place : null
}

const millis = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : Number(v) || (v?.seconds || 0) * 1000)

const answers = (map) => Object.entries(map || {}).filter(([, v]) => text(v) !== '')
const holds = (map, part) => answers(part).every(([k, v]) => text(map?.[k]) === text(v))

/**
 * Does the draft hold everything in this saved document, for the same class and
 * year? Then it is the same sheet: the draft was stored just before the
 * document's id reached it. When not, both are listed, so nothing is hidden.
 */
export function draftHoldsDocument(payload, output) {
  const [a, b] = [payload?.header || {}, output?.header || {}]
  if (!text(a.className) || text(a.className) !== text(b.className) || text(a.year) !== text(b.year)) return false
  if (output.statuses) return holds(payload.statuses, output.statuses)
  const rows = Array.isArray(payload.pupils) ? payload.pupils : []
  return Array.isArray(output.pupils) && output.pupils.length > 0
    && output.pupils.every((p) => rows.some((r) => text(r?.name) === text(p?.name) && holds(r.marks, p.marks)))
}

/**
 * One row per sheet, newest first.
 *
 * @param drafts     rows from idbListDrafts + listDraftsRemote
 * @param documents  library documents of this studio's type
 */
export function buildSheetList({ studioId, descriptor, drafts = [], documents = [] }) {
  const byKey = new Map()
  for (const row of drafts) {
    if (row?.studioId !== studioId || String(row.draftId).endsWith('~new')) continue
    const place = parseSbaDraftId(studioId, row.draftId)
    if (!place || !isRealCombo(place) || !isLiveDraft(row.payload, descriptor)) continue
    const key = sheetKey(place)
    const savedAt = Number(row.payload.savedAt) || 0
    if (byKey.has(key) && byKey.get(key).savedAt >= savedAt) continue
    byKey.set(key, {
      ...place,
      key,
      className: text(row.payload.header?.className),
      year: text(row.payload.header?.year),
      generationId: row.payload.generationId || null,
      payload: row.payload,
      savedAt,
    })
  }
  const drafted = new Map([...byKey.values()].filter((s) => s.generationId).map((s) => [s.generationId, s]))
  for (const gen of documents) {
    const place = documentPlace(gen?.output)
    if (!place) continue
    const draft = drafted.get(gen.id)
      || [...byKey.values()].find((s) => s.payload && !s.generationId && sameCombo(s, place) && draftHoldsDocument(s.payload, gen.output))
    if (draft) { draft.document = gen; draft.generationId = gen.id; continue }
    const sheet = { ...place, sheetId: sheetIdForDocument(gen.id) }
    const key = sheetKey(sheet)
    byKey.set(key, {
      ...sheet,
      key,
      className: text(gen.output.header?.className),
      year: text(gen.output.header?.year),
      savedAt: millis(gen.createdAt),
      ...byKey.get(key),
      generationId: gen.id,
      document: gen,
    })
  }
  for (const sheet of byKey.values()) delete sheet.payload
  return [...byKey.values()].sort((a, b) => b.savedAt - a.savedAt)
}
