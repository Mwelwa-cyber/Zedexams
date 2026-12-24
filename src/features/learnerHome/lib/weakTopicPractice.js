/**
 * weakTopicPractice — where "Practise" on a weak topic should take the learner.
 *
 * SINCE 2026-12 every Practise opens Take a quiz on the subject and topic
 * (`path`), because that quiz saves its score. The targets below still name
 * the note for a topic, and the quiz untagged questions came from.
 *
 * WHY THIS EXISTS. The Study Plan's Practise button used to know one
 * destination: the topic quiz from the nightly past-paper index. When that
 * index had nothing for the topic it fell back to the quiz library — the
 * generic "Pick a subject" screen — and the index is EMPTY until past-paper
 * questions are tagged by topic. So every Practise button, for every learner,
 * landed on the generic picker. The learner pressed "Practise Needlework" and
 * was asked which subject they wanted.
 *
 * A weak topic always came from somewhere: a quiz the learner actually sat.
 * So there is always something better than the picker. This module works out
 * the closest material for a weak topic, from what the dashboard has already
 * loaded (the grade's published quizzes and notes) — no extra reads:
 *
 *   1. `quiz`   — a published quiz ON this topic: its own `topic` field, or
 *                 its title, matches the topic (a note's "— Practice Quiz");
 *   2. `note`   — a published note whose title matches the topic;
 *   3. `retake` — the quiz the learner got these questions wrong in, newest
 *                 first, if it is still published;
 *   4. `subject` — the subject's own page, when nothing above exists.
 *
 * Which one a button uses is `practiceDestination`'s choice, in
 * features/learnerProgress/lib/progressCore.js.
 *
 * "General" is not a topic. `computeQuizScore` files every question with no
 * `topic` under that literal string, so it never matches a note or a quiz by
 * name; it goes straight to the quiz it came from. When that quiz's own doc
 * names a topic, that is shown in its place.
 *
 * Pure: no DOM, no React, no Firebase.
 */
import { bestTitleMatch } from '../../../config/gradeTermPlan.js'
import { subjectIdOf } from './subjectProgressCore.js'
import { noteHasReadableContent } from './learnerHomeCore.js'
import { normalizeSubject } from '../../../config/curriculum.js'
import { practiceQuizPath } from '../../../shared/utils/topicQuizLinks.js'

/** The bucket `computeQuizScore` uses for untagged questions. */
export const UNTAGGED_TOPIC = 'General'

/** Is this topic the untagged-questions bucket rather than a real topic? */
export function isUntaggedTopic(topic) {
  return String(topic ?? '').trim().toLowerCase() === UNTAGGED_TOPIC.toLowerCase()
}

const isPublished = (doc) => Boolean(doc) && doc.isPublished !== false

/**
 * Practice targets for one weak topic.
 *
 * @param {object} weak  a row from `extractWeakTopics` — `topic`, `subject`,
 *                       and `sources` (the quizzes it came from, newest first)
 * @param {object} catalogue
 * @param {Array|null} catalogue.quizzes  the grade's published quizzes; null
 *                                        when the read failed (unknown)
 * @param {Array} catalogue.notes         the grade's published notes
 * @returns {{
 *   subjectId: string|null,
 *   displayTopic: string,
 *   untagged: boolean,
 *   path: string,
 *   quiz: {id: string, title: string}|null,
 *   note: {id: string, title: string}|null,
 *   retake: {id: string, title: string, free?: true}|null,
 * }} `free`: anyone may open that quiz, premium or not.
 */
export function weakTopicPractice(weak, { quizzes = null, notes = [] } = {}) {
  const topic = String(weak?.topic ?? '').trim()
  const subjectId = subjectIdOf(weak?.subject) || subjectIdOf(weak?.subjectLabel)
  const untagged = isUntaggedTopic(topic)
  const sameSubject = (doc) => subjectId != null && subjectIdOf(doc?.subject) === subjectId

  const knownQuizzes = Array.isArray(quizzes) ? quizzes : null
  const subjectQuizzes = (knownQuizzes || [])
    .filter((q) => q?.id && isPublished(q) && sameSubject(q) && q.quizType !== 'daily_exam')
  const subjectNotes = (Array.isArray(notes) ? notes : [])
    .filter((n) => n?.id && isPublished(n) && sameSubject(n) && noteHasReadableContent(n))

  // The quiz the questions were missed in — newest first, still published.
  // With the catalogue unread we cannot tell, and the quiz runner handles an
  // unpublished id itself, so the newest source is offered as it is.
  let retake = null
  for (const s of Array.isArray(weak?.sources) ? weak.sources : []) {
    if (!s?.quizId) continue
    if (knownQuizzes) {
      const live = subjectQuizzes.find((q) => q.id === s.quizId)
        || knownQuizzes.find((q) => q?.id === s.quizId && isPublished(q) && q.quizType !== 'daily_exam')
      if (!live) continue
      retake = { id: live.id, title: live.title || s.title || 'Quiz' }
      if (live.isDemo === true) retake.free = true
    } else {
      retake = { id: s.quizId, title: s.title || 'Quiz' }
    }
    break
  }

  let quiz = null
  let note = null
  let displayTopic = topic
  if (untagged) {
    // The quiz doc's own topic is the only name these questions have.
    const source = retake && (knownQuizzes || []).find((q) => q?.id === retake.id)
    const own = String(source?.topic ?? '').trim()
    if (own && !isUntaggedTopic(own)) displayTopic = own
  } else if (topic) {
    quiz = bestTitleMatch(subjectQuizzes.filter((q) => q.topic), topic, (q) => q.topic)
      || bestTitleMatch(subjectQuizzes, topic, (q) => q.title)
    note = bestTitleMatch(subjectNotes, topic, (n) => n.title)
    quiz = quiz ? { id: quiz.id, title: quiz.title || topic } : null
    note = note ? { id: note.id, title: note.title || topic } : null
  }

  // Asked for by the topic's own name, never by a matched note's title: "Fractions"
  // matches the note "Addition of Fractions", which is a different, narrower
  // quiz. Untagged questions name no topic.
  const path = practiceQuizPath({
    subject: normalizeSubject(weak?.subject || weak?.subjectLabel || ''),
    topic: untagged ? '' : topic,
  })
  return { subjectId, displayTopic, untagged, path, quiz, note, retake }
}
