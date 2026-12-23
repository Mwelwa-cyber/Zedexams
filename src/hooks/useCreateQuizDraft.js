/**
 * Auto-save a new-quiz draft to localStorage so accidental refreshes
 * don't throw away typed work.
 *
 * Scope: only the CreateQuizV2 editor (brand-new quizzes). Existing
 * quizzes go through EditQuizV2 and already have a Firestore record
 * to fall back on, so they aren't covered here.
 *
 * Strategy:
 *   - Key by user id; one draft per user.
 *   - Strip runtime-only fields (uploading flags, in-memory asset
 *     references) before writing — blobs don't survive a refresh.
 *   - Expire after DRAFT_TTL to avoid indefinite accumulation.
 */

const DRAFT_TTL = 7 * 24 * 60 * 60 * 1000 // 7 days
const KEY_PREFIX = 'examprep:createquiz:draft:'

function draftKey(userId) {
  return `${KEY_PREFIX}${userId}`
}

// A blob: URL is bound to the document that created it. The moment the page
// reloads it becomes a dead reference — every <img> rendered against it
// shows a broken-image icon. Drop these on save so a rehydrated draft never
// surfaces a stale blob URL.
function stripBlobUrl(value) {
  return typeof value === 'string' && value.startsWith('blob:') ? '' : value
}

// Phase 3 layer: per-option imports may stamp a blob: URL on
// optionMedia[i].imageUrl alongside an imageAssetId. Both die when the page
// session ends, so drop them both while persisting any alt / diagram fields.
function stripOptionMediaRuntime(optionMedia) {
  if (!Array.isArray(optionMedia)) return optionMedia
  return optionMedia.map(slot => {
    if (!slot || typeof slot !== 'object') return slot
    const next = { ...slot }
    if (typeof next.imageUrl === 'string' && next.imageUrl.startsWith('blob:')) {
      delete next.imageUrl
    }
    if (next.imageAssetId) delete next.imageAssetId
    return next
  })
}

function stripQuestionRuntime(question) {
  if (!question) return question
  const {
    imageUploading: _imageUploading,
    imageUploadStep: _imageUploadStep,
    // imageAssetId points at an in-memory blob (document import flow).
    // The blob is gone after refresh, so drop the reference — the typed
    // text is what we care about preserving.
    imageAssetId: _imageAssetId,
    // No upload survives a refresh; a stored "uploading" would never end.
    optionImageUploadingIndex: _optionIndex,
    optionImageUploadStep: _optionStep,
    ...rest
  } = question
  return {
    ...rest,
    imageUrl: stripBlobUrl(rest.imageUrl),
    optionMedia: stripOptionMediaRuntime(rest.optionMedia),
    ...(Array.isArray(rest.images)
      ? { images: rest.images.filter(image => image?.url && !image.url.startsWith('blob:')) }
      : {}),
  }
}

function stripSectionsRuntime(sections = []) {
  return sections.map(section => {
    if (section?.kind === 'passage') {
      const passage = section.passage || {}
      const {
        imageUploading: _imageUploading,
        imageUploadStep: _imageUploadStep,
        // Same reasoning as on questions: blob asset ids only mean anything
        // while the importing page session is alive.
        imageAssetId: _imageAssetId,
        ...passageRest
      } = passage
      return {
        ...section,
        passage: {
          ...passageRest,
          imageUrl: stripBlobUrl(passageRest.imageUrl),
          questions: (passage.questions || []).map(stripQuestionRuntime),
        },
      }
    }
    return {
      ...section,
      question: stripQuestionRuntime(section?.question),
    }
  })
}

export function saveCreateQuizDraft(userId, payload) {
  if (!userId || !payload) return
  try {
    const toSave = {
      form: payload.form,
      sections: stripSectionsRuntime(payload.sections),
      creationMode: payload.creationMode,
      // Parts were always READ back on restore but never WRITTEN here, so every
      // refresh silently dropped the quiz's part structure.
      parts: Array.isArray(payload.parts) ? payload.parts : [],
      savedAt: Date.now(),
    }
    localStorage.setItem(draftKey(userId), JSON.stringify(toSave))
  } catch {
    // Quota exceeded or private-browsing restriction — ignore
  }
}

export function loadCreateQuizDraft(userId) {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(draftKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > DRAFT_TTL) {
      localStorage.removeItem(draftKey(userId))
      return null
    }
    if (!Array.isArray(parsed.sections) || parsed.sections.length === 0) return null
    return parsed
  } catch {
    return null
  }
}

export function clearCreateQuizDraft(userId) {
  if (!userId) return
  try {
    localStorage.removeItem(draftKey(userId))
  } catch {
    // Private-browsing restriction — nothing to clean up.
  }
}
