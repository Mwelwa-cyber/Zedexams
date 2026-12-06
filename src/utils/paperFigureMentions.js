/**
 * Questions whose WORDING promises something the paper does not deliver.
 *
 * Two advisory checks, both found on a generated Reception paper (2026-12):
 *
 *  - "Look at the pictures below…" / "Colour the circle RED…" with no picture
 *    on the question. A child cannot colour a circle that is not printed. The
 *    blocking figure checks (unresolvedFiguresCore) only fire when a question
 *    DECLARES a figure and it fails to draw; this is the other half — a stem
 *    that talks about a figure nobody declared.
 *
 *  - On an early-years paper (Baby Class / Nursery / Reception), a question
 *    that asks the child to WRITE a word or a name. Children at this level are
 *    not expected to write words; they circle, tick, colour, trace, draw, or
 *    write a number.
 *
 * Both are text heuristics, so they WARN and never block: a teacher who means
 * "write your name" on a Reception paper can leave it.
 *
 * Pure — no DOM, no Firebase — so it tests under plain node.
 */

import { levelBandId } from '../config/educationLevels.js'
import { richTextToPlainText } from './quizRichText.js'

const FIGURE_NOUN = '(?:picture|pictures|shape|shapes|diagram|diagrams|drawing|drawings|image|images|figure|figures)'

// "the pictures below", "look at the shapes", "colour the circle", "count the suns below".
const MENTIONS_FIGURE = new RegExp(
  [
    `\\b${FIGURE_NOUN}\\b[^.?!]{0,30}\\b(?:below|above|shown|here)\\b`,
    `\\blook at (?:the|this|these|each)\\s+(?:\\w+\\s+){0,2}${FIGURE_NOUN}\\b`,
    '\\bcolou?r (?:the|each|every|all the)\\s+(?:\\w+\\s+)?(?:circle|square|triangle|rectangle|star|heart|shape|shapes|picture|pictures|ball|balls|apple|apples|fish|flower|flowers)\\b',
    '\\b(?:count|circle|tick|trace)\\s+the\\s+\\w+\\s+(?:below|above)\\b',
  ].join('|'),
  'i',
)

// "Write the name of…", "write its name", "write the word", "write a sentence".
const ASKS_TO_WRITE_WORDS = /\bwrite\s+(?:down\s+)?(?:the|its|their|his|her|a|an|each|your)?\s*(?:own\s+)?(?:name|names|word|words|sentence|sentences|answer in words)\b/i

function plain(value) {
  if (!value) return ''
  return richTextToPlainText(value).replace(/\s+/g, ' ').trim()
}

/** Does the question carry anything a child could look at? */
export function questionHasFigure(q = {}) {
  if (!q || typeof q !== 'object') return false
  if (String(q.imageUrl || '').trim()) return true
  if (q.imageDiagram && q.imageDiagram.libraryKey) return true
  if (Array.isArray(q.images) && q.images.some((img) => img && img.url)) return true
  if (Array.isArray(q.optionMedia) && q.optionMedia.some((m) => m && (m.imageUrl || m.diagram?.libraryKey))) return true
  // A question inside a passage group can be looking at the passage's figure.
  if (q.passageId) return true
  // A figure the generator asked for and the teacher has not attached yet is
  // already reported by its own review note — do not say it twice.
  if (String(q.diagramBrief || '').trim()) return true
  return false
}

export function mentionsFigure(text) {
  return MENTIONS_FIGURE.test(plain(text))
}

export function asksToWriteWords(text) {
  return ASKS_TO_WRITE_WORDS.test(plain(text))
}

/**
 * @param {object} assessment the paper (grade decides the early-years check)
 * @param {object[]} questions flat, in paper order
 * @returns {{missingFigure: number[], writingAtEarlyYears: number[]}} question numbers
 */
export function figureMentionIssues(assessment = {}, questions = []) {
  const earlyYears = levelBandId(assessment?.grade) === 'early_childhood'
  const missingFigure = []
  const writingAtEarlyYears = []
  ;(Array.isArray(questions) ? questions : []).forEach((q, i) => {
    if (!q || typeof q !== 'object') return
    const number = Number.isInteger(Number(q.number)) && Number(q.number) > 0 ? Number(q.number) : i + 1
    const text = q.text ?? q.prompt ?? ''
    if (mentionsFigure(text) && !questionHasFigure(q)) missingFigure.push(number)
    if (earlyYears && !q.oral && asksToWriteWords(text)) writingAtEarlyYears.push(number)
  })
  return { missingFigure, writingAtEarlyYears }
}

function listNumbers(numbers) {
  if (numbers.length <= 1) return String(numbers[0] ?? '')
  return `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** The smart-warning entries for computeSmartWarnings. */
export function figureMentionWarnings(assessment = {}, questions = []) {
  const { missingFigure, writingAtEarlyYears } = figureMentionIssues(assessment, questions)
  const out = []
  if (missingFigure.length) {
    const one = missingFigure.length === 1
    out.push({
      key: 'figure-mentioned-missing',
      severity: 'warn',
      message: `Question${one ? '' : 's'} ${listNumbers(missingFigure)} ${one ? 'talks' : 'talk'} about a picture or shape, but ${one ? 'it has' : 'they have'} none — add one, or reword the question.`,
      questionNumbers: missingFigure,
    })
  }
  if (writingAtEarlyYears.length) {
    const one = writingAtEarlyYears.length === 1
    out.push({
      key: 'early-years-writing',
      severity: 'warn',
      message: `Question${one ? '' : 's'} ${listNumbers(writingAtEarlyYears)} ${one ? 'asks' : 'ask'} the child to write words. Children at this level usually circle, tick, colour, trace or say the answer — or make it an oral item.`,
      questionNumbers: writingAtEarlyYears,
    })
  }
  return out
}
