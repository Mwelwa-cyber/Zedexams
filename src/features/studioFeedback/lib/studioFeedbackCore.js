/**
 * Pure rules for the studio feedback pop-up — the small card that asks a
 * teacher how a scheme of work, lesson plan or other studio item turned out.
 * Kept free of React, Firebase and the DOM so it tests under plain `node`
 * (studioFeedbackCore.test.js → npm run test:studio-feedback-core).
 *
 * The owner's call (2026-12-14):
 *   • Asked ONCE per teacher per studio tool — the first time they make that
 *     kind of item after this shipped (existing teachers included), never
 *     again for that tool, whether they answer or close it.
 *   • Not the moment the item appears: about ONE MINUTE later, so the teacher
 *     has time to read what was made first.
 *   • If they leave before the minute is up, it waits for their next visit to
 *     the teacher area and appears a few seconds after they arrive.
 *   • Small, never a full-screen sheet. Teachers only.
 *
 * Answers go to the existing `feedback` inbox (Admin › Inbox › Feedback) as
 * type 'studio', with the tool and the 1–5 rating. The doc id carries the
 * tool and the uid, so one teacher can only ever file one rating per tool
 * (create-only in firestore.rules).
 */

/** How long after the item is made before the card may appear. */
export const STUDIO_FEEDBACK_DELAY_MS = 60 * 1000

/**
 * Coming back after the minute already passed: let the page settle before the
 * card appears, so it is not the first thing that greets them.
 */
export const STUDIO_FEEDBACK_ARRIVAL_GRACE_MS = 5 * 1000

/** A made-but-not-yet-asked item older than this is forgotten. */
export const STUDIO_FEEDBACK_PENDING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export const STUDIO_FEEDBACK_COMMENT_MAX = 500

/** Studio tools that ask, and the noun the card uses for each. */
export const STUDIO_FEEDBACK_TOOLS = Object.freeze({
  lesson_plan: 'lesson plan',
  scheme_of_work: 'scheme of work',
  weekly_forecast: 'weekly forecast',
  record_of_work: 'record of work',
  worksheet: 'worksheet',
  notes: 'notes',
  homework: 'homework',
  flashcards: 'flashcards',
  assessment: 'assessment paper',
  sba_task: 'SBA task',
  mark_schedule: 'mark schedule',
})

export const STUDIO_FEEDBACK_RATING_LABELS = Object.freeze([
  'Very bad', 'Bad', 'Okay', 'Good', 'Very good',
])

export const STUDIO_FEEDBACK_EVENTS = Object.freeze({
  shown: 'studio_feedback_shown',
  submitted: 'studio_feedback_submitted',
  dismissed: 'studio_feedback_dismissed',
})

/** Fired on window when a studio item is made, so the host re-checks at once. */
export const STUDIO_ITEM_MADE_EVENT = 'zedexams:studio-item-made'

export function isStudioFeedbackTool(tool) {
  return typeof tool === 'string' && Object.prototype.hasOwnProperty.call(STUDIO_FEEDBACK_TOOLS, tool)
}

/** "lesson plan" → the card's title. Notes and flashcards read as plurals. */
export function studioFeedbackQuestion(tool) {
  const noun = STUDIO_FEEDBACK_TOOLS[tool] || 'item'
  const plural = tool === 'notes' || tool === 'flashcards'
  return `How ${plural ? 'were' : 'was'} ${plural ? 'these' : 'this'} ${noun}?`
}

/** First letter up: "lesson plan" → "Lesson plan" (admin inbox label). */
export function studioToolLabel(tool) {
  const noun = STUDIO_FEEDBACK_TOOLS[tool]
  if (!noun) return 'Studio'
  return noun.charAt(0).toUpperCase() + noun.slice(1)
}

export function pendingStorageKey(uid) {
  return `zedexams:studioFeedback:pending:${uid}`
}

export function askedStorageKey(uid, tool) {
  return `zedexams:studioFeedback:asked:${uid}:${tool}`
}

/** Firestore id of one teacher's rating for one tool. */
export function studioFeedbackDocId(tool, uid) {
  return `studio_${tool}_${uid}`
}

/**
 * The device's record of items made but not yet asked about:
 * { [tool]: madeAtMs }. Anything unreadable, unknown or too old is dropped.
 */
export function parsePending(raw, nowMs) {
  let v = raw
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw) } catch { return {} }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out = {}
  for (const [tool, at] of Object.entries(v)) {
    if (!isStudioFeedbackTool(tool) || !Number.isFinite(at)) continue
    if (Number.isFinite(nowMs) && nowMs - at > STUDIO_FEEDBACK_PENDING_MAX_AGE_MS) continue
    out[tool] = at
  }
  return out
}

/**
 * Record that a `tool` item was made at `nowMs`. The FIRST item made keeps
 * its time, so making a second lesson plan does not push the card back.
 */
export function addPending(pending, tool, nowMs) {
  const current = parsePending(pending, nowMs)
  if (!isStudioFeedbackTool(tool) || !Number.isFinite(nowMs)) return current
  if (current[tool] != null) return current
  return { ...current, [tool]: nowMs }
}

export function removePending(pending, tool) {
  const current = parsePending(pending)
  delete current[tool]
  return current
}

/** Is this a page where the card may appear? The teacher area only. */
export function isStudioFeedbackPath(pathname) {
  return typeof pathname === 'string' && pathname.startsWith('/teacher/')
}

/**
 * The tool to ask about now, or null. Oldest item first. `arrivedAtMs` is
 * when the teacher's current stint on a teacher page (tab in view) began.
 */
export function pickDueTool({ pending, isAsked = () => false, nowMs, arrivedAtMs } = {}) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(arrivedAtMs)) return null
  const items = Object.entries(parsePending(pending, nowMs))
    .filter(([tool]) => !isAsked(tool))
    .sort((a, b) => a[1] - b[1])
  for (const [tool, madeAt] of items) {
    const dueAt = madeAt + STUDIO_FEEDBACK_DELAY_MS
    if (nowMs < dueAt) continue
    // Here when the minute ran out: show it then. Arrived after it ran out:
    // give the page a few seconds first.
    if (arrivedAtMs > dueAt && nowMs < arrivedAtMs + STUDIO_FEEDBACK_ARRIVAL_GRACE_MS) continue
    return tool
  }
  return null
}

export function isValidRating(rating) {
  return Number.isInteger(rating) && rating >= 1 && rating <= 5
}

export function cleanComment(comment) {
  return typeof comment === 'string' ? comment.trim().slice(0, STUDIO_FEEDBACK_COMMENT_MAX) : ''
}

export function canSendStudioFeedback({ rating, comment } = {}) {
  return isValidRating(rating) || cleanComment(comment).length > 0
}

/**
 * The `feedback` doc to save (without createdAt, which the service stamps
 * with server time). Holds the rating, the comment and where it came from —
 * no name or email. Returns null when there is nothing to send.
 */
export function buildStudioFeedback({ uid, tool, rating, comment, context } = {}) {
  if (!uid || !isStudioFeedbackTool(tool)) return null
  if (!canSendStudioFeedback({ rating, comment })) return null
  const text = cleanComment(comment)
  const rated = isValidRating(rating)
  const ratingText = rated ? `${STUDIO_FEEDBACK_RATING_LABELS[rating - 1]} (${rating} of 5)` : ''
  const message = text || `${studioToolLabel(tool)}: ${ratingText}`
  const doc = {
    uid,
    role: 'teacher',
    type: 'studio',
    tool,
    message,
    status: 'new',
    source: 'studio-first-use',
    context: typeof context === 'string' ? context.slice(0, 200) : '',
  }
  if (rated) doc.rating = rating
  return doc
}
