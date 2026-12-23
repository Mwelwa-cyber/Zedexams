// Which published `lessons` documents scripts/cleanup-odd-notes.mjs retires,
// and what it writes. Pure, so the choice can be tested without a database.
//
// Notes and lessons share the `lessons` collection, and both are published by
// `isPublished: true`. The script used to ask for a field called `published`,
// which no writer sets, so it always reported that there was nothing to do.

import { isReaderNote } from '../../src/features/notes/reader/readerCore.js'
import { coerceStudyBlocks } from '../../src/features/notes/lib/studySchema.js'

export const PUBLISHED_FIELD = 'isPublished'

/** A slide or PowerPoint lesson: the /lessons surface, never a note. */
export function isLessonNotNote(data) {
  if (data?.noteFormat) return false
  if (Array.isArray(data?.slides) && data.slides.length > 0) return true
  return data?.mode === 'pptx_viewer' || data?.creationMode === 'pptx_viewer'
}

/** Same verdict the learner hub uses: is this a reader-format note? */
export function isReaderFormatNote(data) {
  if (data?.noteFormat !== 'study') return false
  try {
    return isReaderNote(coerceStudyBlocks(data.blocks))
  } catch {
    return false
  }
}

/** A published note a learner can only meet as a "retired" card. */
export function isOddNote(data) {
  if (data?.[PUBLISHED_FIELD] !== true) return false
  return !isLessonNotNote(data) && !isReaderFormatNote(data)
}

/** What `unpublishNote` (features/notes/lib/firestore.js) writes. */
export function unpublishPatch(serverTimestamp) {
  return { status: 'draft', isPublished: false, publishedAt: null, updatedAt: serverTimestamp }
}

/** The fields that patch replaces, so a note can be put back as it was. */
export function publishStateOf(data) {
  return {
    status: data?.status ?? null,
    isPublished: data?.isPublished === true,
    publishedAt: data?.publishedAt ?? null,
  }
}
