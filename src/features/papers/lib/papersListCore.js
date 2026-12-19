/**
 * Past papers, shorter path (Z-Study, 2026-12) — the pure half.
 *
 * From the owner's Z-Study mockup ("Papers" and "PapersPhone", light and
 * Night, note "Past papers, shorter path"): the papers show on the first
 * screen, grouped by year (newest first). Inside each year there is one row
 * per subject ("Mathematics, 3 papers · ECZ and PRISCA mock") that opens to
 * its papers, each with its source badge, its name and either "50 questions ·
 * 90 min" or "Read only, quiz coming soon". Above the list: a source switch
 * (All, ECZ, then each mock publisher in the archive), one search box, one
 * Year picker and one row of subject chips. No more Grade, then Year, then
 * Subject steps.
 *
 * Pure: no React, no Firebase. `test:papers-list` runs it under node.
 */
import { isOfficialSource, normalizeSourceId, paperSourceLabel } from '../../../config/paperSources.js'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'

export const ALL = 'all'

/** The source a paper is filed under for the switch: 'ecz' or its mock publisher. */
export function sourceKey(paper) {
  if (isOfficialSource(paper?.source)) return 'ecz'
  return normalizeSourceId(paper?.source) || 'other'
}

/**
 * The switch's options: All, ECZ when there is an ECZ paper, then each mock
 * publisher the archive holds, by its own name ("PRISCA mock").
 */
export function sourceOptions(papers) {
  const keys = []
  for (const p of Array.isArray(papers) ? papers : []) {
    const k = sourceKey(p)
    if (!keys.includes(k)) keys.push(k)
  }
  keys.sort((a, b) => (a === 'ecz' ? -1 : b === 'ecz' ? 1 : a.localeCompare(b)))
  return [{ id: ALL, label: 'All' }, ...keys.map((k) => ({ id: k, label: k === 'ecz' ? 'ECZ' : (paperSourceLabel(k) || 'Other') }))]
}

/**
 * The line under a paper: what the quiz holds, or that there is none yet.
 * Counts the archive does not record are left out rather than guessed.
 */
export function paperMeta(paper, minutes = null) {
  if (!paperQuizIsAttached(paper)) return 'Read only, quiz coming soon'
  const parts = []
  const q = Number(paper?.questionCount)
  if (Number.isFinite(q) && q > 0) parts.push(`${q} questions`)
  const m = Number(minutes)
  if (Number.isFinite(m) && m > 0) parts.push(`${m} min`)
  return parts.length ? parts.join(' · ') : 'Quiz ready'
}

/** "3 papers · ECZ and PRISCA mock" for a subject row. */
export function subjectLine(papers) {
  const list = Array.isArray(papers) ? papers : []
  const labels = []
  for (const p of list) {
    const k = sourceKey(p)
    const label = k === 'ecz' ? 'ECZ' : (paperSourceLabel(k) || 'Other')
    if (!labels.includes(label)) labels.push(label)
  }
  const count = `${list.length} ${list.length === 1 ? 'paper' : 'papers'}`
  return labels.length ? `${count} · ${labels.join(' and ')}` : count
}

/** "3 papers", "1 paper": a year's heading note. */
export function paperCount(n) {
  const count = Math.max(0, Number(n) || 0)
  return `${count} ${count === 1 ? 'paper' : 'papers'}`
}

/** "18 papers · Grade 7 · newest first", the line above the list. */
export function countLine(n, grade = null) {
  const count = Math.max(0, Number(n) || 0)
  const parts = [paperCount(count)]
  if (grade) parts.push(`Grade ${grade}`)
  if (count > 1) parts.push('newest first')
  return parts.join(' · ')
}

/** The papers left by the source switch, the year and the subject chip. */
export function narrowPapers(papers, { source = ALL, year = ALL, subject = ALL } = {}) {
  return (Array.isArray(papers) ? papers : []).filter((p) => {
    if (source !== ALL && sourceKey(p) !== source) return false
    if (year !== ALL && Number(p?.year) !== Number(year)) return false
    if (subject !== ALL && p?.subject !== subject) return false
    return true
  })
}

/** Official first, then by paper number, then by title, inside one subject. */
function paperOrder(a, b) {
  const oa = isOfficialSource(a?.source) ? 0 : 1
  const ob = isOfficialSource(b?.source) ? 0 : 1
  if (oa !== ob) return oa - ob
  const na = Number(a?.paperNumber)
  const nb = Number(b?.paperNumber)
  const fa = Number.isFinite(na) ? na : 99
  const fb = Number.isFinite(nb) ? nb : 99
  if (fa !== fb) return fa - fb
  return String(a?.title || '').localeCompare(String(b?.title || ''))
}

/**
 * The list: one group per year, newest first; in each, one row per subject in
 * `subjectOrder` (unknown subjects last, by name), each holding its papers.
 * Papers with no year go last, under `year: null`.
 */
export function groupPapers(papers, { subjectOrder = [], labelOf = (s) => s } = {}) {
  const byYear = new Map()
  for (const p of Array.isArray(papers) ? papers : []) {
    const y = Number.isFinite(Number(p?.year)) && p?.year != null ? Number(p.year) : null
    if (!byYear.has(y)) byYear.set(y, new Map())
    const bySubject = byYear.get(y)
    const s = p?.subject || 'other'
    if (!bySubject.has(s)) bySubject.set(s, [])
    bySubject.get(s).push(p)
  }
  const rank = (s) => {
    const i = subjectOrder.indexOf(s)
    return i === -1 ? subjectOrder.length : i
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => (a == null ? 1 : b == null ? -1 : b - a))
    .map(([year, bySubject]) => {
      const subjects = [...bySubject.entries()]
        .sort(([a], [b]) => rank(a) - rank(b) || String(labelOf(a)).localeCompare(String(labelOf(b))))
        .map(([subject, list]) => {
          const sorted = [...list].sort(paperOrder)
          return { subject, label: labelOf(subject), papers: sorted, line: subjectLine(sorted) }
        })
      const count = subjects.reduce((n, s) => n + s.papers.length, 0)
      return { year, count, note: paperCount(count), subjects }
    })
}

/** The subjects the chips offer: those in the papers, in `subjectOrder`. */
export function subjectChips(papers, { subjectOrder = [], labelOf = (s) => s } = {}) {
  const seen = []
  for (const p of Array.isArray(papers) ? papers : []) {
    if (p?.subject && !seen.includes(p.subject)) seen.push(p.subject)
  }
  const rank = (s) => {
    const i = subjectOrder.indexOf(s)
    return i === -1 ? subjectOrder.length : i
  }
  return seen
    .sort((a, b) => rank(a) - rank(b) || String(labelOf(a)).localeCompare(String(labelOf(b))))
    .map((id) => ({ id, label: labelOf(id) }))
}

/**
 * The paper to carry on with: the most recently opened one (the hub's own
 * "recently opened" list on this device) that is still in the archive.
 */
export function carryOnPaper(recentIds, papers) {
  const byId = new Map((Array.isArray(papers) ? papers : []).map((p) => [p?.id, p]))
  for (const id of Array.isArray(recentIds) ? recentIds : []) {
    const hit = byId.get(id)
    if (hit) return hit
  }
  return null
}
