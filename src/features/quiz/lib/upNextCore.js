/**
 * Up next — what a learner should do after a quiz, from that quiz's result.
 *
 * The result page already says which topic went worst. This decides whether
 * there is something SPECIFIC to send the learner to for it: the note on that
 * topic, and ten past-paper questions on it. When there is neither, it
 * returns null and the page keeps its two general buttons — a suggestion
 * that only leads to the quiz library is not a suggestion.
 *
 * Pure: no DOM, no React, no Firebase (node-tested by `test:quiz-up-next`).
 *
 * Every match is EXACT on the topic key (`topicKey`: case and spacing only),
 * with or without a section number ("4.2 Pollination" is "Pollination").
 * A near match is not offered: sending a learner to read about a topic the
 * result did not name is worse than offering nothing.
 */
import { findTopicQuiz, practiceQuizPath, sameTopic, topicKey } from '../../../shared/utils/topicQuizLinks.js'

/** A topic below this percentage is the one to work on. Same line the
 *  result page's own topic bars turn green at. */
export const WEAK_BELOW = 70

/** One question is not enough to call a topic weak. */
export const MIN_TOPIC_QUESTIONS = 2

/** The key untagged questions are filed under. Not a topic. */
const UNTAGGED = new Set(['general', ''])

/**
 * The topic to work on next, or null.
 * Lowest percentage first; on a tie, the topic with more questions.
 */
export function pickWeakTopic(topicScores) {
  if (!topicScores || typeof topicScores !== 'object') return null
  const rows = []
  for (const [topic, data] of Object.entries(topicScores)) {
    const total = Number(data?.total) || 0
    const correct = Number(data?.correct) || 0
    if (total < MIN_TOPIC_QUESTIONS) continue
    if (UNTAGGED.has(topicKey(topic))) continue
    const pct = Math.round((correct / total) * 100)
    if (pct >= WEAK_BELOW) continue
    rows.push({ topic, correct, total, pct })
  }
  rows.sort((a, b) => a.pct - b.pct || b.total - a.total || a.topic.localeCompare(b.topic))
  return rows[0] || null
}

/**
 * The published note on a topic, or null. A note is "on" a topic when its
 * title — or its own `topic` field, where it has one — is that topic.
 * Slide lessons (no `noteFormat`) open on another route and are left out.
 */
export function findTopicNote(notes, topic) {
  if (!topicKey(topic) || !Array.isArray(notes)) return null
  const usable = notes.filter((n) => n && n.id && n.noteFormat)
  const hit = usable.find((n) => sameTopic(n.title, topic))
    || usable.find((n) => sameTopic(n.topic, topic))
  return hit ? { id: hit.id, title: String(hit.title || topic) } : null
}

/**
 * @param {object} input
 * @param {object} input.topicScores  the result's `topicScores`
 * @param {Array}  [input.notes]      published notes for the grade + subject
 * @param {object} [input.catalog]    `topicQuizIndex/catalog`
 * @param {string|number} input.grade
 * @param {string[]} input.subjects   every spelling held for the subject
 * @param {boolean} [input.unlocked]  premium
 * @returns {null | {topic, correct, total, pct, note, quiz}}
 */
export function buildUpNext({ topicScores, notes, catalog, grade, subjects, unlocked = false } = {}) {
  const weak = pickWeakTopic(topicScores)
  if (!weak) return null
  const note = findTopicNote(notes, weak.topic)
  // Take a quiz draws the same questions as the `/topics` quiz and saves the
  // score, so the topic this result called weak can be seen to improve.
  const found = catalog
    ? findTopicQuiz(catalog, { grade, subjects, topic: weak.topic, unlocked })
    : null
  const quiz = found && { ...found, path: practiceQuizPath({ subject: found.slug, topic: found.key }) }
  if (!note && !quiz) return null
  return { ...weak, note, quiz }
}
