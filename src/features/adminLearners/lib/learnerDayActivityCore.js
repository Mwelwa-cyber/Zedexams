// Learner activity by day — the pure half of the "Day by day" card on the
// admin learner profile (/admin/learners/:learnerId). No Firebase here: the
// page loads the rows and hands them in, so the grouping is unit-testable.
//
// Nothing new is collected for this view. It only re-groups what the app
// already keeps for every learner:
//   results       one doc per finished quiz / test / past paper (completedAt)
//   dailyAttempts one doc per Daily Quiz day (date is already a Lusaka day)
//   scores        one doc per finished game round (playedAt)
//   noteProgress  ONE doc per learner+note, holding only startedAt,
//                 lastOpenedAt and completedAt — so a note shows on the day
//                 it was first opened, the day it was finished and the day it
//                 was last opened, not on every day it was read.
//
// Days are Lusaka calendar days, the same key the streak and the Daily Quiz
// use, so "Monday" here is Monday for the learner.

import { toMillis } from '../../../shared/utils/loginSessionCore'
import { lusakaDayString, lusakaParts, shiftDayKey } from '../../../shared/utils/lusakaWeek'

export const KIND = {
  TEST: 'test',
  DAILY: 'daily',
  GAME: 'game',
  NOTE: 'note',
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function dayOf(ms) {
  return ms == null ? null : lusakaDayString(new Date(ms))
}

function list(rows) {
  return (Array.isArray(rows) ? rows : []).filter(Boolean)
}

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** results rows → one event each, on the day the learner finished. */
export function testEvents(results) {
  return list(results).map((r) => {
    const at = toMillis(r.completedAt)
    const pct = num(r.percentage)
    return {
      id: `test:${r.id}`,
      kind: KIND.TEST,
      at,
      day: dayOf(at),
      title: r.quizTitle || 'Quiz',
      subject: r.subject || '',
      mode: r.mode === 'exam' ? 'exam' : 'practice',
      percentage: pct,
      score: num(r.score),
      total: num(r.totalMarks),
      timeSpent: num(r.timeSpent),
      passed: pct != null && pct >= 50,
    }
  }).filter((e) => e.day)
}

/** dailyAttempts rows → one event per Daily Quiz day. */
export function dailyEvents(attempts) {
  return list(attempts).map((a) => {
    const finished = a.status === 'submitted'
    const at = toMillis(finished ? (a.submittedAt || a.startedAt) : a.startedAt)
    // `date` is the quiz's own Lusaka day; trust it over a timestamp.
    const day = DAY_KEY_RE.test(String(a.date || '')) ? a.date : dayOf(at)
    return {
      id: `daily:${a.id}`,
      kind: KIND.DAILY,
      at,
      day,
      title: 'Daily Quiz',
      finished,
      correct: num(a.correct),
      total: num(a.total),
      answered: Array.isArray(a.perQuestion) ? a.perQuestion.length : null,
      points: finished ? num(a.points) : null,
    }
  }).filter((e) => e.day)
}

/** scores rows → one event per finished game round. */
export function gameEvents(scores) {
  return list(scores).map((g) => {
    const at = toMillis(g.playedAt)
    return {
      id: `game:${g.id}`,
      kind: KIND.GAME,
      at,
      day: dayOf(at),
      title: g.gameTitle || 'Game',
      subject: g.subject || '',
      score: num(g.score),
      accuracy: num(g.accuracy),
      timeSpent: num(g.timeSpent),
    }
  }).filter((e) => e.day)
}

const NOTE_STEP_RANK = { opened: 0, started: 1, finished: 2 }

/**
 * noteProgress rows → at most one event per note per day. A note opened for
 * the first time and finished on the same day shows once, as "Finished".
 */
export function noteEvents(progressRows) {
  const out = []
  for (const p of list(progressRows)) {
    const marks = [
      ['started', toMillis(p.startedAt)],
      ['opened', toMillis(p.lastOpenedAt)],
      ['finished', toMillis(p.completedAt)],
    ].filter(([, at]) => at != null)
    const byDay = new Map()
    for (const [step, at] of marks) {
      const day = dayOf(at)
      const prev = byDay.get(day)
      if (!prev || NOTE_STEP_RANK[step] > NOTE_STEP_RANK[prev.step]) {
        byDay.set(day, { step, at: prev ? Math.max(prev.at, at) : at })
      } else {
        prev.at = Math.max(prev.at, at)
      }
    }
    for (const [day, { step, at }] of byDay) {
      out.push({
        id: `note:${p.id || p.noteId}:${day}`,
        kind: KIND.NOTE,
        at,
        day,
        title: p.title || 'Note',
        subject: p.subject || '',
        step,
        percent: num(p.percent),
      })
    }
  }
  return out
}

function average(values) {
  const v = values.filter((n) => n != null)
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null
}

/**
 * Every source → days, newest first. Each day lists its events newest first
 * (an event with no time — a Daily Quiz from before times were kept — goes
 * last) and counts them by kind.
 */
export function groupByDay({ results, daily, games, notes } = {}) {
  const events = [
    ...testEvents(results),
    ...dailyEvents(daily),
    ...gameEvents(games),
    ...noteEvents(notes),
  ]
  const days = new Map()
  for (const e of events) {
    if (!days.has(e.day)) days.set(e.day, [])
    days.get(e.day).push(e)
  }
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([day, items]) => {
      items.sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity))
      const tests = items.filter((e) => e.kind === KIND.TEST)
      return {
        day,
        events: items,
        counts: {
          tests: tests.length,
          daily: items.filter((e) => e.kind === KIND.DAILY).length,
          games: items.filter((e) => e.kind === KIND.GAME).length,
          notes: items.filter((e) => e.kind === KIND.NOTE).length,
        },
        testAverage: average(tests.map((e) => e.percentage)),
      }
    })
}

/** How many of the days in [today-(n-1) … today] have any activity. */
function activeIn(dayKeys, todayKey, n) {
  const from = shiftDayKey(todayKey, -(n - 1))
  return dayKeys.filter((d) => d >= from && d <= todayKey).length
}

/** The card's headline numbers. */
export function summarizeDays(days, now = new Date()) {
  const today = lusakaDayString(now)
  const keys = (Array.isArray(days) ? days : []).map((d) => d.day)
  return {
    today,
    activeDays: keys.length,
    lastActiveDay: keys[0] || null,
    activeLast7: activeIn(keys, today, 7),
    activeLast30: activeIn(keys, today, 30),
  }
}

/** "Mon 14 Dec 2026" for a Lusaka day key, with Today / Yesterday. */
export function dayLabel(dayKey, todayKey) {
  if (!DAY_KEY_RE.test(String(dayKey || ''))) return '—'
  if (todayKey && dayKey === todayKey) return 'Today'
  if (todayKey && dayKey === shiftDayKey(todayKey, -1)) return 'Yesterday'
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}

/** "14:05" Lusaka time, or '' when the event has no time. */
export function timeLabel(ms) {
  if (ms == null) return ''
  const p = lusakaParts(new Date(ms))
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}
