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
 * draws on them; one with none draws on the topic's own practice quiz when
 * this learner may open it; failing both, it draws MIXED questions from the
 * subject's past papers, and the screen says so. A finished run is saved as
 * a quiz result (`resultPayload` below), so a topic's score reaches
 * My progress; a mixed run counts for no topic.
 *
 * Pure: no React, no Firebase, no DOM. `test:take-quiz` runs it under node.
 */
import { MIN_FREE_FOR_TOPIC_QUIZ, NEEDS_WORK_BELOW, bareTopic, subjectSlug, topicKey, topicScore, subjectsForGrade, usableQuestionCount } from '../../../shared/utils/topicQuizLinks.js'
import { noteTopicLabel } from '../../../shared/utils/notesTopics.js'

/** The mockup's three lengths. */
export const QUESTION_COUNTS = Object.freeze([5, 10, 20])

/**
 * What a mixed topic offers: enough for the longest run. The real count is
 * only known once the papers are read, and the run takes what it finds.
 */
export const MIXED_POOL = 20

/** "Mix of everything": the first row, one tap from Start. */
export const MIX_KEY = 'mix-of-everything'

/**
 * The row that asks for questions on any topic, drawn from the subject's past
 * papers like every mixed run. Not a topic, so it has no score and no note.
 */
export function mixRow() {
  return {
    key: MIX_KEY, label: 'Mix of everything', usable: MIXED_POOL, everything: true,
    mixed: true, locked: false, practiceQuizId: null, noteId: null, score: null, needsWork: false,
  }
}

/** A practice quiz with fewer questions than the shortest run is not used. */
export const MIN_PRACTICE_QUESTIONS = 5

/** How many topics show before "Show all", and how many weak ones lead them. */
export const TOPICS_SHOWN = 6
export const WEAK_SHOWN = 3

/**
 * The subject's practice quizzes by topic key: Map(key → { id, count }).
 *
 * A practice quiz is titled after its note, "1.3 Intensive Reading — Practice
 * Quiz", and the match is exact on the topic's key. Without premium only a
 * quiz marked `isDemo` counts, the same rule the quiz library uses. Of two on
 * one topic, the first wins (the list comes newest first).
 */
export function practiceQuizzesByTopic(quizzes, { slug, unlocked = false, slugOf = subjectSlug } = {}) {
  const out = new Map()
  for (const q of Array.isArray(quizzes) ? quizzes : []) {
    if (!q?.id || q.isPublished === false || q.quizType === 'daily_exam') continue
    if (!unlocked && q.isDemo !== true) continue
    if (slugOf(q.subject) !== slug) continue
    const count = Number(q.questionCount) || 0
    if (count < MIN_PRACTICE_QUESTIONS) continue
    const title = String(q.title ?? '').replace(/\s*[—–-]\s*practice quiz\s*$/i, '')
    for (const name of [title, q.topic]) {
      const key = topicKey(noteTopicLabel(name))
      if (key && !out.has(key)) out.set(key, { id: String(q.id), count })
    }
  }
  return out
}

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
export function topicRows(subject, { unlocked = false, scores = [], practice = null } = {}) {
  return (subject?.topics || [])
    .filter((t) => t && t.key)
    .map((t) => {
      const tagged = usableQuestionCount(t, { unlocked })
      const taggedLocked = !unlocked && tagged < MIN_FREE_FOR_TOPIC_QUIZ
      const short = tagged <= 0 || taggedLocked
      const quiz = short ? practice?.get?.(t.key) || null : null
      // A topic from the notes with too few tagged questions for this learner
      // is never locked: with no quiz of its own it draws mixed questions from
      // the subject's papers.
      const mixed = !quiz && Boolean(t.noteId) && short
      const usable = quiz ? quiz.count : mixed ? MIXED_POOL : tagged
      const locked = quiz || mixed ? false : taggedLocked
      const score = topicScore(scores, { slug: subject.slug, key: t.key })
      return {
        key: t.key,
        label: t.label || t.key,
        usable,
        locked,
        mixed,
        practiceQuizId: quiz?.id || null,
        noteId: t.noteId || null,
        score,
        needsWork: score != null && score < NEEDS_WORK_BELOW,
      }
    })
}

/**
 * The rows as step 2 shows them: up to three weak topics first (lowest score
 * first), then the rest in order, only the first few until "Show all".
 *
 * `hidden` is how many are behind the button. A picked topic is never hidden:
 * a link can open the page on one far down the list.
 */
export function splitTopicRows(rows, { showAll = false, picked = '' } = {}) {
  const list = Array.isArray(rows) ? rows : []
  const weak = list
    .filter((r) => r.needsWork && !r.locked)
    .sort((a, b) => a.score - b.score)
    .slice(0, WEAK_SHOWN)
  const rest = list.filter((r) => !weak.includes(r))
  // One or two more is not worth a button.
  const cut = !showAll && rest.length > TOPICS_SHOWN + 2
    && !rest.slice(TOPICS_SHOWN).some((r) => r.key === picked)
  return { weak, rest: cut ? rest.slice(0, TOPICS_SHOWN) : rest, hidden: cut ? rest.length - TOPICS_SHOWN : 0 }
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

/**
 * "10 questions on Fractions: dividing · about 12 min", or for a mixed run
 * "10 mixed Mathematics questions · about 12 min".
 */
export function startLine({ count, topicLabel, mixedSubject = '' } = {}) {
  const n = Math.max(0, Number(count) || 0)
  if (!n || !topicLabel) return ''
  if (mixedSubject) return `${n} mixed ${mixedSubject} questions · about ${minutesFor(n)} min`
  return `${n} ${n === 1 ? 'question' : 'questions'} on ${topicLabel} · about ${minutesFor(n)} min`
}

/**
 * The topic's score as the row shows it. "Not tried yet" only once the
 * learner's scores are in: blank while they load, a dash when they did not.
 */
export function scoreLabel(score, state = 'ready') {
  if (score != null) return `${score}%`
  if (state === 'loading') return ''
  return state === 'failed' ? '—' : 'Not tried yet'
}

/** An option's words before the full stop Z puts after them. */
function plainEnd(text) {
  return String(text ?? '').trim().replace(/([^.])\.$/, '$1')
}

/**
 * What Z says after an answer (the mockup's speech bubble).
 *
 * Right: "Nice one!" / "You picked B, 1½. That is the right one."
 * Not right: "Good try!" / "You picked C, ⅔." The right answer is the green
 * line under it, so it is not said here as well.
 * Nothing negative: a wrong answer is a good try, never "wrong".
 */
export function zSays({ correct, chosenLetter = '', chosenText = '' } = {}) {
  const words = plainEnd(chosenText)
  const picked = chosenLetter ? `You picked ${chosenLetter}${words ? `, ${words}` : ''}.` : ''
  if (correct) {
    return { title: 'Nice one!', message: [picked, 'That is the right one.'].filter(Boolean).join(' ') }
  }
  return { title: 'Good try!', message: picked }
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
    // "1.3 Intensive Reading" from a note's quiz is the topic "Intensive Reading".
    const key = topicKey(bareTopic(w?.topic))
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
  return `Mixed questions from ${name} past papers. They cover many topics.`
}

/** What a finished run was, under the score: "4 of 5 on Fractions". */
export function resultLine({ marked, topicLabel = '', mixed = false, subjectName = '' } = {}) {
  const score = `${Number(marked?.right) || 0} of ${Number(marked?.total) || 0}`
  if (mixed) return `${score} · Mixed questions from ${subjectName || 'past papers'}`
  return topicLabel ? `${score} on ${topicLabel}` : score
}

/** A mixed run is not a score on the topic, and the result says so. */
export function mixedResultNote(topicLabel) {
  return topicLabel
    ? `These questions were on many topics, so this is not your score for ${topicLabel}.`
    : 'These questions were on many topics. This will not change your topic scores.'
}

/** Under this, the next step is reading about it. At or over it, another quiz. */
export const READ_FIRST_BELOW = 70

/**
 * What to offer at the end, best first: at most three of 'read' (the topic's
 * note), 'again' (the same topic), 'other' (pick another quiz).
 *
 * 'again' never promises new questions: a topic's questions are the same pool.
 */
export function resultChoices({ percent, hasNote = false, mixed = false } = {}) {
  const read = hasNote ? ['read'] : []
  // A mixed run that stood in for a topic is not that topic, so no "again".
  if (Number(percent) < READ_FIRST_BELOW) return [...read, ...(mixed ? [] : ['again']), 'other']
  return ['other', ...(mixed ? [] : ['again']), ...read]
}

/**
 * The subject and number picked last time, kept on this phone.
 * Anything unreadable is simply "nothing remembered".
 */
export const LAST_PICK_KEY = 'zs:tq:last'
export function readLastPick(raw) {
  try {
    const v = JSON.parse(raw || 'null')
    return {
      slug: typeof v?.slug === 'string' ? v.slug : '',
      count: QUESTION_COUNTS.includes(v?.count) ? v.count : null,
    }
  } catch {
    return { slug: '', count: null }
  }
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
 * Does the question need a text the quiz does not show? A note's quiz can ask
 * about the passage or map in the note ("In the passage, how far…", explained
 * by "Paragraph 1 says…"), which makes no sense away from it.
 */
const NEEDS_TEXT = /\b(in|to|for|by) the passage\b|\bthe passage says\b|\bparagraph \d|\bon the map of\b/i
// "On the line graph, which day was the warmest?" with no graph on the screen.
const NEEDS_FIGURE = /\b(?:on|in|from) the (?:(?:line|bar|pie|circle) )?(?:graph|chart|diagram|picture)\b/i
export function needsMissingText(q) {
  if (!q || q.imageUrl) return false
  if (typeof q.text === 'string' && NEEDS_FIGURE.test(q.text) && !q.images?.length && !q.diagram) return true
  return [q.text, q.explanation].some((t) => typeof t === 'string' && NEEDS_TEXT.test(t))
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
