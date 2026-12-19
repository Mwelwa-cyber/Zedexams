/**
 * Z-Study "Take a quiz" — the pure half (2026-12).
 *
 * Built from the owner's Z-Study mockup ("Quiz", "QuizQuestion" and
 * "QuizResults", phone and computer, light and Night). Three steps:
 *
 *   1. pick a subject, a topic (with the learner's own score on it, weak
 *      ones marked "Needs work") and 5, 10 or 20 questions;
 *   2. answer: each answer locks at once, the right answer is shown in green,
 *      Z says if it was right, then Next — only forward, never back;
 *   3. the score, what to look at again and weak topics to practise.
 *
 * The questions are the topic quizzes' own (`topicQuizIndex`, see
 * `../topics/topicQuizCore.js`): past-paper questions tagged with a topic.
 * Nothing is written to the server, exactly as a topic quiz writes nothing.
 *
 * Pure: no React, no Firebase, no DOM. `test:take-quiz` runs it under node.
 */
import { MIN_FREE_FOR_TOPIC_QUIZ, subjectSlug, topicKey, usableQuestionCount, gradeKey } from '../../../shared/utils/topicQuizLinks.js'

/** The mockup's three lengths. */
export const QUESTION_COUNTS = Object.freeze([5, 10, 20])

/** A topic under this score is marked "Needs work" (the mockup's line). */
export const NEEDS_WORK_BELOW = 60

/** "about 12 min": the mockup reckons a little over a minute a question. */
export function minutesFor(count) {
  const n = Math.max(0, Math.round(Number(count) || 0))
  return Math.max(1, Math.round(n * 1.2))
}

/** The subjects a grade has topic quizzes for, as the catalog lists them. */
export function subjectsForGrade(catalog, grade) {
  const g = gradeKey(grade)
  const row = (catalog?.grades || []).find((r) => gradeKey(r?.grade) === g)
  return (row?.subjects || []).filter((s) => s && s.slug && Array.isArray(s.topics) && s.topics.length)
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

/**
 * The topic rows for step 2.
 *
 * A topic a learner without premium cannot make a quiz from is listed but
 * locked ("With premium"), as the /topics hub shows it, never hidden.
 */
export function topicRows(subject, { unlocked = false, scores = [] } = {}) {
  return (subject?.topics || [])
    .filter((t) => t && t.key)
    .map((t) => {
      const usable = usableQuestionCount(t, { unlocked })
      const locked = !unlocked && usable < MIN_FREE_FOR_TOPIC_QUIZ
      const score = topicScore(scores, { slug: subject.slug, key: t.key })
      return {
        key: t.key,
        label: t.label || t.key,
        usable,
        locked,
        score,
        needsWork: score != null && score < NEEDS_WORK_BELOW,
      }
    })
}

/** Which of 5, 10 and 20 a topic can fill. */
export function countChoices(usable) {
  const n = Math.max(0, Number(usable) || 0)
  return QUESTION_COUNTS.map((count) => ({
    count,
    enabled: n >= count,
    minutes: minutesFor(count),
  }))
}

/**
 * The count to start on: what the learner picked when the topic can fill it,
 * otherwise the longest of 10 and 5 it can. A topic with fewer than five
 * questions asks for all of them.
 */
export function pickCount(want, usable) {
  const n = Math.max(0, Number(usable) || 0)
  if (QUESTION_COUNTS.includes(want) && n >= want) return want
  if (n >= 10) return 10
  if (n >= 5) return 5
  return n
}

/** "10 questions on Fractions: dividing · about 12 min" */
export function startLine({ count, topicLabel } = {}) {
  const n = Math.max(0, Number(count) || 0)
  if (!n || !topicLabel) return ''
  return `${n} ${n === 1 ? 'question' : 'questions'} on ${topicLabel} · about ${minutesFor(n)} min`
}

/** The topic's score as the row shows it. */
export function scoreLabel(score) {
  return score == null ? 'Not tried yet' : `${score}%`
}

/**
 * What Z says after an answer (the mockup's speech bubble).
 *
 * Right: "Nice one!" / "You picked B, 1½. That is the right one."
 * Wrong: "Good try!" / "You picked C, ⅔. The right answer is B, 1½."
 * Nothing negative: a wrong answer is a good try, never "wrong".
 */
export function zSays({ correct, chosenLetter = '', chosenText = '', answerLetter = '', answerText = '' } = {}) {
  const picked = chosenLetter ? `You picked ${chosenLetter}${chosenText ? `, ${chosenText}` : ''}.` : ''
  if (correct) {
    return { title: 'Nice one!', message: [picked, 'That is the right one.'].filter(Boolean).join(' ') }
  }
  const right = answerLetter ? `The right answer is ${answerLetter}${answerText ? `, ${answerText}` : ''}.` : ''
  return { title: 'Good try!', message: [picked, right].filter(Boolean).join(' ') }
}

/** The heading over the score. */
export function resultHeading(percent, firstName = '') {
  const p = Number(percent) || 0
  const name = firstName ? `, ${firstName}` : ''
  if (p >= 70) return `Good work${name}!`
  if (p >= 50) return `Getting there${name}!`
  return `Keep going${name}!`
}

/** "7 right" and "3 to look at again" under the score. */
export function resultCounts(marked) {
  const total = Number(marked?.total) || 0
  const right = Number(marked?.right) || 0
  return { right, again: Math.max(0, total - right) }
}

/** The "/take-quiz?subject=…&topic=…" link that opens step 1 on one topic. */
export function takeQuizPath({ slug, key } = {}) {
  if (!slug) return '/take-quiz'
  const q = new URLSearchParams({ subject: slug })
  if (key) q.set('topic', key)
  return `/take-quiz?${q.toString()}`
}

/** Read the subject and topic a link asked for. */
export function readPreselect(search) {
  const q = new URLSearchParams(typeof search === 'string' ? search : '')
  return { slug: q.get('subject') || '', key: q.get('topic') || '' }
}

/**
 * "Practise weak topics" on the results: the learner's weakest topics that
 * have a quiz here, the one just taken left out, at most `limit`.
 *
 * `weakTopics` are the dashboard's rows ({ subject, subjectLabel, topic,
 * percent }), weakest first. A weak topic with no topic quiz is not offered:
 * a Practise button must lead to practice.
 */
export function weakTopicLinks(weakTopics, subjects, { exclude = null, unlocked = false, limit = 2 } = {}) {
  const out = []
  for (const w of Array.isArray(weakTopics) ? weakTopics : []) {
    if (out.length >= limit) break
    const key = topicKey(w?.topic)
    if (!key) continue
    const slugs = [subjectSlug(w.subject), subjectSlug(w.subjectLabel)]
    const subject = (subjects || []).find((s) => slugs.includes(s.slug))
    if (!subject) continue
    const topic = subject.topics.find((t) => t.key === key)
    if (!topic) continue
    if (exclude && exclude.slug === subject.slug && exclude.key === key) continue
    if (!unlocked && usableQuestionCount(topic, { unlocked }) < MIN_FREE_FOR_TOPIC_QUIZ) continue
    if (out.some((o) => o.slug === subject.slug && o.key === key)) continue
    out.push({
      slug: subject.slug,
      key,
      label: topic.label || w.topic,
      subject: subject.subject || w.subjectLabel || '',
      percent: Math.round(Number(w.percent) || 0),
      to: takeQuizPath({ slug: subject.slug, key }),
    })
  }
  return out
}
