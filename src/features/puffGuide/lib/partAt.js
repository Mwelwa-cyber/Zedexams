import { PARTS } from './parts.js'

export const partOf = (id) => PARTS.find((p) => p.id === id) ?? null
export const GROUPS = [...new Set(PARTS.map((p) => p.group))]

// Pages that belong to a part but do not begin with its own address.
const ALSO = [
  [/^\/teacher\/?$/, 'home'],
  [/^\/teacher\/lesson-plans(\/|$)/, 'lesson-plans'],
  [/^\/teacher\/assessment-papers\/?$/, 'assessment-list'],
  [/^\/teacher\/assessment-papers\//, 'assessment-papers'],
  [/^\/teacher\/register\/[^/]+\/attendance/, 'class-register'],
  [/^\/teacher\/register\/[^/]+\/(results|records)/, 'class-results'],
  [/^\/teacher\/register(\/|$)/, 'class-list'],
  [/^\/settings\/?$/, 'settings'],
]
// The reminders are a panel on Home, not a page.
const PANELS = ['notifications']

/** The part of the teacher side that this address shows, or null. */
export function partAt(pathname, search = '') {
  if (/^\/teacher\/assessment-papers\//.test(pathname) && /[?&]view=bank(&|$)/.test(search)) return partOf('question-bank')
  const also = ALSO.find(([at]) => at.test(pathname))
  if (also) return partOf(also[1])
  const fits = PARTS.filter((p) => !PANELS.includes(p.id) && !p.route.includes('?') && (pathname === p.route || pathname.startsWith(`${p.route}/`)))
  return fits.sort((a, b) => b.route.length - a.route.length)[0] ?? null
}

// These pages are not in the teacher shell and have no Puff in them, so Puff explains them from
// where the teacher is, and opens them when asked.
export const isAway = (part) => ['zedphonics', 'past-papers', 'exam-timetable'].includes(part.id)

/** The boxes and buttons Puff can say something about: [place, name, words]. */
export function placesOf(part) {
  const found = new Map()
  for (const [at, says] of part.steps) if (!found.has(at)) found.set(at, says)
  for (const [at, , says] of part.asks) if (!found.has(at)) found.set(at, says)
  for (const [at, says] of part.more) if (!found.has(at)) found.set(at, says)
  const names = new Set()
  return [...found].map(([at, says]) => {
    const [kind, label, items, called] = part.places[at]
    const name = (called ?? (label || (kind !== 'at' && items?.join(', ')) || '')).replace(/^[✦+]\s*|\s*[*→]$/g, '')
    return [at, name, says]
  }).filter(([, name]) => name && !names.has(name) && names.add(name))
}

/** Keeps the parts that hold every word typed. */
export function search(typed) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean)
  return PARTS.filter((p) => {
    const text = [p.name, p.group, p.what, p.fills, ...p.steps.map((s) => s[1]), ...p.asks.flatMap((a) => a.slice(1, 3)), ...p.more.map((m) => m[1])].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
