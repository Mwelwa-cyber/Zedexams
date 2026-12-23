/**
 * Pure rules for the Visual Studio canvas draft (no React, no storage I/O).
 * Node-tested: visualDraftCore.test.js.
 *
 * Generating a visual saves it to My Visuals at once, but EDITING it — placing
 * labels, retitling, choosing a version, writing follow-up questions — lived
 * only in React state until the teacher pressed Save. A refresh also drops the
 * whole page back to Home, so the work could not even be reopened. One draft per
 * user (the last visual being edited) is kept in localStorage, and the Studio
 * offers to resume it.
 *
 * Images: an `https:` URL or a small inline image is stored; a `blob:` URL (dead
 * after a reload) or a large inline image (a cropped photo — it would blow the
 * ~5 MB localStorage quota) means NO draft is written, rather than a draft that
 * cannot be restored.
 */

export const VISUAL_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000
export const MAX_DRAFT_CHARS = 400_000
export const MAX_INLINE_IMAGE_CHARS = 100_000

// The `visual` fields VisualCanvas reads (grep `visual\.` there) — nothing else
// is persisted.
const VISUAL_FIELDS = [
  'title', 'grade', 'subject', 'topic', 'subtopic', 'style', 'useCase', 'sourceType',
  'aiModel', 'aiPrompt', 'isBlackAndWhite', 'safetyStatus', 'reviewNotes', 'outputType', 'wordsPrinted',
]

export function visualDraftKey(uid) {
  return uid ? `zedexams-visual-draft:${uid}` : null
}

export function canvasSignature({ objects, title, version, instruction, followUps }) {
  return JSON.stringify([objects || [], title || '', version || '', instruction || '', followUps || []])
}

export function persistableImageUrl(url) {
  const s = String(url ?? '')
  if (s === '') return true
  if (/^https:\/\//i.test(s)) return true
  if (/^data:image\//i.test(s)) return s.length <= MAX_INLINE_IMAGE_CHARS
  return false
}

export function pickVisualFields(visual) {
  const out = {}
  for (const k of VISUAL_FIELDS) if (visual && visual[k] !== undefined) out[k] = visual[k]
  return out
}

/** What to write, or `null` for "nothing worth saving / cannot be restored". */
export function buildVisualDraftPayload({ uid, visual, imageUrl, state, baselineSignature, now = Date.now() }) {
  const key = visualDraftKey(uid)
  if (!key || !visual || !state) return null
  if (!persistableImageUrl(imageUrl)) return null
  if (canvasSignature(state) === baselineSignature) return null
  const draft = {
    savedAt: now,
    visual: { ...pickVisualFields(visual), imageUrl: String(imageUrl ?? '') },
    state: {
      objects: state.objects || [],
      title: state.title || '',
      version: state.version || 'teacher',
      instruction: state.instruction || '',
      followUps: state.followUps || [],
    },
    baselineSignature: baselineSignature ?? null,
  }
  if (JSON.stringify(draft).length > MAX_DRAFT_CHARS) return null
  return { key, draft }
}

export function parseVisualDraft(raw, now = Date.now()) {
  if (!raw) return null
  let d
  try { d = JSON.parse(raw) } catch { return null }
  if (!d || typeof d !== 'object') return null
  if (typeof d.savedAt !== 'number' || now - d.savedAt > VISUAL_DRAFT_TTL) return null
  if (!d.visual || typeof d.visual !== 'object' || !d.state || typeof d.state !== 'object') return null
  if (!persistableImageUrl(d.visual.imageUrl)) return null
  if (!Array.isArray(d.state.objects)) return null
  return d
}
