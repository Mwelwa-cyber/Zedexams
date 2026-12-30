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
import { practiceQuizPath } from '../../../shared/utils/topicQuizLinks.js'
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
 * The Daily Quiz, game rounds and Focus room sessions a learner finished, from
 * `learnerStats.processedAttempts` (already loaded: no extra read). They count
 * as days studied and as things finished, and never tick Today's plan: none of
 * them is a note read, a quiz taken or a past-paper section.
 *
 * Notes, quizzes and papers are on that list too and are left out here,
 * because their own records already count them. The list holds only what earned
 * XP, so work past the day's XP cap is not on it.
 */
const EXTRA_MARK_KINDS = ['daily_quiz', 'game', 'focus']
export function otherStudyMarks(processedAttempts) {
  const out = []
  for (const p of Array.isArray(processedAttempts) ? processedAttempts : []) {
    const kind = String(p?.attemptId ?? '').split(':')[0]
    const at = Number(p?.recordedAt)
    if (EXTRA_MARK_KINDS.includes(kind) && Number.isFinite(at) && at > 0) out.push({ kind, at })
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
 * Today's plan: three rows — read, practise, past paper — each picked from
 * what this learner did, with a `why` line that says what it was picked from.
 *
 *   resume      the dashboard's learningResume (a note or lesson under way)
 *   startHere   the dashboard's startHere (the next unread topic), used when
 *               there is nothing to resume
 *   weakTopic   the learner's weakest topic from their quizzes, or null:
 *               `{ topic, displayTopic, subjectLabel, subjectId, percent, total, untagged, path }`
 *   strongTopic their strongest topic, or null: `{ topic, subjectLabel, subjectId, percent }`
 *   slots       today's slots from My timetable, each `{ subject, when,
 *               startLabel }` (`when` from slotsForToday; `startLabel` is
 *               the slot's 24-hour start time)
 *   done        doneToday(...)
 *   now         the clock. Without it the plan keeps its daytime lengths and
 *               its fixed order, so a call with no clock stays deterministic.
 *
 * The keys stay 'note', 'quiz', 'paper' whatever the order, because ticking,
 * analytics and the Android widget all go by key.
 *
 * Order: a row whose subject has a timetable slot on now or next comes first.
 * Otherwise read, practise, paper. A row never names a topic it has no link
 * for: without a weak topic the practise row is a plain quiz. A `why` is only
 * written from something the learner did; with nothing known it is null.
 * `picked` is true when the row came from the learner's own work (`first`: from
 * nothing yet, a first topic to begin with), which is what `planNote` says.
 */
/**
 * Suggested minutes for each row (the Z-Study mockup's "20 min" and what
 * is left of the card's 65). A suggestion for planning the day, not a timer
 * and not a record: nothing measures how long a learner studied.
 */
export const PLAN_MINUTES = Object.freeze({ note: 20, quiz: 20, paper: 25 })

/** From this Lusaka hour the plan suggests shorter rows. */
export const EVENING_FROM_HOUR = 19
export const EVENING_PLAN_MINUTES = Object.freeze({ note: 15, quiz: 10, paper: 10 })

/** True from EVENING_FROM_HOUR until the end of the Lusaka day. Null clock: false. */
export function isPlanEvening(now) {
  if (now == null) return false
  return lusakaParts(toDate(now)).hour >= EVENING_FROM_HOUR
}

const DAY_MS = 24 * 60 * 60 * 1000

/** "today", "yesterday", "3 days ago" on the Lusaka calendar, or null. */
function daysAgoPhrase(at, now) {
  const ms = Number(at)
  if (!Number.isFinite(ms) || ms <= 0 || now == null) return null
  const ref = toDate(now)
  if (ms > ref.getTime()) return null
  const diff = Math.round((Date.parse(lusakaDayString(ref)) - Date.parse(lusakaDayString(new Date(ms)))) / DAY_MS)
  // Older than a month is no longer a thread worth dating.
  if (diff > 30) return null
  if (diff <= 0) return 'today'
  if (diff === 1) return 'yesterday'
  return `${diff} days ago`
}

const pct = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), 100)) : null
}

function readWhy(resume, startHere, now) {
  if (resume && resume.kind !== 'quiz' && resume.id) {
    const p = pct(resume.percent)
    const when = daysAgoPhrase(resume.openedAt, now)
    if (p != null && p > 0 && when) return `You’re ${p}% through it, last opened ${when}.`
    if (p != null && p > 0) return `You’re ${p}% through it.`
    return when ? `You opened it ${when}.` : null
  }
  if (startHere && startHere.id) {
    const subject = cleanTitle(startHere.subjectLabel)
    if (!subject) return null
    return startHere.reason === 'next'
      ? `The next topic you haven’t read in ${subject}.`
      : `A first topic to start ${subject}.`
  }
  return null
}

/** The weakest topic's score, said kindly: the number is true, the word is not "weakest". */
function practiseWhy(weakTopic) {
  if (!weakTopic || weakTopic.untagged) return null
  const p = pct(weakTopic.percent)
  if (p == null) return null
  return p === 0
    ? 'No marks yet. Let’s get your first!'
    : `${p}% in your quizzes so far. Let’s bring it up!`
}

function paperWhy(strongTopic) {
  const topic = strongTopic && cleanTitle(strongTopic.topic)
  const p = strongTopic ? pct(strongTopic.percent) : null
  if (!topic || p == null) return null
  return `You’re strong in ${topic} (${p}%), so a past-paper section is a good test.`
}

/** The slot that is on now, else the next one today, or null. */
function activeSlot(slots) {
  const list = Array.isArray(slots) ? slots : []
  return list.find((s) => s && s.when === 'now' && s.subject)
    || list.find((s) => s && s.when === 'next' && s.subject)
    || null
}

export function buildTodayPlan({
  resume = null, startHere = null, weakTopic = null, strongTopic = null,
  slots = null, done = {}, now = null,
} = {}) {
  const readTarget = resume && resume.kind !== 'quiz' && resume.id
    ? { title: cleanTitle(resume.title), subject: cleanTitle(resume.subjectLabel), subjectId: resume.subject || null, to: resume.kind === 'lesson' ? `/lessons/${resume.id}` : `/notes/${resume.id}` }
    : startHere && startHere.id
      ? { title: cleanTitle(startHere.title), subject: cleanTitle(startHere.subjectLabel), subjectId: startHere.subjectId || null, to: `/notes/${startHere.id}` }
      : null

  const weakTitle = weakTopic && !weakTopic.untagged
    ? cleanTitle(weakTopic.displayTopic) || cleanTitle(weakTopic.topic)
    : null

  const mins = isPlanEvening(now) ? EVENING_PLAN_MINUTES : PLAN_MINUTES
  const noteWhy = readWhy(resume, startHere, now)
  const resuming = Boolean(resume && resume.kind !== 'quiz' && resume.id)
  const firstTopic = !resuming && Boolean(startHere?.id) && startHere.reason !== 'next'
  const quizWhy = weakTitle ? practiseWhy(weakTopic) : null
  const strongWhy = paperWhy(strongTopic)

  const rows = [
    {
      key: 'note',
      mins: mins.note,
      title: readTarget?.subject || 'Read a note',
      detail: readTarget?.title ? `Read: ${readTarget.title}` : 'Any topic you are learning',
      why: noteWhy,
      picked: Boolean(noteWhy) && !firstTopic,
      first: firstTopic,
      subjectId: readTarget?.subjectId || null,
      done: Boolean(done.note),
      to: readTarget?.to || '/notes',
    },
    {
      key: 'quiz',
      mins: mins.quiz,
      title: weakTitle ? (cleanTitle(weakTopic.subjectLabel) || 'Practise') : 'Take a quiz',
      detail: weakTitle ? `Practise: ${weakTitle}` : 'Any subject, a few questions',
      why: quizWhy,
      picked: Boolean(quizWhy),
      subjectId: weakTitle ? (weakTopic.subjectId || null) : null,
      done: Boolean(done.quiz),
      // Take a quiz on that topic: it saves the score the row is quoting.
      to: weakTitle
        ? (weakTopic.path || practiceQuizPath({ subject: weakTopic.subjectLabel, topic: weakTitle }))
        : '/take-quiz',
    },
    {
      key: 'paper',
      mins: mins.paper,
      title: 'Past papers',
      detail: 'One past-paper section',
      why: strongWhy,
      picked: Boolean(strongWhy),
      subjectId: null,
      done: Boolean(done.paper),
      to: '/papers',
    },
  ]

  // A slot on now or next pulls its subject's row to the top.
  const slot = activeSlot(slots)
  if (slot) {
    const idx = rows.findIndex((r) => r.subjectId && r.subjectId === slot.subject)
    if (idx >= 0) {
      const row = rows[idx]
      const when = slot.when === 'now'
        ? 'Your timetable has this subject now.'
        : (slot.startLabel ? `Your timetable has this subject at ${slot.startLabel}.` : 'Your timetable has this subject next.')
      row.why = row.why ? `${row.why} ${when}` : when
      row.fromSlot = true
      rows.splice(idx, 1)
      rows.unshift(row)
    }
  }
  return rows
}

/**
 * The line under the plan's heading: what the plan was picked from, and why
 * it is shorter in the evening. Null when neither applies. "From what you've
 * studied" is said only when a row really was; a learner with nothing recorded
 * yet is told this is a place to start.
 */
export function planNote(rows, now = null) {
  const list = Array.isArray(rows) ? rows : []
  const lines = []
  if (list.some((r) => r && r.picked)) lines.push('Picked for you from what you’ve studied.')
  else if (list.some((r) => r && r.first)) lines.push('A good place to start.')
  if (isPlanEvening(now)) lines.push('It’s shorter tonight because it’s late.')
  return lines.length ? lines.join(' ') : null
}

/** The plan's total suggested minutes. */
export function planMinutes(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((sum, r) => sum + (Number(r?.mins) || 0), 0)
}

/** The suggested minutes of the rows not done yet (the card's "45 min left"). */
export function planMinutesLeft(rows) {
  return planMinutes((Array.isArray(rows) ? rows : []).filter((r) => r && !r.done))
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
