/**
 * zStudyHomeCore — the pure decisions behind the Z-Study Home (2026-12):
 * the greeting, the three numbers in the greeting card, Today's plan and the
 * "done overall" figure beside My subjects.
 *
 * Every number here is built from what the learner actually did. The mockup
 * lets a learner tick a plan row by hand; this does not, for the reason the
 * Study Plan's own checklist gives — a list that ticks itself regardless of
 * what was done is worse than none. A row is done when something of its kind
 * was finished today.
 *
 * Days are Lusaka days and weeks are ISO weeks starting Monday, through the
 * same `lusakaWeek` helpers the weekly leaderboards use, so "this week" here
 * and on every board means the same seven days.
 */
import { lusakaParts, lusakaDayString, weekIdFor } from '../../../shared/utils/lusakaWeek.js'

/** The three kinds of study Today's plan counts. */
export const PLAN_KINDS = Object.freeze(['note', 'quiz', 'paper'])

const toDate = (now) => (now instanceof Date ? now : new Date(Number(now) || Date.now()))

/** "Good morning" before 12:00, "Good afternoon" before 17:00, then "Good evening" — Lusaka time. */
export function greetingFor(now = new Date()) {
  const { hour } = lusakaParts(toDate(now))
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/**
 * Which kinds of study were done today (Lusaka day).
 * `marks` is `[{ kind: 'note' | 'quiz' | 'paper', at: ms }]`.
 */
export function doneToday(marks, now = new Date()) {
  const today = lusakaDayString(toDate(now))
  const out = { note: false, quiz: false, paper: false }
  for (const m of Array.isArray(marks) ? marks : []) {
    const at = Number(m?.at)
    if (!Number.isFinite(at) || at <= 0 || !PLAN_KINDS.includes(m.kind)) continue
    if (lusakaDayString(new Date(at)) === today) out[m.kind] = true
  }
  return out
}

/**
 * How many different days of THIS week (Monday to Sunday, Lusaka) have any
 * study in them. A mark from the future (a skewed device clock) does not count.
 */
export function studyDaysThisWeek(marks, now = new Date()) {
  const ref = toDate(now)
  const week = weekIdFor(ref)
  const days = new Set()
  for (const m of Array.isArray(marks) ? marks : []) {
    const at = Number(m?.at)
    if (!Number.isFinite(at) || at <= 0 || at > ref.getTime()) continue
    const day = lusakaDayString(new Date(at))
    if (weekIdFor(day) === week) days.add(day)
  }
  return days.size
}

const cleanTitle = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/**
 * Today's plan: three rows, always in this order — read, practise, past paper.
 *
 *   resume     the dashboard's learningResume (a note or lesson under way)
 *   startHere  the dashboard's startHere (the next unread topic), used when
 *              there is nothing to resume
 *   weakTopic  the learner's weakest topic from their quizzes, or null
 *   done       doneToday(...)
 *
 * Each row carries where its Start button goes. A row never names a topic it
 * has no link for: without a weak topic the practise row is a plain quiz.
 */
/**
 * Suggested minutes for each row (the Z-Study mockup's "20 min" and the
 * card's "65 min" total). A suggestion for planning the day, not a timer
 * and not a record: nothing measures how long a learner studied.
 */
export const PLAN_MINUTES = Object.freeze({ note: 20, quiz: 20, paper: 25 })

export function buildTodayPlan({ resume = null, startHere = null, weakTopic = null, done = {} } = {}) {
  const readTarget = resume && resume.kind !== 'quiz' && resume.id
    ? { title: cleanTitle(resume.title), subject: cleanTitle(resume.subjectLabel), to: resume.kind === 'lesson' ? `/lessons/${resume.id}` : `/notes/${resume.id}` }
    : startHere && startHere.id
      ? { title: cleanTitle(startHere.title), subject: cleanTitle(startHere.subjectLabel), to: `/notes/${startHere.id}` }
      : null

  const weakTitle = weakTopic && !weakTopic.untagged
    ? cleanTitle(weakTopic.displayTopic) || cleanTitle(weakTopic.topic)
    : null

  return [
    {
      key: 'note',
      mins: PLAN_MINUTES.note,
      title: readTarget?.subject || 'Read a note',
      detail: readTarget?.title ? `Read: ${readTarget.title}` : 'Any topic you are learning',
      done: Boolean(done.note),
      to: readTarget?.to || '/notes',
    },
    {
      key: 'quiz',
      mins: PLAN_MINUTES.quiz,
      title: weakTitle ? (cleanTitle(weakTopic.subjectLabel) || 'Practise') : 'Take a quiz',
      detail: weakTitle ? `Practise: ${weakTitle}` : 'Any subject, a few questions',
      done: Boolean(done.quiz),
      to: weakTitle ? '/study-plan' : '/quizzes',
    },
    {
      key: 'paper',
      mins: PLAN_MINUTES.paper,
      title: 'Past papers',
      detail: 'One past-paper section',
      done: Boolean(done.paper),
      to: '/papers',
    },
  ]
}

/** The plan's total suggested minutes ("65 min"). */
export function planMinutes(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((sum, r) => sum + (Number(r?.mins) || 0), 0)
}

/** `{ done, total }` for a plan. */
export function planProgress(rows) {
  const list = Array.isArray(rows) ? rows : []
  return { done: list.filter((r) => r && r.done).length, total: list.length }
}

/**
 * The share of the grade's topics done, across every subject that was
 * measured. Null until the learner has started at least one subject — "0%
 * done overall" on a first visit tells a child nothing they can use.
 * A subject the core declined to measure (`percent == null`: nothing
 * published, or an unreadable catalogue) is left out of both sides.
 */
export function overallPercent(subjects) {
  let done = 0
  let total = 0
  let started = false
  for (const s of Array.isArray(subjects) ? subjects : []) {
    if (!s || s.percent == null) continue
    const t = Number(s.total)
    const d = Number(s.done)
    if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(d)) continue
    total += t
    done += Math.min(Math.max(d, 0), t)
    if (s.started) started = true
  }
  if (!started || total === 0) return null
  return Math.round((done / total) * 100)
}
