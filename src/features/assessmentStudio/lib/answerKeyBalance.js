/**
 * answerKeyBalance — is the multiple-choice key spread across the letters, and
 * if it is not, which options can be swapped to spread it?
 *
 * The generator is ASKED to spread the key (assessmentPromptV10), but nothing
 * checked the finished paper, and most keys never pass through the generator:
 * hand-typed questions, Question Bank inserts and scanned papers keep whatever
 * letters they arrived with. A key that reads B, B, B, B or puts twelve of
 * thirty answers on B is a pattern a learner can score from without reading
 * the question, so it is reported, and the teacher can fix it in one action.
 *
 * Two decisions shape the fix:
 *
 * - **It swaps, it never shuffles.** The correct option trades places with the
 *   option already at the target letter; every other option stays where the
 *   teacher put it. A shuffle would rewrite four lines to move one.
 * - **A question whose letters MEAN something is left alone**, and the teacher
 *   is told why: locked questions, questions read off a scanned paper (kept as
 *   printed), true/false, options in number order, an option that points at
 *   another ("All of the above", "A and B"), and any explanation or stem that
 *   names a letter — swapping would leave "B is correct because…" under a key
 *   that now says D.
 *
 * Pure: no React, no Firebase. Works on the studio's `sections` array, walking
 * it in the same order serializeQuizSections numbers questions, so "Question 7"
 * here is Question 7 everywhere else in the studio.
 */

import { getQuestionKey } from '../../../utils/quizSections.js'
import { richTextToPlainText } from '../../../utils/quizRichText.js'
import { normalizeChoiceCount, numericValueOf } from '../../../utils/mcqChoices.js'

const LETTERS = 'ABCDE'.split('')

/** No more than this many of the same letter in a row — the classroom rule. */
export const MAX_SAME_LETTER_RUN = 2

/** Below this many keyed questions a "pattern" is noise, not a finding. */
export const MIN_KEYED_FOR_BALANCE = 6

export const SPREAD_SKIP_REASONS = Object.freeze({
  LOCKED: 'locked',
  SCANNED: 'scanned',
  TRUE_FALSE: 'true-false',
  ORDERED: 'ordered',
  CROSS_REFERENCE: 'cross-reference',
  NAMES_LETTER: 'names-letter',
  NO_KEY: 'no-key',
  ONE_OPTION: 'one-option',
})

const SKIP_REASON_TEXT = {
  [SPREAD_SKIP_REASONS.LOCKED]: 'locked',
  [SPREAD_SKIP_REASONS.SCANNED]: 'kept as printed on the scanned paper',
  [SPREAD_SKIP_REASONS.TRUE_FALSE]: 'true/false',
  [SPREAD_SKIP_REASONS.ORDERED]: 'options are in number order',
  [SPREAD_SKIP_REASONS.CROSS_REFERENCE]: 'an option refers to another option',
  [SPREAD_SKIP_REASONS.NAMES_LETTER]: 'the question or explanation names an answer letter',
  [SPREAD_SKIP_REASONS.NO_KEY]: 'no correct answer set',
  [SPREAD_SKIP_REASONS.ONE_OPTION]: 'only one option is filled in',
}

export function skipReasonText(reason) {
  return SKIP_REASON_TEXT[reason] || 'left as it is'
}

function plain(value) {
  if (value == null || value === '') return ''
  return richTextToPlainText(value).replace(/\s+/g, ' ').trim()
}

function hasMedia(media) {
  return Boolean(media && (media.imageUrl || (media.diagram && media.diagram.libraryKey)))
}

/**
 * Every question on the paper, in numbering order, with its number.
 * Passage sub-questions are numbered inline exactly as serializeQuizSections
 * does; page breaks take no number.
 */
export function listPaperQuestions(sections = []) {
  const out = []
  let number = 0
  for (const section of Array.isArray(sections) ? sections : []) {
    if (!section || section.kind === 'pagebreak') continue
    if (section.kind === 'passage') {
      const partId = section.partId ?? section.passage?.partId ?? null
      for (const question of section.passage?.questions || []) {
        number += 1
        out.push({ question, number, key: getQuestionKey(question), inPassage: true, partId })
      }
      continue
    }
    if (section.question) {
      number += 1
      out.push({
        question: section.question, number, key: getQuestionKey(section.question),
        inPassage: false, partId: section.question.partId ?? null,
      })
    }
  }
  return out
}

function isMcq(question) {
  return (question?.type || 'mcq') === 'mcq'
}

function isTrueFalse(question, texts) {
  const type = String(question?.type || '').toLowerCase()
  if (type === 'tf' || type === 'true_false') return true
  const filled = texts.filter(Boolean).map((t) => t.toLowerCase())
  return filled.length === 2 && filled.includes('true') && filled.includes('false')
}

/**
 * The option positions that print and carry something, honouring the paper's
 * answer-choice count — an option past the cap is kept but never printed, so
 * the key can never be moved onto it.
 */
function usableIndices(question, choiceCount) {
  const options = Array.isArray(question.options) ? question.options : []
  const media = Array.isArray(question.optionMedia) ? question.optionMedia : []
  const cap = Math.min(options.length, choiceCount || options.length, LETTERS.length)
  const texts = options.map(plain)
  const usable = []
  for (let i = 0; i < cap; i += 1) {
    if (texts[i] || hasMedia(media[i])) usable.push(i)
  }
  return { usable, texts }
}

// Letters are matched in CAPITALS only: "a or an", "a, e, i" and "Answer a
// question" are English, not references to option A.
const POINTS_AT_OPTIONS = /\b(all|none|both|neither)\s+(of\s+)?(the\s+)?(above|these|those|options|answers)\b/i
const LETTER_PAIR = /\b[A-E]\s*(?:,|and|&|or)\s*[A-E]\b/
const NAMES_LETTER = /\b(?:[Oo]ptions?|[Aa]nswer|[Cc]hoice|[Ll]etter|[Aa]lternative)\s*\(?[A-E]\)?(?![A-Za-z])|^\s*\(?[A-E]\)?\s*(?:[.):]|is\b|-)/

function crossReferences(text) {
  return POINTS_AT_OPTIONS.test(text) || LETTER_PAIR.test(text)
}

function isOrdered(texts, usable) {
  if (usable.length < 3) return false
  const values = usable.map((i) => numericValueOf(texts[i]))
  if (values.some((v) => v == null || !Number.isFinite(v))) return false
  let up = true
  let down = true
  for (let i = 1; i < values.length; i += 1) {
    if (!(values[i] > values[i - 1])) up = false
    if (!(values[i] < values[i - 1])) down = false
  }
  return up || down
}

/**
 * Classify one question for the key: its letter, the letters it could move to,
 * and — when it must stay put — why.
 */
export function describeKeyedQuestion(question, { choiceCount } = {}) {
  if (!isMcq(question)) return null
  const cap = normalizeChoiceCount(choiceCount) ?? null
  const { usable, texts } = usableIndices(question, cap)
  if (isTrueFalse(question, texts)) {
    return { keyed: false, reason: SPREAD_SKIP_REASONS.TRUE_FALSE }
  }
  const correct = typeof question.correctAnswer === 'number' ? question.correctAnswer : null
  if (correct == null || !usable.includes(correct)) {
    return { keyed: false, reason: SPREAD_SKIP_REASONS.NO_KEY }
  }
  const base = { keyed: true, letter: correct, usable }
  if (question.locked) return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.LOCKED }
  if (question.sourcePage != null) return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.SCANNED }
  if (usable.some((i) => crossReferences(texts[i]))) {
    return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.CROSS_REFERENCE }
  }
  if (isOrdered(texts, usable)) return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.ORDERED }
  if (NAMES_LETTER.test(plain(question.explanation)) || NAMES_LETTER.test(plain(question.text))) {
    return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.NAMES_LETTER }
  }
  if (usable.length < 2) return { ...base, movable: false, reason: SPREAD_SKIP_REASONS.ONE_OPTION }
  return { ...base, movable: true, reason: null }
}

// `choiceCountFor(question, partId)` lets the studio honour a section's (or a
// question's) own answer-choice count; without it the paper's count applies.
function keyedSequence(sections, choiceCount, choiceCountFor) {
  const sequence = []
  for (const entry of listPaperQuestions(sections)) {
    const cap = typeof choiceCountFor === 'function'
      ? choiceCountFor(entry.question, entry.partId) ?? choiceCount
      : choiceCount
    const described = describeKeyedQuestion(entry.question, { choiceCount: cap })
    if (!described || !described.keyed) continue
    sequence.push({ ...entry, ...described })
  }
  return sequence
}

function joinNumbers(numbers) {
  if (numbers.length <= 1) return String(numbers[0] ?? '')
  const contiguous = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1)
  if (contiguous && numbers.length > 2) return `${numbers[0]}–${numbers[numbers.length - 1]}`
  return `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/**
 * Read the key: counts per letter, every run longer than the classroom rule
 * allows, and any letter carrying far more (or none) of the answers.
 */
export function analyseAnswerKey(sections, { choiceCount, choiceCountFor } = {}) {
  const sequence = keyedSequence(sections, choiceCount, choiceCountFor)
  const width = Math.max(
    2,
    normalizeChoiceCount(choiceCount) ?? 0,
    ...sequence.map((s) => s.usable.length),
  )
  const letters = LETTERS.slice(0, Math.min(width, LETTERS.length))
  const counts = Object.fromEntries(letters.map((l) => [l, 0]))
  for (const s of sequence) {
    const l = LETTERS[s.letter]
    counts[l] = (counts[l] || 0) + 1
  }

  const runs = []
  let start = 0
  for (let i = 1; i <= sequence.length; i += 1) {
    if (i < sequence.length && sequence[i].letter === sequence[start].letter) continue
    const length = i - start
    if (length > MAX_SAME_LETTER_RUN) {
      runs.push({
        letter: LETTERS[sequence[start].letter],
        numbers: sequence.slice(start, i).map((s) => s.number),
      })
    }
    start = i
  }

  const total = sequence.length
  const overused = []
  const unused = []
  if (total >= MIN_KEYED_FOR_BALANCE) {
    const expected = total / letters.length
    for (const l of letters) {
      // Half again the fair share, plus one so a 7-question paper with three Bs
      // is not called unbalanced.
      if (counts[l] > Math.ceil(expected * 1.5) + 1) overused.push({ letter: l, count: counts[l] })
      if (counts[l] === 0 && total >= letters.length * 2) unused.push(l)
    }
  }

  const balanced = runs.length === 0 && overused.length === 0 && unused.length === 0
  return {
    total,
    letters,
    counts,
    sequence: sequence.map((s) => ({
      key: s.key, number: s.number, letter: LETTERS[s.letter], movable: s.movable, reason: s.reason,
    })),
    runs,
    overused,
    unused,
    balanced,
    movableCount: sequence.filter((s) => s.movable).length,
  }
}

/**
 * The teacher-facing sentences for an analysis, shaped like computeSmartWarnings
 * rows so they fold into the paper-health panel unchanged.
 */
export function answerKeyWarnings(analysis) {
  if (!analysis || analysis.total === 0 || analysis.balanced) return []
  const out = []
  if (analysis.runs.length === 1) {
    const run = analysis.runs[0]
    out.push({
      key: 'answer-key-run',
      severity: 'warn',
      message: `Questions ${joinNumbers(run.numbers)} all have answer ${run.letter} — learners can spot a run like that.`,
    })
  } else if (analysis.runs.length > 1) {
    const listed = analysis.runs.slice(0, 3)
      .map((r) => `${joinNumbers(r.numbers)} (${r.letter})`).join('; ')
    out.push({
      key: 'answer-key-run',
      severity: 'warn',
      message: `${analysis.runs.length} runs of the same answer letter: ${listed}${analysis.runs.length > 3 ? '…' : ''}.`,
    })
  }
  for (const o of analysis.overused) {
    out.push({
      key: `answer-key-overused-${o.letter}`,
      severity: 'warn',
      message: `${o.letter} is the answer in ${o.count} of ${analysis.total} multiple-choice questions — spread the key across ${analysis.letters[0]}–${analysis.letters[analysis.letters.length - 1]}.`,
    })
  }
  if (analysis.unused.length) {
    out.push({
      key: 'answer-key-unused',
      severity: 'info',
      message: `No multiple-choice question has answer ${analysis.unused.join(' or ')}.`,
    })
  }
  return out
}

// Deterministic tie-break, so the same paper always gets the same fix and a
// test can pin it. Never Math.random.
function hashString(value) {
  let h = 2166136261
  const s = String(value)
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function wouldRun(history, letter) {
  if (history.length < MAX_SAME_LETTER_RUN) return false
  for (let i = 1; i <= MAX_SAME_LETTER_RUN; i += 1) {
    if (history[history.length - i] !== letter) return false
  }
  return true
}

function swapAt(list, a, b, length) {
  const next = Array.isArray(list) ? list.slice() : []
  while (next.length < length) next.push(null)
  const tmp = next[a]
  next[a] = next[b]
  next[b] = tmp
  return next
}

/** Move the key of one question from `from` to `to` by swapping the two options. */
export function moveKeyTo(question, to) {
  const from = question.correctAnswer
  if (from === to) return question
  const options = Array.isArray(question.options) ? question.options : []
  const next = {
    ...question,
    options: swapAt(options, from, to, options.length),
    correctAnswer: to,
  }
  if (Array.isArray(question.optionMedia) && question.optionMedia.some(Boolean)) {
    const length = Math.max(question.optionMedia.length, from + 1, to + 1)
    next.optionMedia = swapAt(question.optionMedia, from, to, length)
  }
  return next
}

/**
 * Plan — and apply — the smallest set of swaps that spreads the key.
 *
 * Walks the key in paper order. A movable question KEEPS its letter unless
 * that letter would extend a run past the rule or is already ahead of the
 * least-used letter by more than one; otherwise it moves to the least-used
 * letter that breaks no run. Fixed questions are read but never written.
 *
 * @returns {{
 *   sections: object[],   // the ORIGINAL array when nothing changed
 *   changes: Array<{key, number, from, to}>,
 *   skipped: Array<{key, number, reason, reasonText}>,
 *   before: object, after: object,
 * }}
 */
export function planAnswerSpread(sections, { choiceCount, choiceCountFor } = {}) {
  const before = analyseAnswerKey(sections, { choiceCount, choiceCountFor })
  const sequence = keyedSequence(sections, choiceCount, choiceCountFor)
  const skipped = sequence
    .filter((s) => !s.movable)
    .map((s) => ({ key: s.key, number: s.number, reason: s.reason, reasonText: skipReasonText(s.reason) }))

  if (before.balanced || before.movableCount === 0) {
    return { sections, changes: [], skipped, before, after: before }
  }

  const counts = new Array(LETTERS.length).fill(0)
  const history = []
  const targets = new Map()

  sequence.forEach((s, index) => {
    if (!s.movable) {
      counts[s.letter] += 1
      history.push(s.letter)
      return
    }
    const nextFixed = sequence[index + 1] && !sequence[index + 1].movable ? sequence[index + 1].letter : null
    const breaksRule = (letter) => wouldRun(history, letter)
      || (nextFixed === letter && history.length > 0 && history[history.length - 1] === letter)
    const candidates = s.usable.filter((l) => !breaksRule(l))
    const pool = candidates.length ? candidates : s.usable
    const least = Math.min(...pool.map((l) => counts[l]))
    let choice
    if (pool.includes(s.letter) && counts[s.letter] <= least + 1) {
      choice = s.letter
    } else {
      const seed = hashString(s.key || s.number)
      const ranked = pool
        .filter((l) => counts[l] === least)
        .sort((a, b) => ((hashString(`${seed}:${a}`) - hashString(`${seed}:${b}`)) || (a - b)))
      choice = ranked[0]
    }
    counts[choice] += 1
    history.push(choice)
    if (choice !== s.letter) targets.set(s.key, { number: s.number, from: s.letter, to: choice })
  })

  if (targets.size === 0) return { sections, changes: [], skipped, before, after: before }

  const rewrite = (question) => {
    const target = targets.get(getQuestionKey(question))
    return target ? moveKeyTo(question, target.to) : question
  }
  const next = sections.map((section) => {
    if (!section) return section
    if (section.kind === 'passage' && Array.isArray(section.passage?.questions)) {
      let touched = false
      const questions = section.passage.questions.map((q) => {
        const out = rewrite(q)
        if (out !== q) touched = true
        return out
      })
      return touched ? { ...section, passage: { ...section.passage, questions } } : section
    }
    if (section.question) {
      const out = rewrite(section.question)
      return out === section.question ? section : { ...section, question: out }
    }
    return section
  })

  const changes = [...targets.entries()].map(([key, t]) => ({
    key, number: t.number, from: LETTERS[t.from], to: LETTERS[t.to],
  }))
  return { sections: next, changes, skipped, before, after: analyseAnswerKey(next, { choiceCount, choiceCountFor }) }
}

/** One sentence for the toast after a spread. */
export function describeSpreadResult(result) {
  if (!result) return ''
  const moved = result.changes.length
  if (moved === 0) {
    return result.before.balanced
      ? 'The answer key is already spread out.'
      : 'Nothing could be moved — every question with a pattern is fixed in place.'
  }
  const parts = [`Moved the answer in ${moved} question${moved === 1 ? '' : 's'}`]
  if (result.skipped.length) {
    parts.push(`left ${result.skipped.length} as ${result.skipped.length === 1 ? 'it was' : 'they were'}`)
  }
  let sentence = `${parts.join('; ')}.`
  if (!result.after.balanced) sentence += ' Some of the pattern is in questions it could not move.'
  return `${sentence} Undo puts it back.`
}
