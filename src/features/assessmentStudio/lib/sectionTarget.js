/**
 * Finding a question again after waiting for something.
 *
 * A picture takes seconds to draw and a scan's table is rebuilt in the
 * background, and the teacher can move or delete questions meanwhile. A
 * position is therefore no address: by the time the result lands, another
 * question may be sitting there. A target carries the section's own id (and,
 * inside a passage, the sub-question's), and is resolved against the paper as
 * it stands when the result arrives.
 *
 * Pure: no React, no Firestore.
 */

/** Where the target is now, or -1 when the section is no longer in the paper. */
export function resolveSectionIndex(sections, target) {
  if (!target || !Array.isArray(sections)) return -1
  if (target.sectionId != null) {
    return sections.findIndex(section => section?.id === target.sectionId)
  }
  // Only a section that never had an id falls back to its position.
  const index = target.sectionIndex
  return Number.isInteger(index) && index >= 0 && index < sections.length ? index : -1
}

/** Where a passage's sub-question is now, or -1 when it is gone. */
export function resolvePassageQuestionIndex(questions, target) {
  if (!target || !Array.isArray(questions)) return -1
  if (target.questionId != null) {
    return questions.findIndex(question => question?.localId === target.questionId)
  }
  const index = target.questionIndex
  return Number.isInteger(index) && index >= 0 && index < questions.length ? index : -1
}
