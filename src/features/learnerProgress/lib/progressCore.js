/**
 * progressCore — the numbers behind My Progress and the Study Plan.
 *
 * Pure: no DOM, no React, no Firebase. Everything here is derived from
 * data the learner dashboard already loads (subject completion, quiz
 * results, note progress, the learner's streak).
 *
 * ONE RULE RUNS THROUGH ALL OF IT: nothing is displayed that is not
 * measured. The prototype's progress screen shows "3h 20m this week" and
 * a chart captioned "Minutes learned each day", and the app has no time
 * tracking whatsoever — no session timer, no duration on any result or
 * note-progress document. Rendering those would mean inventing a number
 * and putting it in front of a child as fact. The chart plots what IS
 * recorded — how many things they finished each day — and is captioned
 * as that.
 */

import { normalizeSubject } from '../../../config/curriculum.js'
import { lusakaDayString, lusakaParts, shiftDayKey } from '../../../shared/utils/lusakaWeek.js'
import { practiceQuizPath } from '../../../shared/utils/topicQuizLinks.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** Firestore Timestamp | {seconds} | ms | date-ish → epoch ms, or null. */
export function toMillis(v) {
  if (!v) return null
  if (typeof v.toMillis === 'function') return v.toMillis()
  if (typeof v.seconds === 'number') return v.seconds * 1000
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const t = new Date(v).getTime()
  return Number.isFinite(t) ? t : null
}

/**
 * Exam readiness: how much of the term's material this learner has
 * actually covered, averaged across the subjects they take.
 *
 * Deliberately the mean of the SAME per-subject percentages the subject
 * rows already show, rather than a new formula. A headline number that
 * disagrees with the list directly beneath it is worse than no headline
 * at all — and a second formula is a second thing to drift.
 *
 * Returns null when there is nothing to average. The screen then says so
 * instead of printing a confident 0%.
 */
export function examReadiness(subjects) {
  const rows = (Array.isArray(subjects) ? subjects : [])
    .filter((s) => s && Number.isFinite(Number(s.percent)))
  if (rows.length === 0) return null
  const total = rows.reduce((sum, s) => sum + Math.max(0, Math.min(100, Number(s.percent))), 0)
  return Math.round(total / rows.length)
}

/**
 * The last seven days, oldest → newest, each with what the learner
 * finished that day.
 *
 * `now` is injected so this is testable without freezing the clock, and
 * days are bucketed by LOCAL midnight — a learner in Lusaka who studies
 * at 21:00 must see that on today's bar, not tomorrow's.
 */
export function weeklyActivity(events, now = Date.now()) {
  const days = []
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(start.getTime() - i * DAY_MS)
    days.push({
      key: d.toISOString().slice(0, 10),
      // Single letter, Mon–Sun, as the prototype labels them.
      letter: 'SMTWTFS'[d.getDay()],
      at: d.getTime(),
      count: 0,
      isToday: i === 0,
    })
  }
  const first = days[0].at
  for (const e of Array.isArray(events) ? events : []) {
    const t = toMillis(e && (e.completedAt || e.createdAt || e.updatedAt || e.at))
    if (t == null || t < first) continue
    const d = new Date(t)
    d.setHours(0, 0, 0, 0)
    const hit = days.find((x) => x.at === d.getTime())
    if (hit) hit.count += 1
  }
  const peak = days.reduce((m, d) => Math.max(m, d.count), 0)
  // Heights are relative to the busiest day, so a quiet week still reads
  // as a shape rather than seven flat stubs. A day with nothing stays at
  // zero — it is not given a token sliver it did not earn.
  return days.map((d) => ({
    ...d,
    percent: peak > 0 && d.count > 0 ? Math.max(8, Math.round((d.count / peak) * 100)) : 0,
  }))
}

/**
 * Weak topics → the Study Plan's "focus on these first" cards.
 *
 * Worst first, because the plan is a priority order and the learner is
 * expected to start at the top. `limit` keeps it to a list a child will
 * actually work through rather than an audit of everything they have
 * ever got wrong.
 */
export function buildStudyPlan(weakTopics, { limit = 5 } = {}) {
  return (Array.isArray(weakTopics) ? weakTopics : [])
    .filter((t) => t && t.topic)
    .map((t) => ({
      topic: t.topic,
      // What the card prints. Differs from `topic` only for the untagged
      // bucket ("General"), which shows the quiz's own topic when it has one.
      displayTopic: t.practice?.displayTopic || t.topic,
      untagged: Boolean(t.practice?.untagged),
      practice: t.practice || null,
      subject: t.subject || null,
      subjectLabel: t.subjectLabel || t.subject || null,
      percent: Number.isFinite(Number(t.percent)) ? Math.round(Number(t.percent)) : null,
      missed: Number.isFinite(Number(t.total)) && Number.isFinite(Number(t.correct))
        ? Math.max(0, Number(t.total) - Number(t.correct))
        : null,
    }))
    .sort((a, b) => (a.percent ?? 100) - (b.percent ?? 100))
    .slice(0, limit)
}

/**
 * The one-line reason under a focus card.
 *
 * Says what was actually counted ("missed 3 recently": the topic's newest
 * questions, `topicTotals` in learnerHomeCore), never a judgement. A topic with no numbers behind it says nothing rather than
 * "needs work", which would be an opinion dressed as data.
 */
export function focusReason(item) {
  if (!item) return ''
  const subject = item.subjectLabel || ''
  if (item.missed != null && item.missed > 0) {
    return [subject, `missed ${item.missed} recently`].filter(Boolean).join(' · ')
  }
  return subject
}

/** Whole days from `now` until `at`, or null. Never negative. */
export function daysUntil(at, now = Date.now()) {
  const t = toMillis(at)
  if (t == null) return null
  const start = new Date(now); start.setHours(0, 0, 0, 0)
  const end = new Date(t); end.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / DAY_MS))
}

/**
 * Where a weak topic's Practise button goes, on the Study Plan, its checklist
 * and My progress alike: Take a quiz, opened on that subject and topic. That
 * quiz saves its score, so practising a topic is what moves it off the list.
 *
 * Questions with no topic ("Mixed questions") have no topic to open. They go
 * back to the quiz they were missed in, when this learner may open it: a quiz
 * that needs premium is never offered to a learner without it. Otherwise they
 * open Take a quiz on the subject.
 *
 * Never a bare "Pick a subject": the learner pressed Practise on a subject we
 * know, so the page always opens on it.
 *
 * @param {object} item  a row from {@link buildStudyPlan}
 * @param {{unlocked?: boolean}} [options]  the learner has premium
 * @returns {{kind: 'take_quiz'|'retake', path: string, action: string, hint: string|null}}
 */
export function practiceDestination(item, { unlocked = false } = {}) {
  const p = item?.practice || null
  if (p?.untagged && p.retake?.id && (unlocked || p.retake.free === true)) {
    return {
      kind: 'retake',
      path: `/quiz/${encodeURIComponent(p.retake.id)}`,
      action: 'Try again',
      hint: p.retake.title ? `From your quiz: ${p.retake.title}` : 'The quiz you missed these in',
    }
  }
  const path = p?.path || practiceQuizPath({
    subject: normalizeSubject(item?.subject || item?.subjectLabel || ''),
    topic: p?.untagged ? '' : item?.topic,
  })
  return { kind: 'take_quiz', path, action: 'Practise', hint: 'A short quiz from past papers' }
}

/**
 * The line under the score chart: this week's average beside the last earlier
 * week that has one, both numbers named with their week. `bars` is
 * {@link weeklyScoreAverages}, oldest first.
 */
export function scoreNote(bars, kind = 'quiz') {
  const list = Array.isArray(bars) ? bars : []
  const noun = kind === 'paper' ? 'past paper' : 'quiz'
  const last = list[list.length - 1] || null
  let at = list.length - 2
  while (at >= 0 && list[at].avg == null) at -= 1
  const before = at >= 0 ? list[at] : null
  const beforeText = before
    ? `${at === list.length - 2 ? 'Last week' : `Week of ${before.label}`}: ${before.avg}%`
    : null
  if (last?.avg == null) {
    return before
      ? `No ${noun} finished this week yet. ${beforeText}.`
      : `Finish a ${noun} and your score shows here.`
  }
  return beforeText ? `${beforeText}. This week: ${last.avg}%.` : `This week's average is ${last.avg}%.`
}

// ── Z-Study My progress (2026-12) ──────────────────────────────────────
//
// Days are Lusaka days and the week is the ISO week, Monday to Sunday —
// the same seven days Home's "This week: N of 7 days" counts and every weekly
// leaderboard resets on, so the two screens cannot disagree about a week.

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * This week, Monday to Sunday: how many things were FINISHED each day.
 * `marks` is `[{ at: ms }]` — one per finished quiz, paper, note, Daily Quiz,
 * game round or Focus room session. A day
 * after today is drawn but marked `future`, so the strip is a whole week.
 */
export function finishedThisWeek(marks, now = Date.now()) {
  const ref = new Date(Number(now) || Date.now())
  const today = lusakaDayString(ref)
  const { weekday } = lusakaParts(ref)
  const monday = shiftDayKey(today, 1 - weekday)
  const days = WEEKDAY_SHORT.map((label, i) => {
    const key = shiftDayKey(monday, i)
    return { key, label, count: 0, isToday: key === today, future: key > today }
  })
  for (const m of Array.isArray(marks) ? marks : []) {
    const at = Number(m?.at)
    if (!Number.isFinite(at) || at <= 0 || at > ref.getTime()) continue
    const hit = days.find((d) => d.key === lusakaDayString(new Date(at)))
    if (hit) hit.count += 1
  }
  return days
}

/**
 * Average score per week for the last `weeks` weeks, oldest first, for one
 * kind of work ('quiz' or 'paper'). `scores` is `[{ kind, at, pct }]`.
 * A week with nothing in it has `avg: null` — drawn as no bar, never as 0%.
 * Each week is labelled by its Monday ("17 Nov"); the last is "This week".
 */
export function weeklyScoreAverages(scores, kind, now = Date.now(), weeks = 6) {
  const ref = new Date(Number(now) || Date.now())
  const today = lusakaDayString(ref)
  const { weekday } = lusakaParts(ref)
  const thisMonday = shiftDayKey(today, 1 - weekday)
  const out = []
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const start = shiftDayKey(thisMonday, -7 * i)
    const end = shiftDayKey(start, 7)
    const [, m, d] = start.split('-').map(Number)
    const label = i === 0 ? 'This week' : `${d} ${MONTH_SHORT[m - 1]}`
    out.push({ start, end, label, sum: 0, n: 0 })
  }
  for (const s of Array.isArray(scores) ? scores : []) {
    if (!s || s.kind !== kind) continue
    const pct = Number(s.pct)
    const at = Number(s.at)
    if (!Number.isFinite(pct) || !Number.isFinite(at) || at <= 0 || at > ref.getTime()) continue
    const day = lusakaDayString(new Date(at))
    const wk = out.find((w) => day >= w.start && day < w.end)
    if (wk) { wk.sum += Math.max(0, Math.min(100, pct)); wk.n += 1 }
  }
  return out.map(({ start, label, sum, n }) => ({
    start, label, count: n, avg: n > 0 ? Math.round(sum / n) : null,
  }))
}

/**
 * Has this learner finished anything at all yet? My progress shows one "Your
 * progress starts here" card until they have, instead of four empty ones.
 *
 * True (keep the full page) whenever the results could not be read, or when
 * anything at all was recorded: games, the Daily Quiz and the Focus room count
 * too. A streak or a best streak means a day of learning was recorded.
 */
export function hasFinishedSomething(data) {
  const progress = data?.progress
  if (!progress || progress.scoresFailed === true) return true
  const some = (list) => Array.isArray(list) && list.length > 0
  return some(progress.finishedMarks) || some(progress.scoreMarks) || some(progress.strongTopics)
    || some(data.weakTopics) || Number(progress.bestStreak) > 0 || Number(data.streak) > 0
    || Number(data.studyDaysThisWeek) > 0
    || (Array.isArray(data.subjects) && data.subjects.some((s) => Number(s?.done) > 0))
}
