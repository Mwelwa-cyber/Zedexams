/**
 * What the learner saw when they reported a question, as plain text.
 *
 * The report keeps a short copy of the question and its options so the admin
 * page can show "the question as learners saw it" even after the question has
 * been edited — and so the copy is something a person can read, not a Tiptap
 * doc or a block of HTML. Lengths are clipped later by buildReport().
 *
 * Pure: node-testable (scripts/test-question-report-core.mjs).
 */
import { toPlainText } from '../../../editor/richPlainText.js'

function optionPlain(option) {
  if (option == null) return ''
  if (typeof option === 'object') return toPlainText(option.textJSON ?? option.text ?? '')
  return toPlainText(option)
}

/**
 * @param {object} question  any of the runners' question shapes
 * @returns {{ questionText: string, options: string[] }}
 */
export function questionSnapshot(question) {
  const questionText = toPlainText(question?.textJSON ?? question?.text ?? '')
  const options = Array.isArray(question?.options) ? question.options.map(optionPlain) : []
  return { questionText, options }
}
