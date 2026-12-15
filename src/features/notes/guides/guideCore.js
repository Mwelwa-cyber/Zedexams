/**
 * Pure helpers for the teacher Notes & Guides page (/teacher/notes-guides).
 *
 * No React and no Firebase here, so guideCore.spec.js can check every guide
 * and the topic ordering without mounting anything.
 */
import { TEACHER_GUIDES, HELD_GUIDES } from './teacherGuides.js'

/** The guide written for a learner note, matched on the note's seedKey. */
export function guideForNote(note, guides = TEACHER_GUIDES) {
  const key = note && typeof note.seedKey === 'string' ? note.seedKey : ''
  return (key && guides[key]) || null
}

/**
 * Held guides (teacherGuides.js) go with notes that are not in the reader
 * format, so no learner can open the note and it is not in Firestore. The
 * teacher page still lists them, from the bundle's first version of the
 * note, marked `learnerReady: false`.
 */
export const HELD_TOPIC_PREFIX = 'held:'

/** The guide for a topic on the teacher page: live, or held for a held topic. */
export function guideForTopic(note) {
  return note?.learnerReady === false ? guideForNote(note, HELD_GUIDES) : guideForNote(note)
}

/** True when `grade` has any held guide (so the page needs the held notes). */
export function gradeHasHeldGuides(grade, guides = HELD_GUIDES) {
  return Object.values(guides).some((g) => String(g.grade) === String(grade))
}

/**
 * The bundle notes a held guide goes with, in bundle order, as
 * { seedKey, title, subject, grade, blocks }: what
 * scripts/build-held-guide-notes.mjs writes to data/heldNotes.json.
 */
export function heldNotesFromBundle(seed, guides = HELD_GUIDES) {
  return (seed?.notes || [])
    .filter((n) => n && Object.prototype.hasOwnProperty.call(guides, n.seedKey))
    .map(({ seedKey, title, subject, grade, blocks }) => ({ seedKey, title, subject, grade, blocks }))
}

/**
 * The published notes for a grade plus a teacher-only topic for each held
 * guide of that grade. A held topic is left out when a published note with
 * the same seedKey is already listed (the note has been converted and its
 * guide released), so a topic never shows twice.
 */
export function withHeldTopics(publishedNotes, heldNotes, grade, guides = HELD_GUIDES) {
  const published = Array.isArray(publishedNotes) ? publishedNotes : []
  const listed = new Set(published.map((n) => n?.seedKey).filter(Boolean))
  const held = (Array.isArray(heldNotes) ? heldNotes : [])
    .filter((n) => n && String(n.grade) === String(grade) && guides[n.seedKey] && !listed.has(n.seedKey))
    .map((n) => ({ ...n, id: `${HELD_TOPIC_PREFIX}${n.seedKey}`, learnerReady: false }))
  return [...published, ...held]
}

/**
 * Sort key from a topic title such as "2.1 Diseases" → [2, 1]. Titles with
 * no leading number sort after the numbered ones, then by title.
 */
export function topicNumber(title) {
  const m = /^\s*(\d+)(?:\.(\d+))?/.exec(String(title || ''))
  if (!m) return [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]
  return [Number(m[1]), m[2] == null ? 0 : Number(m[2])]
}

export function compareTopics(a, b) {
  const [a1, a2] = topicNumber(a?.title)
  const [b1, b2] = topicNumber(b?.title)
  if (a1 !== b1) return a1 - b1
  if (a2 !== b2) return a2 - b2
  return String(a?.title || '').localeCompare(String(b?.title || ''))
}

/**
 * Published notes grouped by subject, each list in topic order, subjects in
 * alphabetical order: [{ subject, notes: [...] }].
 */
export function groupNotesBySubject(notes) {
  const bySubject = new Map()
  for (const note of Array.isArray(notes) ? notes : []) {
    const subject = String(note?.subject || '').trim() || 'Other'
    if (!bySubject.has(subject)) bySubject.set(subject, [])
    bySubject.get(subject).push(note)
  }
  return [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, list]) => ({ subject, notes: [...list].sort(compareTopics) }))
}

/** Total teaching time, e.g. 3 periods of 40 minutes. */
export function guideTiming(guide) {
  const periods = Array.isArray(guide?.periods) ? guide.periods.length : 0
  const minutes = Number(guide?.minutesPerPeriod) || 0
  return { periods, minutes }
}

const isText = (v) => typeof v === 'string' && v.trim().length > 0
const isTextList = (v) => Array.isArray(v) && v.length > 0 && v.every(isText)
const isPairList = (v, a, b) => Array.isArray(v) && v.length > 0 && v.every((x) => x && isText(x[a]) && isText(x[b]))

/**
 * Every problem with a guide's shape, as readable strings ([] when it is
 * whole). The page renders whatever is there, so a missing field would show
 * as an empty box rather than an error; this is what stops that shipping.
 */
export function validateGuide(guide, key) {
  const problems = []
  const at = (what) => `${key || guide?.noteKey || 'guide'}: ${what}`
  if (!guide || typeof guide !== 'object') return [at('not an object')]
  if (key != null && guide.noteKey !== key) problems.push(at(`noteKey "${guide.noteKey}" does not match its key`))
  for (const field of ['noteKey', 'title', 'grade', 'subject']) {
    if (!isText(guide[field])) problems.push(at(`${field} is missing`))
  }
  if (!(Number(guide.minutesPerPeriod) > 0)) problems.push(at('minutesPerPeriod is missing'))
  for (const field of ['outcomes', 'bigIdeas', 'keyWords', 'needs', 'examples']) {
    if (!isTextList(guide[field])) problems.push(at(`${field} needs at least one line`))
  }
  if (!isPairList(guide.mixups, 'wrong', 'right')) problems.push(at('mixups need a wrong and a right line each'))

  const periods = Array.isArray(guide.periods) ? guide.periods : []
  if (!periods.length) problems.push(at('has no periods'))
  periods.forEach((p, i) => {
    const pat = (what) => at(`period ${i + 1} ${what}`)
    if (!isText(p?.title)) problems.push(pat('has no title'))
    if (!isTextList(p?.background)) problems.push(pat('has no background'))
    if (!isTextList(p?.say)) problems.push(pat('has no "what to say"'))
    if (!isPairList(p?.ask, 'q', 'a')) problems.push(pat('needs questions with answers'))
    if (!Array.isArray(p?.steps) || !p.steps.length || !p.steps.every((s) => isText(s?.when) && isText(s?.what))) {
      problems.push(pat('needs lesson steps'))
    }
    if (!isText(p?.activity?.title) || !isPairList(p?.activity?.rows, 'q', 'a')) problems.push(pat('needs an activity with answers'))
    if (!isText(p?.exit?.q) || !isText(p?.exit?.a)) problems.push(pat('needs an exit question and answer'))
    for (const field of ['reteach', 'help', 'stretch']) {
      if (!isText(p?.[field])) problems.push(pat(`has no ${field}`))
    }
    if (p?.care != null && !isTextList(p.care)) problems.push(pat('care must be a list of lines'))
  })

  const answers = guide.answers || {}
  if (!Array.isArray(answers.quiz) || !answers.quiz.every((q) => /^[A-D]$/.test(q?.letter) && isText(q?.text))) {
    problems.push(at('quiz answers need a letter A to D and the answer text'))
  }
  for (const field of ['sectionChecks', 'quickChecks']) {
    if (answers[field] != null && !Array.isArray(answers[field])) problems.push(at(`${field} must be a list`))
  }
  return problems
}
