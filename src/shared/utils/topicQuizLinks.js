/**
 * Topic quiz links — find the topic quiz for a topic, and build its URL.
 *
 * The `/topics` hub lists what the nightly index found
 * (`topicQuizIndex/catalog`). Other learner screens hold a topic by NAME
 * ("Fractions", from a quiz result's `topicScores`) and want to send the
 * learner to ten questions on it. This module answers "is there a topic
 * quiz for that?" from the catalog, and nothing else.
 *
 * Pure: no DOM, no React, no Firebase. It sits below every feature because
 * two features read it (`features/papers` for the hub, `features/
 * learnerProgress` for the Study Plan).
 *
 * `topicKey` and `subjectSlug` MIRROR functions/topicQuiz/topicQuizIndexCore.js
 * (a Cloud Function cannot be imported from `src/`). `test:topic-quiz-links`
 * runs both copies over the same strings and fails if they disagree.
 *
 * The match is EXACT on the key. A near match ("Fraction" for "Fractions")
 * is not offered: sending a learner to practise a topic they were not told
 * about is worse than sending them to the quiz library.
 */

/** A learner without premium needs this many free questions for a quiz. */
export const MIN_FREE_FOR_TOPIC_QUIZ = 5

/** "Plants ", "plants" → "plants". Empty for a blank topic. */
export function topicKey(label) {
  return String(label ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 &'()-]/g, '')
    .trim()
    .replace(/ /g, '-')
    .slice(0, 80)
}

/** "Integrated Science" → "integrated-science". */
export function subjectSlug(subject) {
  return String(subject ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** "Grade 7", 7 → "7". Empty when there is no number. */
export function gradeKey(value) {
  const m = String(value ?? '').match(/\d+/)
  return m ? String(Number(m[0])) : ''
}

/** The /topics/... link for a topic. */
export function topicQuizPath({ grade, slug, key }) {
  return `/topics/${encodeURIComponent(String(grade))}/${encodeURIComponent(String(slug))}/${encodeURIComponent(String(key))}`
}

/** How many questions this learner's quiz can draw on. */
export function usableQuestionCount(topic, { unlocked = false } = {}) {
  if (!topic) return 0
  return Number(unlocked ? topic.count : topic.freeCount) || 0
}

/**
 * The topic quiz for a named topic, or null.
 *
 * @param {object} catalog   `topicQuizIndex/catalog`
 * @param {object} want
 * @param {string|number} want.grade     the learner's grade
 * @param {string[]} want.subjects       every spelling the caller holds for
 *                                       the subject (id, label); any may match
 * @param {string} want.topic            the topic's name
 * @param {boolean} [want.unlocked]      premium: the whole pool, not the free set
 * @returns {{path: string, label: string, usable: number} | null}
 */
export function findTopicQuiz(catalog, { grade, subjects, topic, unlocked = false } = {}) {
  const g = gradeKey(grade)
  const key = topicKey(topic)
  if (!g || !key) return null
  const slugs = new Set((Array.isArray(subjects) ? subjects : [subjects]).map(subjectSlug).filter(Boolean))
  if (!slugs.size) return null
  const gradeRow = (catalog?.grades || []).find((row) => gradeKey(row?.grade) === g)
  if (!gradeRow) return null
  for (const s of gradeRow.subjects || []) {
    if (!s || !slugs.has(s.slug)) continue
    const hit = (s.topics || []).find((t) => t && t.key === key)
    if (!hit) continue
    const usable = usableQuestionCount(hit, { unlocked })
    // A locked topic is not offered here. The hub shows it as "With premium";
    // a Practise button that opened a paywall would be a bait.
    if (!unlocked && usable < MIN_FREE_FOR_TOPIC_QUIZ) return null
    if (usable <= 0) return null
    return {
      path: topicQuizPath({ grade: gradeRow.grade, slug: s.slug, key: hit.key }),
      label: hit.label || String(topic),
      usable,
    }
  }
  return null
}

/**
 * The learner's quiz score on one catalog topic, or null when they have not
 * answered a question on it.
 *
 * `scores` are per-topic totals from their quiz results
 * ({ subject, subjectLabel, topic, correct, total }). A result names its
 * subject by id ("science") or by name ("Integrated Science"); either may
 * match the catalog's slug. The topic must match the catalog's key exactly,
 * the same rule `findTopicQuiz` uses, so a near-miss name never borrows
 * another topic's score.
 */
export function topicScore(scores, { slug, key } = {}) {
  if (!slug || !key) return null
  let correct = 0
  let total = 0
  for (const s of Array.isArray(scores) ? scores : []) {
    if (!s || topicKey(s.topic) !== key) continue
    const slugs = [subjectSlug(s.subject), subjectSlug(s.subjectLabel)]
    if (!slugs.includes(slug)) continue
    correct += Number(s.correct) || 0
    total += Number(s.total) || 0
  }
  return total > 0 ? Math.round((correct / total) * 100) : null
}

/** The subjects a grade has topic quizzes for, as the catalog lists them. */
export function subjectsForGrade(catalog, grade) {
  const g = gradeKey(grade)
  const row = (catalog?.grades || []).find((r) => gradeKey(r?.grade) === g)
  return (row?.subjects || []).filter((s) => s && s.slug && Array.isArray(s.topics) && s.topics.length)
}
