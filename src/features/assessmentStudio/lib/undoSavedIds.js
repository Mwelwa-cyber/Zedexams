/**
 * undoSavedIds — keep the saved-question ids straight across undo and redo.
 *
 * An undo snapshot remembers the paper as it was, but not what has been saved
 * since. Restored as it stands it goes wrong in three ways:
 *
 *   - a question saved after the snapshot comes back with no `_id`, so the next
 *     save writes a SECOND copy of it;
 *   - a deleted question that comes back is still queued for deletion, so the
 *     next save removes it from the library while it is on screen;
 *   - a question whose document is already gone comes back with its old `_id`,
 *     and an update to a missing document fails the whole save.
 *
 * Pure: the page holds the saved/removed ids and applies the result.
 */

import { collectSectionFirestoreIds, patchSectionsWithAssignedIds } from '../../../utils/quizSections.js'

const idsIn = (sections) => (Array.isArray(sections) ? sections : []).flatMap(collectSectionFirestoreIds)

/** Forget ids whose documents no longer exist, so those questions save as new. */
export function dropRemovedIds(sections, removedIds) {
  if (!Array.isArray(sections) || !removedIds?.size) return sections
  const clean = (question) => (question?._id && removedIds.has(question._id) ? { ...question, _id: null } : question)
  let changed = false
  const next = sections.map((section) => {
    if (section?.kind === 'passage') {
      const questions = section.passage?.questions || []
      const cleaned = questions.map(clean)
      if (cleaned.every((q, i) => q === questions[i])) return section
      changed = true
      return { ...section, passage: { ...section.passage, questions: cleaned } }
    }
    const question = clean(section?.question)
    if (question === section?.question) return section
    changed = true
    return { ...section, question }
  })
  return changed ? next : sections
}

/** The snapshot's sections, carrying the ids the paper has been saved under. */
export function restoreSavedIds(sections, { savedIds = new Map(), removedIds = new Set() } = {}) {
  const live = [...savedIds]
    .filter(([, id]) => !removedIds.has(id))
    .map(([localId, id]) => ({ localId, id }))
  return patchSectionsWithAssignedIds(dropRemovedIds(sections, removedIds), live)
}

/**
 * What the next save must delete, once `restoredSections` replaces
 * `liveSections`: everything already queued plus whatever the step took off
 * the paper, less anything it put back.
 */
export function pendingDeletionsAfterRestore(pending, liveSections, restoredSections) {
  const onPaper = new Set(idsIn(restoredSections))
  return [...new Set([...(pending || []), ...idsIn(liveSections)])].filter((id) => !onPaper.has(id))
}

/** Undo's "nothing changed" test: being given an id by a save is not an edit. */
export function samePaperContent(a, b) {
  const withoutIds = (key, value) => (key === '_id' ? undefined : value)
  return JSON.stringify(a, withoutIds) === JSON.stringify(b, withoutIds)
}
