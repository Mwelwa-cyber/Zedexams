/**
 * An imported question whose answer the file did not give. Pure.
 *
 * The importer stores 0 ("A") as a placeholder and marks the question
 * `noAnswerFound`. The Assessment Studio reads the placeholder; a quiz must
 * not, because it would be published as if somebody had chosen A. So every
 * quiz import passes through here, and such a question opens with nothing
 * ticked.
 */

function openQuestion(question) {
  if (!question?.noAnswerFound) return question
  const { noAnswerFound: _mark, ...rest } = question
  return { ...rest, correctAnswer: '' }
}

/** An importer result with every answer nobody gave left empty. */
export function withoutGuessedAnswers(imported) {
  const sections = (imported?.sections || []).map((section) => {
    if (section?.kind === 'passage') {
      return { ...section, passage: { ...section.passage, questions: (section.passage?.questions || []).map(openQuestion) } }
    }
    return section?.question ? { ...section, question: openQuestion(section.question) } : section
  })
  return { ...imported, sections, questions: (imported?.questions || []).map(openQuestion) }
}
