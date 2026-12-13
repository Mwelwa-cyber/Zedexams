// Teacher activity — the pure half of the admin "Activity" card on a
// teacher's profile (/admin/users/:id). No Firebase here: the IO lives in
// ../services/teacherActivity.js and hands this module plain rows, so the
// summary is unit-testable.
//
// Three sources, each optional, because each one fails or is empty on its own:
//   generations — aiGenerations rows owned by the teacher (lesson plans,
//                 schemes of work, worksheets, forecasts, …)
//   sessions    — users/{uid}/loginSessions, already normalised by
//                 normalizeSession (signedInAt / lastSeenAt as ms)
//   registers   — classRegisters the teacher owns, each with the number of
//                 attendance days on record and the newest marked date

import { toMillis } from '../../../shared/utils/loginSessionCore'

export const RECENT_LIMIT = 5

function maxOf(values) {
  let best = null
  for (const v of values) {
    if (v != null && (best == null || v > best)) best = v
  }
  return best
}

/** aiGenerations rows → what the teacher made, newest first. */
export function summarizeGenerations(generations = [], { toolLabel = (tool) => tool || 'Document' } = {}) {
  const rows = (Array.isArray(generations) ? generations : [])
    .filter(Boolean)
    .map((r) => ({
      id: r.id,
      tool: r.tool || '',
      label: toolLabel(r.tool),
      status: r.status || '',
      subject: r.inputs?.subject || '',
      grade: r.inputs?.grade || '',
      topic: r.inputs?.topic || '',
      at: toMillis(r.createdAt),
    }))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))

  const counts = new Map()
  for (const r of rows) {
    const key = r.tool || 'other'
    const entry = counts.get(key) || { tool: key, label: r.label, count: 0 }
    entry.count += 1
    counts.set(key, entry)
  }
  const byTool = [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  return {
    total: rows.length,
    byTool,
    firstAt: rows.length ? rows[rows.length - 1].at : null,
    lastAt: rows.length ? rows[0].at : null,
    recent: rows.slice(0, RECENT_LIMIT),
  }
}

/** Normalised login sessions → how often and how recently they signed in. */
export function summarizeSessions(sessions = []) {
  const list = (Array.isArray(sessions) ? sessions : []).filter(Boolean)
  return {
    count: list.length,
    lastSignInAt: maxOf(list.map((s) => s.signedInAt)),
    // A session's lastSeenAt is refreshed at most every quarter hour while
    // the teacher area is open, so it is "last active", give or take 15 min.
    lastSeenAt: maxOf(list.map((s) => s.lastSeenAt ?? s.signedInAt)),
  }
}

/** Registers with attendance counts → register use. */
export function summarizeRegisters(registers = []) {
  const list = (Array.isArray(registers) ? registers : []).filter(Boolean).map((r) => ({
    id: r.id,
    className: r.className || 'Untitled class',
    grade: r.grade || '',
    learnerCount: Number(r.learnerCount) || 0,
    daysMarked: Number.isFinite(r.daysMarked) ? r.daysMarked : null,
    lastMarkedDate: typeof r.lastMarkedDate === 'string' ? r.lastMarkedDate : null,
  }))
  const marked = list.map((r) => r.daysMarked).filter((n) => n != null)
  const dates = list.map((r) => r.lastMarkedDate).filter(Boolean).sort()
  return {
    classes: list.length,
    learners: list.reduce((sum, r) => sum + r.learnerCount, 0),
    daysMarked: marked.length ? marked.reduce((a, b) => a + b, 0) : null,
    lastMarkedDate: dates.length ? dates[dates.length - 1] : null,
    list,
  }
}

/**
 * One verdict for the card's headline, so an admin can tell at a glance
 * whether a new sign-up has tried anything.
 *   'active'     made something or marked a register
 *   'signed_in'  signed in to the teacher area, nothing made yet
 *   'none'       nothing on record
 */
export function activityVerdict({ made, signIns, register }) {
  if ((made?.total || 0) > 0 || (register?.daysMarked || 0) > 0 || (register?.classes || 0) > 0) return 'active'
  if ((signIns?.count || 0) > 0) return 'signed_in'
  return 'none'
}

export function summarizeTeacherActivity({ generations, sessions, registers } = {}, options = {}) {
  const made = summarizeGenerations(generations, options)
  const signIns = summarizeSessions(sessions)
  const register = summarizeRegisters(registers)
  return { made, signIns, register, verdict: activityVerdict({ made, signIns, register }) }
}
