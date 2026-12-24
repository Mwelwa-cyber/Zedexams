/**
 * How the Quiz Editor holds a question nobody has answered yet. Pure.
 *
 * Stored:  { correctAnswer: 0, answerKnown: false }  — a placeholder the
 *          question document must have, and the flag saying nobody chose it.
 * Editing: { correctAnswer: '' }                     — nothing ticked, so the
 *          card, the answer key, the question strip, "Suggest with AI" and the
 *          checklist all read it as unanswered with no rule of their own.
 *
 * Whatever sets `correctAnswer` (a tap, a pasted key, an accepted suggestion)
 * therefore answers the question; the flag is worked out again on each save.
 */
import { isAnswerMissing } from '../../../utils/quizValidation.js'
import { createPassageSection, emptyPassageQuestion } from '../../../utils/quizSections.js'

/**
 * Stored questions → what the editor opens. A question stored with no answer at
 * all (null, or no field) counts too: the editor would otherwise read it as
 * "A is right" and call the quiz ready to publish.
 */
export function openUnansweredQuestions(questions = []) {
  return questions.map(question => (
    isAnswerMissing(question)
      ? { ...question, correctAnswer: '' }
      : question
  ))
}

/** The editor's questions → what a save writes. `null` takes an old flag off. */
export function flagUnansweredQuestions(questions = []) {
  return questions.map(question => {
    const { answerKnown: _old, ...rest } = question
    return { ...rest, answerKnown: isAnswerMissing(rest) ? false : null }
  })
}

/** A new passage or map whose first question has no answer ticked. */
export function newPassageSection(overrides = {}) {
  return createPassageSection({ ...overrides, questions: [emptyPassageQuestion({ correctAnswer: '' })] })
}

/** The sections of an "Add N questions" result, with the added cards unanswered. */
export function withNewCardsUnanswered({ sections = [], addedCount = 0 } = {}) {
  const firstNew = sections.length - addedCount
  return sections.map((section, index) => (
    index < firstNew ? section : { ...section, question: { ...section.question, correctAnswer: '' } }
  ))
}
