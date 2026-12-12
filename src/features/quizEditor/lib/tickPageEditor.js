/**
 * A "tick on the paper" question as the Quiz Editor shows it. Pure.
 *
 * Such a question is an ordinary multiple-choice question that also carries
 * `tickPage` (the printed page + where each ring sits — see
 * src/utils/tickPageCore.js). The editor used to drop that field when it
 * loaded the quiz, so the card showed a bare A/B/C/D list with no sign that
 * the learner answers on the page. It is now carried through load and save,
 * and the card draws the page with its rings.
 *
 * What the editor may change is the KEY: tapping a ring marks that letter as
 * the correct answer, exactly as picking a letter in the option list does.
 * Where the rings sit is authored in Past Paper Studio → Quiz → "Tick on the
 * paper"; the editor shows them and leaves them alone.
 */
import { normalizeTickPage, tickLetter } from '../../../utils/tickPageCore.js'

/**
 * @returns {null | {
 *   imageUrl: string, imageAlt: string, page: number|null, shape: 'circle'|'box',
 *   sizePercent: number,
 *   rings: Array<{ index: number, letter: string, leftPercent: number, topPercent: number, isCorrect: boolean }>,
 *   correctLetter: string, mismatch: string|null,
 * }}
 */
export function tickPageEditorModel(question) {
  const tick = normalizeTickPage(question?.tickPage)
  if (!tick) return null
  const correct = question?.correctAnswer
  const correctIndex = Number.isInteger(correct) && correct >= 0 && correct < tick.zones.length ? correct : null
  const optionCount = Array.isArray(question?.options) ? question.options.length : 0
  return {
    imageUrl: tick.imageUrl,
    imageAlt: tick.imageAlt || 'The question as printed in the paper',
    page: tick.page ?? null,
    shape: tick.zoneShape,
    sizePercent: Math.round(tick.zoneSize * 10000) / 100,
    rings: tick.zones.map((zone, index) => ({
      index,
      letter: tickLetter(index),
      leftPercent: Math.round(zone.x * 10000) / 100,
      topPercent: Math.round(zone.y * 10000) / 100,
      isCorrect: index === correctIndex,
    })),
    correctLetter: correctIndex == null ? '' : tickLetter(correctIndex),
    // The learner taps a ring per option, so the two counts must agree.
    mismatch: optionCount === tick.zones.length
      ? null
      : `This question has ${optionCount} option${optionCount === 1 ? '' : 's'} but ${tick.zones.length} rings on the page. Re-make it in Past Paper Studio → Tick on the paper.`,
  }
}

/** The question's own figure is only the page repeated (the old-app fallback). */
export function figureIsTickPageFallback(question) {
  const tick = normalizeTickPage(question?.tickPage)
  if (!tick) return false
  const url = typeof question?.imageUrl === 'string' ? question.imageUrl.trim() : ''
  return url !== '' && url === tick.imageUrl
}

/** May this ring become the key? */
export function canPickTickAnswer(question, index) {
  const tick = normalizeTickPage(question?.tickPage)
  return Boolean(tick) && Number.isInteger(index) && index >= 0 && index < tick.zones.length
}
