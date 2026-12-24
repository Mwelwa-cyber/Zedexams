/**
 * orderGiveaway — matching and sequence questions that answer themselves.
 *
 * A teacher types a matching question pair by pair and a sequence in its right
 * order, because that is how one thinks of it. Printed as typed, every matching
 * answer sits straight across (1-A, 2-B, 3-C) and the sequence is already
 * solved. Nothing is mixed while the teacher types: Paper health reports it and
 * offers one tap, which moves the printed order and keeps the key right.
 *
 * Left alone: locked questions, questions kept as printed on a scanned paper,
 * and unfinished ones (there is no key yet to keep right).
 *
 * Pure: no React, no Firebase.
 */

import { getQuestionKey } from '../../../utils/quizSections.js'
import { listPaperQuestions } from './answerKeyBalance.js'

const text = value => String(value ?? '').trim()
const list = value => (Array.isArray(value) ? value : [])

/** The rows of a matching question, when it is finished and still straight across. */
function straightMatching(question) {
  const left = list(question.matchingLeft)
  const right = list(question.matchingRight)
  const answer = list(question.matchingAnswer)
  // What prints: the filled rows of each column, in order.
  const rightRows = right.map((value, i) => (text(value) ? i : -1)).filter(i => i >= 0)
  const leftRows = left.map((value, i) => (text(value) ? i : -1)).filter(i => i >= 0)
  if (leftRows.length < 2 || rightRows.length < 2) return null
  const straight = leftRows.every((row, n) => Number(answer[row]) === rightRows[n])
  return straight ? { rows: rightRows } : null
}

/** The items of a sequence question, when it is finished and already in order. */
function solvedSequence(question) {
  const items = list(question.sequenceItems)
  const answer = list(question.sequenceAnswer)
  const rows = items.map((value, i) => (text(value) ? i : -1)).filter(i => i >= 0)
  if (rows.length < 2) return null
  return rows.every((row, n) => Number(answer[row]) === n + 1) ? { rows } : null
}

function giveaway(question) {
  if (!question) return null
  if (question.type === 'matching') return straightMatching(question)
  if (question.type === 'sequence') return solvedSequence(question)
  return null
}

const isFixed = question => Boolean(question.locked) || question.sourcePage != null

/** Every matching / sequence question whose printed order gives the answer away. */
export function findOrderGiveaways(sections) {
  return listPaperQuestions(sections)
    .filter(({ question }) => giveaway(question) && !isFixed(question))
    .map(({ question, number, key }) => ({ key, number, type: question.type }))
}

function joinNumbers(numbers) {
  if (numbers.length < 2) return `Question ${numbers[0]}`
  return `Questions ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** The sentence for Paper health, shaped like a computeSmartWarnings row. */
export function orderGiveawayWarnings(found) {
  if (!found?.length) return []
  const one = found.length === 1
  return [{
    key: 'order-giveaway',
    severity: 'warn',
    message: `${joinNumbers(found.map(f => f.number))} ${one ? 'prints' : 'print'} with the answers already in order. Mix the order so learners have to think.`,
  }]
}

// Deterministic, so one paper always gets one fix and a test can pin it.
function hash(value) {
  let h = 2166136261
  for (const ch of String(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** The positions 0…n-1 in a new order with as few left in place as can be. */
function mixedOrder(n, seed) {
  let best = null
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const order = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => (hash(`${seed}:${attempt}:${a}`) - hash(`${seed}:${attempt}:${b}`)) || (a - b))
    const kept = order.filter((from, to) => from === to).length
    if (kept < n && (!best || kept < best.kept)) best = { order, kept }
    if (best?.kept === 0) break
  }
  return best?.order || Array.from({ length: n }, (_, i) => n - 1 - i)
}

/** The same question with its printed order mixed and its key still right. */
export function mixQuestionOrder(question) {
  const found = giveaway(question)
  if (!found) return question
  const { rows } = found
  const order = mixedOrder(rows.length, getQuestionKey(question) || question.type)
  // order[n] = which of the old rows now prints at place n.
  if (question.type === 'matching') {
    const matchingRight = [...question.matchingRight]
    const movedTo = new Map()
    order.forEach((from, to) => {
      matchingRight[rows[to]] = question.matchingRight[rows[from]]
      movedTo.set(rows[from], rows[to])
    })
    const matchingAnswer = question.matchingAnswer.map(at => (movedTo.has(Number(at)) ? movedTo.get(Number(at)) : at))
    return { ...question, matchingRight, matchingAnswer }
  }
  const sequenceItems = [...question.sequenceItems]
  const sequenceAnswer = [...question.sequenceAnswer]
  order.forEach((from, to) => {
    sequenceItems[rows[to]] = question.sequenceItems[rows[from]]
    sequenceAnswer[rows[to]] = question.sequenceAnswer[rows[from]]
  })
  return { ...question, sequenceItems, sequenceAnswer }
}

/** Mix every question found. Returns the ORIGINAL array when there is nothing to do. */
export function mixOrderGiveaways(sections) {
  const found = findOrderGiveaways(sections)
  if (!found.length) return { sections, changes: [] }
  const keys = new Set(found.map(f => f.key))
  const mix = question => (keys.has(getQuestionKey(question)) ? mixQuestionOrder(question) : question)
  return {
    changes: found,
    sections: sections.map((section) => {
      if (Array.isArray(section?.passage?.questions)) {
        return { ...section, passage: { ...section.passage, questions: section.passage.questions.map(mix) } }
      }
      const question = section?.question ? mix(section.question) : section?.question
      return question === section?.question ? section : { ...section, question }
    }),
  }
}

/** One sentence for the message after the fix. */
export function describeOrderMix({ changes }) {
  if (!changes.length) return 'No matching or sequence question is in order.'
  return `Mixed the order in ${joinNumbers(changes.map(c => c.number)).replace(/^Q/, 'q')}. The marking key still matches. Undo puts it back.`
}
