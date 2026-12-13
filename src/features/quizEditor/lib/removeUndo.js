/**
 * Undo for the Quiz Editor's Remove buttons — the pure half.
 *
 * Remove deletes a card at once, with no confirmation, from a button that
 * sits beside the move arrows. These helpers record WHAT was removed and
 * WHERE, so the editor can offer "Question 12 removed. Undo" and put the
 * card back in place.
 *
 * A removal is a `step`:
 *   { kind: 'section',         index, item: <section>, ids, questionCount, label }
 *   { kind: 'passageQuestion', sectionId, index, item: <question>, ids, questionCount, label }
 *
 * `ids` are the Firestore ids the editor queued for deletion because of this
 * removal — undoing takes exactly those back out of the queue.
 *
 * Several steps made in one go (the bulk "Delete selected" removes its cards
 * one call at a time, highest index first) are undone together, LAST FIRST:
 * putting them back in reverse order is what makes each recorded index right
 * again.
 *
 * No React, no Firebase — tested under plain node (test:remove-undo).
 */

/** How long the Undo bar stays up. */
export const UNDO_WINDOW_MS = 8000

function firestoreId(question) {
  const id = question?._id
  return typeof id === 'string' && id.length > 0 ? id : null
}

function numberOf(question, questionNumbers) {
  const n = questionNumbers?.[question?.localId]
  return Number.isFinite(n) && n > 0 ? n : null
}

function questionLabel(question, questionNumbers) {
  const n = numberOf(question, questionNumbers)
  return n ? `Question ${n} removed` : 'Question removed'
}

/**
 * Describe the removal of a whole section (a standalone question, or a
 * passage with every question under it). Returns null when there is nothing
 * at that index.
 */
export function sectionRemoval(sections, sectionIndex, questionNumbers = {}) {
  const section = Array.isArray(sections) ? sections[sectionIndex] : null
  if (!section) return null
  if (section.kind === 'passage') {
    const questions = section.passage?.questions || []
    const count = questions.length
    return {
      kind: 'section',
      index: sectionIndex,
      item: section,
      ids: questions.map(firestoreId).filter(Boolean),
      questionCount: count,
      label: count === 0
        ? 'Passage removed'
        : `Passage and ${count} question${count === 1 ? '' : 's'} removed`,
    }
  }
  const id = firestoreId(section.question)
  return {
    kind: 'section',
    index: sectionIndex,
    item: section,
    ids: id ? [id] : [],
    questionCount: 1,
    label: questionLabel(section.question, questionNumbers),
  }
}

/** Describe the removal of one question inside a passage. */
export function passageQuestionRemoval(sections, sectionIndex, questionIndex, questionNumbers = {}) {
  const section = Array.isArray(sections) ? sections[sectionIndex] : null
  if (!section || section.kind !== 'passage') return null
  const question = section.passage?.questions?.[questionIndex]
  if (!question) return null
  const id = firestoreId(question)
  return {
    kind: 'passageQuestion',
    sectionId: section.id,
    index: questionIndex,
    item: question,
    ids: id ? [id] : [],
    questionCount: 1,
    label: questionLabel(question, questionNumbers),
  }
}

/** The sentence the Undo bar shows for one or more steps. */
export function describeRemoval(steps = []) {
  if (!steps.length) return ''
  if (steps.length === 1) return steps[0].label
  const count = steps.reduce((sum, step) => sum + (step.questionCount || 0), 0)
  return `${count} questions removed`
}

function clampIndex(index, length) {
  if (!Number.isFinite(index) || index < 0) return 0
  return Math.min(index, length)
}

function restoreStep(sections, step) {
  if (step.kind === 'section') {
    // Already back (a double Undo) — never insert a second copy.
    if (sections.some(section => section.id === step.item.id)) return null
    const at = clampIndex(step.index, sections.length)
    return [...sections.slice(0, at), step.item, ...sections.slice(at)]
  }
  if (step.kind === 'passageQuestion') {
    const sectionIndex = sections.findIndex(section => (
      section.id === step.sectionId && section.kind === 'passage'
    ))
    // The passage it belonged to is gone; there is no place to put it back.
    if (sectionIndex === -1) return null
    const section = sections[sectionIndex]
    const questions = section.passage?.questions || []
    if (step.item.localId && questions.some(q => q.localId === step.item.localId)) return null
    const at = clampIndex(step.index, questions.length)
    const nextQuestions = [...questions.slice(0, at), step.item, ...questions.slice(at)]
    return sections.map((s, i) => (
      i === sectionIndex ? { ...s, passage: { ...s.passage, questions: nextQuestions } } : s
    ))
  }
  return null
}

/**
 * Put removed cards back. Steps are undone last-first. A step that can no
 * longer be placed is skipped and its ids are NOT returned — its question
 * stays removed, so it must stay queued for deletion.
 *
 * @returns {{ sections: object[], restoredIds: string[], restoredCount: number, skippedCount: number }}
 */
export function restoreRemoved(sections, steps = []) {
  let next = Array.isArray(sections) ? sections : []
  const restoredIds = []
  let restoredCount = 0
  let skippedCount = 0
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const result = restoreStep(next, steps[i])
    if (!result) {
      skippedCount += 1
      continue
    }
    next = result
    restoredCount += 1
    restoredIds.push(...(steps[i].ids || []))
  }
  return { sections: next, restoredIds, restoredCount, skippedCount }
}

/** The deletion queue with the restored ids taken back out. */
export function withoutIds(deletedIds = [], ids = []) {
  if (!ids.length) return deletedIds
  const drop = new Set(ids)
  return deletedIds.filter(id => !drop.has(id))
}
