/**
 * shortChoices — would this paper be shorter with its choices on one line?
 *
 * "Vertical" (each choice on its own line) stays the default. But a paper full
 * of one-word choices spends four lines where one would do, and the setting for
 * it is inside Paper details where few teachers look. So Paper health offers it,
 * with one tap, only when it plainly fits. Nothing is ever changed by itself.
 *
 * Pure: no React, no Firebase.
 */

import { optionPlainText } from '../../../../functions/shared/text/richPlainText.js'
import { listPaperQuestions } from './answerKeyBalance.js'

/** Four choices this long still fit across an A4 page. */
export const SHORT_CHOICE_CHARS = 16
const MIN_QUESTIONS = 5
const MOST = 0.75

/** @returns {{ short: number, total: number } | null} null when there is nothing to offer. */
export function shortChoicesSuggestion(sections, { mcqOptionLayout = 'vertical' } = {}) {
  if (mcqOptionLayout === 'horizontal') return null
  let total = 0
  let short = 0
  for (const { question } of listPaperQuestions(sections)) {
    if ((question.type || 'mcq') !== 'mcq' && question.type !== 'tf') continue
    const texts = (question.options || []).map(o => optionPlainText(o).trim())
    // A choice drawn as a picture keeps its own layout, and a blank question
    // says nothing about how long its choices will be.
    if ((question.optionMedia || []).some(slot => slot?.imageUrl || slot?.diagram?.libraryKey)) continue
    const filled = texts.filter(Boolean)
    if (filled.length < 2) continue
    total += 1
    if (filled.every(t => t.length <= SHORT_CHOICE_CHARS)) short += 1
  }
  if (total < MIN_QUESTIONS || short / total < MOST) return null
  return { short, total }
}
