// Gifted papers, as the teacher's screens and the admin page read them.
//
// An admin can give a teacher extra AI papers for one studio, on top of the
// plan. The server keeps and spends them (functions/teacherGifts and
// functions/teacherTools/usageMeter.js) and writes a copy on the profile,
// users/{uid}.teacherGifts: { left: {tool: n}, madeAt: {tool: ms}, news: [] }.
// This only reads that copy, so a screen opens what the server will allow.
//
// Dependency-free, like teacherPlans.js: test:teacher-gifts-mirror runs it under
// plain node and fails when it and the server disagree.

/** The studios a gift can be for, in the order the admin sees them. */
export const GIFT_STUDIOS = Object.freeze([
  { tool: 'lesson_plan', one: 'lesson plan', many: 'lesson plans', make: 'Make a lesson plan', route: '/teacher/lesson-plans/new' },
  { tool: 'scheme_of_work', one: 'scheme of work', many: 'schemes of work', make: 'Make a scheme of work', route: '/teacher/generate/scheme-of-work' },
  { tool: 'assessment', one: 'assessment paper', many: 'assessment papers', make: 'Make an assessment paper', route: '/teacher/assessment-papers/new' },
  { tool: 'sba_task', one: 'SBA task', many: 'SBA tasks', make: 'Make an SBA task', route: '/teacher/generate/sba' },
])

export const MAX_PER_GIFT = 20

/** Days a gifted paper's kind can be downloaded after one is made, whatever the plan. */
export const GIFT_DOWNLOAD_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export const giftStudio = (tool) => GIFT_STUDIOS.find((s) => s.tool === tool) || null

/** "3 schemes of work", "1 lesson plan"; '' for a tool that cannot be gifted. */
export function giftCountText(tool, count) {
  const studio = giftStudio(tool)
  return studio ? `${count} ${Number(count) === 1 ? studio.one : studio.many}` : ''
}

/** How many gifted papers of this kind are left. */
export function giftsLeft(userProfile, tool) {
  const n = giftStudio(tool) ? Number(userProfile?.teacherGifts?.left?.[tool]) : 0
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** [{ tool, count }] for every studio with a gift left. */
export function allGiftsLeft(userProfile) {
  return GIFT_STUDIOS
    .map(({ tool }) => ({ tool, count: giftsLeft(userProfile, tool) }))
    .filter((g) => g.count > 0)
}

/** "3 schemes of work and 1 lesson plan"; '' when there is none. */
export function giftListText(gifts) {
  const parts = gifts.map((g) => giftCountText(g.tool, g.count))
  if (parts.length < 2) return parts[0] || ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** May this kind of paper be downloaded because a gifted one was just made? */
export function giftDownloadsOpen(userProfile, tool, now = new Date()) {
  const made = giftStudio(tool) ? Number(userProfile?.teacherGifts?.madeAt?.[tool]) : 0
  return made > 0 && now.getTime() - made < GIFT_DOWNLOAD_DAYS * DAY_MS
}

/** Does a gift open this studio: one is left, or one was just made there? */
export function giftOpensStudio(userProfile, tool, now = new Date()) {
  return giftsLeft(userProfile, tool) > 0 || giftDownloadsOpen(userProfile, tool, now)
}

/**
 * Gifts the teacher has not been told about, one row for each studio, or null.
 * `upTo` is what users/{uid}.teacherGiftsSeenAt becomes once they have: the
 * server's own time of the newest one, so a wrong clock on a phone hides nothing.
 */
export function unseenGifts(userProfile) {
  const news = Array.isArray(userProfile?.teacherGifts?.news) ? userProfile.teacherGifts.news : []
  const seen = Number(userProfile?.teacherGiftsSeenAt) || 0
  const fresh = news.filter((n) => giftStudio(n?.tool) && Number(n.count) > 0 && Number(n.atMs) > seen)
  if (!fresh.length) return null
  const rows = GIFT_STUDIOS
    .map(({ tool }) => ({ tool, count: fresh.filter((n) => n.tool === tool).reduce((sum, n) => sum + Number(n.count), 0) }))
    .filter((r) => r.count > 0)
  return { rows, upTo: Math.max(...fresh.map((n) => Number(n.atMs))) }
}
