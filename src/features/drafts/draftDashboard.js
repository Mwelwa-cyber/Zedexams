/**
 * Pure helpers for the Drafts page.
 *
 * No React, no Firebase, no browser APIs — so this unit-tests under plain node
 * (see draftDashboard.test.js). The page (RecoveryCentre.jsx) supplies the
 * draft lists (from listDraftsRemote + idbListDrafts) and the icon/label chrome.
 *
 * A "draft row" here is { draftId, studioId, savedAt, payload, source } where
 * source is 'local' | 'remote' | 'both' (drives the sync-status pill).
 */

import { getSbaCurriculum, parseSbaDraftId } from '../../config/sbaCurriculum.js'
import { cleanSubjectName } from '../../shared/utils/subjectName.js'
import { gradeLabel, subjectLabel } from '../../utils/downloadFilename.js'

// Human labels for every studioId the Universal Draft Manager persists under.
// TOOL_META (teacherLibraryService.js) covers most of these but pulls in
// Firebase and lacks the SBA ids, so we keep an independent map here.
export const STUDIO_LABELS = {
  worksheet: 'Worksheet',
  notes: 'Teacher Notes',
  homework: 'Homework',
  rubric: 'Rubric',
  scheme_of_work: 'Scheme of Work',
  flashcards: 'Flashcards',
  sba_task: 'SBA Task',
  lesson_plan: 'Lesson Plan',
  record_of_work: 'Record of Work',
  mark_schedule: 'Mark Schedule',
  class_timetable: 'Class Timetable',
  weekly_forecast: 'Weekly Forecast',
  sba_tracker: 'SBA Mark Tracker',
  sba_planner: 'SBA Year Planner',
  settings_timetable: 'My Timetable',
}

export function studioLabel(studioId) {
  return STUDIO_LABELS[studioId] || String(studioId || 'Draft').replace(/_/g, ' ')
}

// Studios whose route path isn't the plain `_`→`-` transform of the studioId.
const ROUTE_OVERRIDES = {
  sba_task: '/teacher/generate/sba',
  // The Lesson Plan Studio moved into the dashboard shell at the canonical
  // /teacher/lesson-plans routes (the legacy generate path is a redirect).
  lesson_plan: '/teacher/lesson-plans/new',
  // Not a studio: the teacher's own timetable is a Settings panel.
  settings_timetable: '/settings/timetable',
}
// The two studios that key a draft per (subject, grade) via a composite draftId.
const SBA_COMBO_STUDIOS = new Set(['sba_tracker', 'sba_planner'])

function baseRoute(studioId) {
  return ROUTE_OVERRIDES[studioId] || `/teacher/generate/${String(studioId || '').replace(/_/g, '-')}`
}

/**
 * The route that resumes a draft. Navigating to a studio auto-offers recovery
 * on mount (draftIds are stable). An SBA sheet's draftId says which subject,
 * grade and class sheet it is, so its link opens that sheet.
 */
export function resumeRoute(studioId, rawDraftId) {
  const base = baseRoute(studioId)
  const place = sbaPlace(studioId, rawDraftId)
  if (!place) return base
  const { subject, grade, curriculum, sheetId } = place
  const qs = new URLSearchParams({ subject, grade, curriculum, ...(sheetId ? { sheet: sheetId } : {}) })
  return `${base}?${qs}`
}

// "~new" marks work kept beside an older draft (see useDraftManager): it opens
// in the same place as that draft.
function sbaPlace(studioId, draftId) {
  if (!SBA_COMBO_STUDIOS.has(studioId) || typeof draftId !== 'string') return null
  return parseSbaDraftId(studioId, draftId.replace(/~new$/, ''))
}

const namedCount = (list, key = 'name') =>
  (Array.isArray(list) ? list : []).filter((x) => x && String(x[key] || '').trim()).length

/**
 * A best-effort one-line summary of a draft's content, from whatever shape the
 * studio persisted. Returns '' when nothing meaningful is present (the caller
 * falls back to the studio label).
 */
export function summarizeDraft(studioId, payload, draftId = '') {
  const p = payload || {}
  const grade = p.curr?.grade || p.lessonDetails?.grade || p.header?.grade || p.form?.grade || p.grade
  const subject =
    p.curr?.subjectLabel || p.curr?.subject ||
    p.lessonDetails?.subject || p.header?.subject || p.form?.subject || p.subjectLabel
  const topic = p.curr?.topic || p.topicData?.topic || p.form?.topic

  const bits = []
  const sheet = sbaPlace(studioId, draftId)
  if (sheet) {
    const pupils = namedCount(p.pupils)
    const planned = Object.keys(p.statuses || {}).length
    return [
      gradeLabel(sheet.grade),
      getSbaCurriculum(sheet.curriculum).getSubject(sheet.subject)?.label || subjectLabel(sheet.subject),
      p.header?.className,
      p.header?.year,
      pupils ? `${pupils} pupil${pupils === 1 ? '' : 's'}` : '',
      planned ? `${planned} task${planned === 1 ? '' : 's'} planned` : '',
    ].map((bit) => String(bit ?? '').trim()).filter(Boolean).join(' · ')
  }
  if (grade) bits.push(gradeLabel(grade))
  if (subject) bits.push(subjectLabel(cleanSubjectName(String(subject))))
  if (topic) bits.push(String(topic))
  if (bits.length) return bits.join(' · ')

  // Content-count fallbacks for the hand-built / SBA studios with no header meta.
  if (Array.isArray(p.weeks) && p.weeks.length) return `${p.weeks.length} week${p.weeks.length === 1 ? '' : 's'}`
  const pupils = namedCount(p.pupils)
  if (pupils) return `${pupils} pupil${pupils === 1 ? '' : 's'}`
  if (p.statuses && Object.keys(p.statuses).length) return `${Object.keys(p.statuses).length} tasks planned`
  const blocks = p.doc?.scheduleBlocks
  if (Array.isArray(blocks) && blocks.length) return `${blocks.length} lesson${blocks.length === 1 ? '' : 's'} placed`
  if (p.slots && Object.keys(p.slots).length) return `${Object.keys(p.slots).length} lessons placed`
  return ''
}

const typed = (v) => String(v ?? '').trim()
const filledPairs = (map) => Object.entries(map || {})
  .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : typed(v)])
  .filter(([, v]) => v !== '')
  .sort(([a], [b]) => (a < b ? -1 : 1))
const pupilRows = (list) => (Array.isArray(list) ? list : [])
  .filter((p) => typed(p?.name))
  .map((p) => [typed(p.name), filledPairs(p.marks)])

/**
 * Is the library document already as new as this draft? The studios save to the
 * library by themselves, and that draft is not unfinished work. Only the types
 * compared here can answer yes; anything else stays listed.
 */
export function savedCopyIsAsNew(payload, output) {
  if (!payload || !output || typeof output !== 'object') return false
  const [draftHead, savedHead] = [payload.header || {}, output.header || {}]
  if (['school', 'className', 'year', 'term'].some((k) => typed(draftHead[k]) !== typed(savedHead[k]))) return false
  if (Array.isArray(payload.pupils) && Array.isArray(output.pupils)) {
    return JSON.stringify(pupilRows(payload.pupils)) === JSON.stringify(pupilRows(output.pupils))
  }
  if (payload.statuses && output.statuses) {
    return JSON.stringify(filledPairs(payload.statuses)) === JSON.stringify(filledPairs(output.statuses))
  }
  return false
}

function normalizeRow(row) {
  return {
    draftId: row.draftId,
    studioId: row.studioId,
    savedAt: Number(row.savedAt) || Number(row.payload?.savedAt) || 0,
    payload: row.payload || null,
  }
}

/**
 * Merge the local (IndexedDB) and remote (Firestore) draft lists into one row
 * per draftId, freshest wins, tagged with a `source` for the sync pill. Sorted
 * newest-first.
 */
export function mergeDraftLists(local = [], remote = []) {
  const map = new Map()
  for (const r of remote) {
    if (!r?.draftId) continue
    map.set(r.draftId, { ...normalizeRow(r), source: 'remote' })
  }
  for (const l of local) {
    if (!l?.draftId) continue
    const ln = normalizeRow(l)
    const cur = map.get(l.draftId)
    if (!cur) { map.set(l.draftId, { ...ln, source: 'local' }); continue }
    const freshest = ln.savedAt >= cur.savedAt ? ln : cur
    map.set(l.draftId, {
      ...freshest,
      draftId: l.draftId,
      studioId: freshest.studioId || cur.studioId,
      source: 'both',
    })
  }
  return Array.from(map.values()).sort((a, b) => b.savedAt - a.savedAt)
}

/** Copy for the sync-status pill. */
export function syncStatus(source) {
  if (source === 'remote' || source === 'both') return { label: 'Synced', icon: '☁️' }
  return { label: 'On this device only', icon: '💾' }
}
