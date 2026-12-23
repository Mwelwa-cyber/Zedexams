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
 * The topics are the grade's notes merged with the topic-quiz catalog
 * (`shared/utils/notesTopics.js`, 2026-12-20). A topic with tagged
 * past-paper questions (`topicQuizIndex`, see `../topics/topicQuizCore.js`)
 * draws on them; a topic with none yet draws MIXED questions from the
 * subject's past papers, and the screen says so. A finished run is saved as
 * a quiz result (`resultPayload` below), so a topic's score reaches
 * My progress; a mixed run counts for no topic.
 *
 * Pure: no React, no Firebase, no DOM. `test:take-quiz` runs it under node.
 */
import { MIN_FREE_FOR_TOPIC_QUIZ, subjectSlug, topicKey, topicScore, subjectsForGrade, usableQuestionCount } from '../../../shared/utils/topicQuizLinks.js'

/** The mockup's three lengths. */
export const QUESTION_COUNTS = Object.freeze([5, 10, 20])

/** A topic under this score is marked "Needs work" (the mockup's line). */
export const NEEDS_WORK_BELOW = 60

/**
 * What a mixed topic offers: enough for the longest run. The real count is
 * only known once the papers are read, and the run takes what it finds.
 */
export const MIXED_POOL = 20

/** "about 12 min": the mockup reckons a little over a minute a question. */
export function minutesFor(count) {
  const n = Math.max(0, Math.round(Number(count) || 0))
  return Math.max(1, Math.round(n * 1.2))
}

// A grade's subjects and the learner's score on one catalog topic live
// beside the other topic-key rules, because study goals
// (features/learnerProgress) read them too.
export { topicScore, subjectsForGrade }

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
      const tagged = usableQuestionCount(t, { unlocked })
      const taggedLocked = !unlocked && tagged < MIN_FREE_FOR_TOPIC_QUIZ
      // A topic from the notes with too few tagged questions for this learner
      // is never locked: it draws mixed questions from the subject's papers.
      const mixed = Boolean(t.noteId) && (tagged <= 0 || taggedLocked)
      const usable = mixed ? MIXED_POOL : tagged
      const locked = mixed ? false : taggedLocked
      const score = topicScore(scores, { slug: subject.slug, key: t.key })
      return {
        key: t.key,
        label: t.label || t.key,
        usable,
        locked,
        mixed,
        noteId: t.noteId || null,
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
  // A link may name the subject and topic in words ("Integrated Science"); a
  // slug or key goes through these unchanged.
  return { slug: subjectSlug(q.get('subject')), key: topicKey(q.get('topic')) }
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
    if (!topic.noteId && !unlocked && usableQuestionCount(topic, { unlocked }) < MIN_FREE_FOR_TOPIC_QUIZ) continue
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

/** The honest line over a mixed run's setup and questions. */
export function mixedLine(subjectName) {
  const name = String(subjectName || '').trim() || 'this subject'
  return `Mixed questions from ${name} past papers. Questions on this topic are being added.`
}

// ── Mixed questions: which past-paper questions can be served alone ─────
//
// A port of the topic index's own rule (functions/topicQuiz/
// topicQuizIndexCore.js `topicEligibility`) without its "has a topic" step:
// multiple choice with a key, not flagged for review, and able to stand on
// its own. A question that leans on a passage, a shared instruction, a
// scanned tick page or sub-parts is left out.

const MIN_OPTIONS = 2
const MAX_OPTIONS = 6
const CONTEXT_FIELDS = ['passage', 'sharedInstruction', 'diagramText', 'passageJSON', 'sharedInstructionJSON']

function hasContent(value) {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return false
    if (trimmed.startsWith('{')) {
      try { return hasContent(JSON.parse(trimmed)) } catch { return true }
    }
    if (/<img\b/i.test(trimmed)) return true
    let text = trimmed
    let previous
    do {
      previous = text
      text = text.replace(/<[^>]*>/g, '')
    } while (text !== previous)
    return text.replace(/&nbsp;/g, ' ').trim().length > 0
  }
  if (typeof value === 'object') {
    if (typeof value.text === 'string' && value.text.trim()) return true
    if (value.type === 'image' || value.type === 'math' || value.type === 'inlineMath') return true
    if (Array.isArray(value.content)) return value.content.some(hasContent)
    return false
  }
  return Boolean(value)
}

/** Can this past-paper question be asked on its own in a mixed run? */
export function mixedEligible(q) {
  if (!q || typeof q !== 'object') return false
  if (String(q.type || 'mcq') !== 'mcq') return false
  if (q.requiresReview === true) return false
  const stem = q.textJSON && hasContent(q.textJSON) ? q.textJSON : (q.text ?? '')
  if (!hasContent(stem)) return false
  const options = Array.isArray(q.options) ? q.options : []
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) return false
  const key = Number(q.correctAnswer)
  if (q.correctAnswer === '' || q.correctAnswer == null || !Number.isInteger(key) || key < 0 || key >= options.length) return false
  if (q.passageId || q.tickPage) return false
  if (Array.isArray(q.subParts) && q.subParts.length) return false
  return !CONTEXT_FIELDS.some((f) => hasContent(q[f]))
}

/**
 * The published papers a mixed run may draw on: the grade's, the subject's,
 * with a quiz attached. `slugOf(paperSubject)` turns a paper's subject id
 * ("science") into the topic list's slug ("integrated-science").
 */
export function mixedPapers(indexPapers, { grade, slug, slugOf = subjectSlug } = {}) {
  const g = String(grade ?? '').match(/\d+/)?.[0]
  if (!g || !slug) return []
  return (Array.isArray(indexPapers) ? indexPapers : [])
    .filter((p) => p && p.id && p.quizId)
    .filter((p) => !p.quizStatus || p.quizStatus === 'attached')
    .filter((p) => String(p.grade ?? '').match(/\d+/)?.[0] === g)
    .filter((p) => slugOf(p.subject) === slug)
}

/** "2019 past paper", for the line over a question. */
export function paperSourceLabel(paper) {
  const year = Number(paper?.year)
  const bits = []
  if (Number.isInteger(year) && year > 1900) bits.push(String(year))
  if (paper?.specimen) bits.push('specimen')
  bits.push('past paper')
  return bits.join(' ')
}

/**
 * The result a finished run saves, through the same `saveResult` every quiz
 * uses, so it counts for the streak, the XP, the week and My progress.
 *
 * A topic run files its marks under the topic (`topicScores`), which is how
 * My progress reads a topic's score. A mixed run files none: its questions
 * are not on the topic. No `quizId`: there is no quiz to open again, and
 * My progress offers a quiz to retake only when a result names one.
 */
export function resultPayload({ uid, grade, subjectName, topicLabel, mixed, marked } = {}) {
  const total = Math.max(0, Number(marked?.total) || 0)
  const right = Math.min(total, Math.max(0, Number(marked?.right) || 0))
  if (!uid || !total) return null
  const percentage = Math.round((right / total) * 100)
  const out = {
    userId: uid,
    quizType: 'topic_quiz',
    quizTitle: mixed ? `Mixed ${subjectName || ''} questions`.replace(/\s+/g, ' ').trim() : `Take a quiz: ${topicLabel}`,
    subject: String(subjectName || '').slice(0, 80) || 'General',
    grade: /^[4-7]$/.test(String(grade ?? '')) ? String(grade) : null,
    score: right,
    totalMarks: total,
    percentage,
    topicScores: {},
  }
  if (!mixed && topicLabel) out.topicScores[String(topicLabel).slice(0, 80)] = { correct: right, total }
  if (out.grade == null) delete out.grade
  return out
}
