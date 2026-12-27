/**
 * Where the Teacher's Guides page opens, and what its address says. Pure.
 *
 * The address holds what the teacher picked:
 *   /admin/lessons/guides?grade=7&subject=English&topic=<note id>&tab=notes
 * A value the page does not know is ignored, so an old or shared link opens
 * on the nearest thing that exists.
 */
import { normalizeSubject } from '../../../config/curriculum.js'

const TABS = ['guide', 'notes']

/** What the address asks for. '' where it says nothing usable. */
export function readAddress(params, grades) {
  const grade = params.get('grade') || ''
  const tab = params.get('tab') || ''
  return {
    grade: grades.includes(grade) ? grade : '',
    subject: params.get('subject') || '',
    topic: params.get('topic') || '',
    tab: TABS.includes(tab) ? tab : 'guide',
  }
}

/** 'G7', 'Grade 7' and 7 are all '7'. */
export function gradeNumber(value) {
  return /(\d{1,2})\s*$/.exec(String(value ?? ''))?.[1] || ''
}

/** One key for a subject however it is spelt: 'integrated_science', 'Integrated Science'. */
export function subjectKey(value) {
  return String(normalizeSubject(value) || '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .replace(/ language$/, '')
    .trim()
}

const activeOf = (assignments) => (Array.isArray(assignments) ? assignments : [])
  .filter((a) => a && a.isActive !== false)

/** The teacher's first class whose grade this page has, or ''. */
export function gradeFromProfile(assignments, grades) {
  return activeOf(assignments).map((a) => gradeNumber(a.grade)).find((g) => grades.includes(g)) || ''
}

/** The subject groups with the teacher's own subjects first, in profile order. */
export function ownSubjectsFirst(groups, assignments, grade) {
  const active = activeOf(assignments)
  // This grade's subjects come before subjects taught to other grades.
  const own = [
    ...active.filter((a) => gradeNumber(a.grade) === String(grade)),
    ...active,
  ].map((a) => subjectKey(a.subject))
  const rank = (g) => {
    const i = own.indexOf(subjectKey(g.subject))
    return i < 0 ? own.length : i
  }
  return [...groups].sort((a, b) => rank(a) - rank(b))
}

// ── The last place opened, on this device ───────────────────────────────────

const lastKey = (uid) => `zedexams:notes-guides:last:${uid || 'device'}`

// Reading window.localStorage can itself throw (blocked storage), so the
// default is taken inside the try.
export function readLastPlace(uid, storage) {
  try {
    const saved = JSON.parse((storage || window.localStorage).getItem(lastKey(uid)) || 'null')
    if (!saved || typeof saved !== 'object') return null
    const text = (v) => (typeof v === 'string' ? v : '')
    return { grade: text(saved.grade), subject: text(saved.subject), topic: text(saved.topic) }
  } catch {
    return null
  }
}

export function writeLastPlace(uid, place, storage) {
  try {
    (storage || window.localStorage).setItem(lastKey(uid), JSON.stringify(place))
  } catch { /* a full or blocked store only means the page opens on its default */ }
}
