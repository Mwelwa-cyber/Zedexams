/**
 * What an open paper knows about its own saved copy.
 *
 * The studio used to keep a list of question ids to delete and add to it
 * wherever a question was removed. Every route that forgot to (an AI paper or an
 * import replacing the questions, a template over a saved starter) left the old
 * questions in the saved paper.
 *
 * So nothing is queued. `storedIds` is every question document the paper is
 * known to have, and a save deletes the ones no question on the screen uses —
 * pendingDeletionsAfterRestore in undoSavedIds.js, which also keeps the ids of
 * undone and redone questions straight from `savedIds` / `removedIds`.
 *
 * Pure: the page owns the refs and the writes.
 */

/** Autosave waits this long after a question or a picture is removed, so Undo
 *  still finds it: once the removal is saved, the picture's file is deleted. */
export const REMOVAL_HOLD_MS = 8000

// The question pictures the server deletes once no question shows them. (A
// passage's picture sits on the paper and is never deleted.)
const picturesOf = questions => questions.flatMap(question => [
  question?.imageUrl,
  ...(question?.optionMedia || []).map(slot => slot?.imageUrl),
  ...(question?.images || []).map(image => image?.url),
]).filter(Boolean)
const picturesIn = sections => new Set(picturesOf((sections || []).flatMap(
  section => (section?.kind === 'passage' ? section.passage?.questions || [] : [section?.question]),
)))

/** A session for `sections` as they were read from the saved paper. */
export function createPaperSession(storedIds = [], sections = []) {
  return {
    createdId: null,
    storedIds: new Set(storedIds), // question documents the saved paper has
    savedIds: new Map(), // localId → the document it was last saved to
    removedIds: new Set(), // documents a save has deleted
    storedPictures: picturesIn(sections), // question pictures the saved paper shows
    removedPictures: new Set(), // pictures a save took off the paper
    uploadedById: new Map(), // imported asset id → its Storage address
  }
}

/** Record what a finished save wrote and deleted. */
export function recordSave(session, { questions = [], idMap = [], deleted = [] }) {
  const entries = (Array.isArray(idMap) ? idMap : []).filter(entry => entry?.id)
  session.storedIds = new Set([
    ...questions.map(question => question._id).filter(Boolean),
    ...entries.map(entry => entry.id),
  ])
  entries.forEach(entry => { if (entry.localId) session.savedIds.set(entry.localId, entry.id) })
  deleted.forEach(id => session.removedIds.add(id))
  const pictures = new Set(picturesOf(questions))
  session.storedPictures.forEach(url => { if (!pictures.has(url)) session.removedPictures.add(url) })
  session.storedPictures = pictures
}

/** Would saving these sections take a picture off the saved paper? */
export function removesPicture(sections, { storedPictures }) {
  const shown = picturesIn(sections)
  return [...storedPictures].some(url => !shown.has(url))
}

/** Does this snapshot bring back a picture whose file has been deleted? */
export function restoresDeletedPicture(restored, live, { removedPictures }) {
  const shown = picturesIn(live)
  return [...picturesIn(restored)].some(url => removedPictures.has(url) && !shown.has(url))
}

/**
 * Is `next` only `previous` with ids and picture addresses filled in by a save?
 * `folds` maps each such result to what it was made from. Not an edit, so it
 * must not mark the paper unsaved again.
 */
export function isSaveFold(next, previous, folds) {
  let current = next
  while (current && current !== previous) current = folds.get(current)
  return current === previous
}

/** 'done', 'failed' or 'waiting' — a save on a dead connection never settles. */
export function settleWithin(promise, ms) {
  let timer
  return Promise.race([
    promise.then(() => 'done', () => 'failed'),
    new Promise(resolve => { timer = setTimeout(() => resolve('waiting'), ms) }),
  ]).finally(() => clearTimeout(timer))
}
