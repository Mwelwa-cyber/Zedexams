/**
 * Rules for the in-studio "How this works" guide (StudioGuide.jsx): which
 * storage key remembers that a teacher has seen a studio's guide, and whether
 * the guide opens by itself on a visit.
 *
 * Pure — no React, no DOM. The storage object is passed in so this tests under
 * plain node (studioGuideCore.test.js → npm run test:studio-guide).
 */

// One key per studio: seeing the Lesson Plan guide says nothing about whether
// the teacher has met the Assessment Paper one.
export const STUDIO_GUIDE_KEY_PREFIX = 'zedexams:studio-guide:'
export const STUDIO_GUIDE_SEEN = 'seen'

export function studioGuideKey(studioId) {
  const id = String(studioId ?? '').trim()
  return id ? `${STUDIO_GUIDE_KEY_PREFIX}${id}` : ''
}

/**
 * Has this device already shown the studio's guide?
 *
 * Unreadable storage (private mode, a blocked WebView) answers TRUE: when we
 * cannot record that the guide was seen, opening it by itself would repeat on
 * every visit. The "How this works" button still opens it on request.
 */
export function hasSeenStudioGuide(storage, studioId) {
  const key = studioGuideKey(studioId)
  if (!key) return true
  try {
    return storage.getItem(key) === STUDIO_GUIDE_SEEN
  } catch {
    return true
  }
}

/** Record that the guide was shown. Returns false when it could not be saved. */
export function markStudioGuideSeen(storage, studioId) {
  const key = studioGuideKey(studioId)
  if (!key) return false
  try {
    storage.setItem(key, STUDIO_GUIDE_SEEN)
    return true
  } catch {
    return false
  }
}

/**
 * Open the guide by itself only on a first visit to a blank studio.
 *
 * `blocked` is the studio's own reason to stay quiet: the teacher arrived to
 * edit a saved document, or followed a link that already filled the form in.
 * Neither is a first-timer looking at an empty form.
 */
export function shouldAutoOpenStudioGuide({ seen, blocked = false } = {}) {
  if (blocked) return false
  return seen === false
}
