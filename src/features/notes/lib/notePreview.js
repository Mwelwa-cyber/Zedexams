// src/features/notes/lib/notePreview.js
//
// The free preview of a note — how much of it a learner who has not paid may
// read, and where the page stops.
//
// Pure: no React, no Firebase. Runs under plain `node` (test:note-preview).
//
// ── What "a page" is ───────────────────────────────────────────────────
// A note is read one SECTION at a time (readerCore.assignRevealSteps: step 0
// is the intro before the first level-2 heading, step N is the Nth section).
// The preview is therefore counted in sections, and it ends on a section
// boundary — "you have read sections 1 and 2" is a designed stopping point;
// a note cut off mid-paragraph is rationing. Same rule the past-paper free set
// follows (services/entitlements/freeSet.js).
//
// ── Why a short note is never locked ───────────────────────────────────
// A note with no more sections than the preview allows has nothing behind the
// wall, so it must not show one. `maxStep <= FREE_NOTE_SECTIONS` reads as
// "fully free", not "locked with zero locked sections".

/**
 * Sections (level-2 headings) a non-paying learner may read, on top of the
 * intro. One number, here, so the lock, the copy and the tests cannot disagree.
 */
export const FREE_NOTE_SECTIONS = 2

/**
 * @param {number} maxStep   total sections in the note (assignRevealSteps)
 * @param {boolean} unlocked an account with full access: an active paid plan,
 *   trial, lifetime grant or staff (AuthContext's canAccessFullContent, the
 *   same check the quizzes and exams use). A plan that has ended is NOT
 *   unlocked, grace days included.
 * @returns {{ limit: number|null, locked: boolean, lockedSections: number }}
 *   `limit` is the highest step the learner may see; null means no limit.
 */
export function resolveNotePreview(maxStep, unlocked) {
  const total = Math.max(0, Number(maxStep) || 0)
  if (unlocked || total <= FREE_NOTE_SECTIONS) {
    return { limit: null, locked: false, lockedSections: 0 }
  }
  return { limit: FREE_NOTE_SECTIONS, locked: true, lockedSections: total - FREE_NOTE_SECTIONS }
}

/** Keep only the plan entries inside the free preview. */
export function withinPreview(entries, limit) {
  if (limit == null) return entries
  return (entries || []).filter((e) => (e?.step ?? 0) <= limit)
}
