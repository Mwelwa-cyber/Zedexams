/**
 * contentRevision — "this section's content was replaced from outside its card".
 *
 * The rich-text boxes read their text once, when they mount, so typing never
 * fights React. That means a merge or a re-import that swaps the question
 * under an open card leaves the OLD text on screen, and the next keystroke
 * writes it back over the new content. Whoever replaces a section's content
 * bumps this number; the editor puts it in the card's key, so the card is
 * built again from the new content.
 *
 * View state only: serializeQuizSections picks its fields by name, so it is
 * never written to the quiz.
 */
export function withContentRevision(section) {
  return { ...section, contentRevision: (section?.contentRevision || 0) + 1 }
}

export function sectionCardKey(section) {
  return section?.contentRevision ? `${section.id}#${section.contentRevision}` : section?.id
}
