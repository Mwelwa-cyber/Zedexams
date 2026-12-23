/**
 * The part of short-answer marking the browser may do on its own, before (and
 * often instead of) asking the server marker.
 *
 * It answers only when the answer is certain: the same text, a listed
 * equivalent term, or two plain numbers. Everything else returns null and the
 * server decides. A piece of the expected answer is NOT a match: "5" is not
 * "15", "h" is not "heart" and "not heart" is not "heart".
 *
 * Pure: no React, no Firebase — tested under plain node (test:short-answer-local-mark).
 */

const EQUIVALENTS = [
  ['alveoli', 'air sacs', 'air sac'],
  ['trachea', 'windpipe'],
  ['oesophagus', 'esophagus', 'food pipe'],
  ['larynx', 'voice box'],
  ['respiration', 'breathing'],
  ['inhalation', 'breathing in', 'inhale'],
  ['exhalation', 'breathing out', 'exhale'],
  ['stomata', 'leaf pores'],
]

const CORRECT = { correct: true, feedback: 'Correct. Good work!' }

function plain(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Words only, without the punctuation and small words a learner may leave out.
 * '' when the text holds anything a letter cannot stand for — a digit, a sign,
 * a symbol — because dropping it could make two different answers look alike.
 */
function wording(text) {
  const words = text.replace(/[.,;:!?'"()]/g, ' ').replace(/(\p{L})-(?=\p{L})/gu, '$1 ')
  if (/[^\p{L}\p{M}\s]/u.test(words)) return ''
  return words
    .trim()
    .split(/\s+/)
    .filter((word, i, all) => {
      if (/^(the|is|are|to|of|and)$/.test(word)) return false
      // "a" is a small word only in front of another word: the A of "vitamin A",
      // "A and B" or "A, B" is part of the answer.
      return !(/^(a|an)$/.test(word) && i === 0 && all[1]?.length > 1 && !/^(and|or)$/.test(all[1]))
    })
    .join(' ')
}

/** "-1,200.50 kg" → { value: -1200.5, unit: 'kg' }; null when it is not one number. */
function quantity(text) {
  const match = /^([-+]?)\s?((?:\d{1,3}(?:[, ]\d{3})+|\d+)?(?:\.\d+)?)\s?(\p{L}+|%)?\.?$/u.exec(text)
  if (!match || !match[2]) return null
  const value = Number(match[1] + match[2].replace(/[, ]/g, ''))
  return Number.isFinite(value) ? { value, unit: match[3] || '' } : null
}

export function localMark({ correctAnswer, studentAnswer }) {
  const expected = plain(correctAnswer)
  const given = plain(studentAnswer)
  if (!given) return { correct: false, feedback: 'You did not enter an answer.' }
  if (!expected) return null
  if (expected === given) return CORRECT

  const expectedNumber = quantity(expected)
  const givenNumber = quantity(given)
  if (expectedNumber && givenNumber && expectedNumber.unit === givenNumber.unit) {
    return expectedNumber.value === givenNumber.value
      ? CORRECT
      : { correct: false, feedback: `Review the expected answer: ${correctAnswer}.` }
  }

  const expectedWords = wording(expected)
  const givenWords = wording(given)
  if (!expectedWords || !givenWords) return null
  if (expectedWords === givenWords) return CORRECT
  if (EQUIVALENTS.some(group => group.includes(expectedWords) && group.includes(givenWords))) return CORRECT
  return null
}
