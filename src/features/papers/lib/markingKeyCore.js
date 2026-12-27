/**
 * A past paper's marking key for teachers (2026-12-26): the pure half.
 *
 * Teachers read the papers without the quiz, and the quiz was the only place
 * with the answers: no published paper has a marking-scheme file. So the key is
 * built from the quiz's own questions, with the ONE answer resolver the quiz
 * marks with (`quiz/lib/answerKey.js`), and never says something it does not
 * know: a question nobody has chosen an answer for has none here.
 *
 * Answers only for now (owner, 2026-12-26: "just give them the teachers answer
 * sheet, and then explanations to come later"). SHOW_KEY_EXPLANATIONS turns the
 * explanations on. They come in two kinds and the page says which is which:
 *   - `checked`: a person approved it (`explanationStatus: 'approved'`);
 *   - otherwise the note saved with the question, which nobody has approved.
 * A note that only says what a question tests ("Tests addition of large whole
 * numbers.") explains nothing and is left out.
 *
 * Pure: no React, no Firebase (`test:marking-key`).
 */
import { mayShowProse } from '../quiz/lib/coaching.js'
import { correctIndexOf, optionLetter, optionText } from '../quiz/lib/answerKey.js'
import { optionPlainText, toPlainText } from '../../../editor/richPlainText.js'

/** The one switch for explanations on the key. The saved ones stay where they are. */
export const SHOW_KEY_EXPLANATIONS = false

const SAYS_WHAT_IT_TESTS = /^(?:tests?|testing|assess(?:es|ing)?)\s/i

const clean = (value) => toPlainText(value ?? '').replace(/\*\*/g, '')

/** `{ text, checked }` for a question, or null when there is nothing to say. */
export function keyExplanation(question) {
  if (mayShowProse(question)) {
    const why = clean(question.why)
    if (why) return { text: why, checked: true }
  }
  const note = clean(question?.explanationJSON) || clean(question?.explanation)
  return note && !SAYS_WHAT_IT_TESTS.test(note) ? { text: note, checked: false } : null
}

/** The number printed on the paper when it was recorded, else its place in the quiz. */
function numberOf(question, index) {
  const printed = Number(question?.sourceQuestionNumber)
  if (Number.isInteger(printed) && printed > 0) return printed
  return Number.isInteger(question?.order) && question.order > 0 ? question.order : index + 1
}

/**
 * The key, in the printed order.
 * @returns {Array<{id, n, question, stem, index, letter, answer, explanation}>}
 *   `letter` is '' for a question with no known answer; `answer` is '' when the
 *   option is only its letter (a question answered on the printed page).
 */
export function buildMarkingKey(questions, { explanations = SHOW_KEY_EXPLANATIONS } = {}) {
  return (Array.isArray(questions) ? questions : [])
    .map((question, i) => {
      const index = question?.answerKnown === false ? null : correctIndexOf(question)
      const letter = optionLetter(index)
      const answer = letter ? optionPlainText(optionText(question.options[index])).trim() : ''
      return {
        id: question?.id ?? String(i),
        n: numberOf(question, i),
        question,
        stem: toPlainText(question?.textJSON ?? question?.text ?? ''),
        index,
        letter,
        answer: answer.toUpperCase() === letter ? '' : answer,
        explanation: explanations ? keyExplanation(question) : null,
      }
    })
    .sort((a, b) => a.n - b.n)
}
