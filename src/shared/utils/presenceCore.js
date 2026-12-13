/**
 * "Who is online now" — the pure rules. No Firebase here.
 *
 * A signed-in browser stamps presence/{uid}.lastActiveAt while its tab is in
 * view (see components/ui/PresenceHeartbeat). Someone counts as online when
 * that stamp is newer than ONLINE_WINDOW_MS. It is a heartbeat, not a live
 * socket: a person who closes the tab drops off within the window, not at
 * once.
 */
import { toMillis } from './loginSessionCore.js'

export const PRESENCE_HEARTBEAT_MS = 2 * 60 * 1000
export const ONLINE_WINDOW_MS = 5 * 60 * 1000
/** A tab coming back into view stamps again if the last stamp is this old. */
export const PRESENCE_MIN_GAP_MS = 60 * 1000

export function isOnlineAt(lastActiveAt, now = Date.now(), windowMs = ONLINE_WINDOW_MS) {
  const ms = toMillis(lastActiveAt)
  if (ms == null) return false
  return now - ms <= windowMs
}

export function shouldBeat({ lastBeatAt = null, now = Date.now(), visible = true, minGapMs = PRESENCE_MIN_GAP_MS } = {}) {
  if (!visible) return false
  if (lastBeatAt == null) return true
  return now - lastBeatAt >= minGapMs
}

/** learner | teacher | admin | parent | other */
export function roleGroup(role) {
  if (role === 'learner' || role === 'student') return 'learner'
  if (role === 'teacher') return 'teacher'
  if (role === 'admin' || role === 'superAdmin') return 'admin'
  if (role === 'parent') return 'parent'
  return 'other'
}

/**
 * Joins presence entries ({ uid, lastActiveAt }) with a user directory
 * ({ uid: { name, email, role } | null }) into the list the admin sees,
 * newest activity first. `group` limits it to one audience ('all' for every
 * one). Entries older than the window are dropped, so a slow refresh never
 * shows someone who has left.
 */
export function onlineList(entries = [], directory = {}, { group = 'all', now = Date.now(), windowMs = ONLINE_WINDOW_MS } = {}) {
  const rows = []
  for (const e of entries) {
    if (!e?.uid || !isOnlineAt(e.lastActiveAt, now, windowMs)) continue
    const person = directory[e.uid] || null
    const g = roleGroup(person?.role)
    if (group !== 'all' && g !== group) continue
    rows.push({
      uid: e.uid,
      name: person?.name || '',
      email: person?.email || '',
      role: person?.role || '',
      group: g,
      lastActiveAt: toMillis(e.lastActiveAt),
    })
  }
  return rows.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}

export function countByGroup(rows = []) {
  const out = { learner: 0, teacher: 0, admin: 0, parent: 0, other: 0 }
  for (const r of rows) out[r.group] = (out[r.group] || 0) + 1
  return out
}
