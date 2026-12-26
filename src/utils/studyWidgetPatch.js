/**
 * studyWidgetPatch — what changes on the Android home screen widget while Home
 * is not open. Home builds the whole snapshot (learnerHome/lib/
 * studyWidgetSnapshot); these change one part of the last one, so a learner who
 * finishes a quiz and closes the app does not keep "0 of 3 done" on the phone.
 *
 * Pure: no React, no Firebase, no Capacitor.
 */
import { shiftDayKey } from '../shared/utils/lusakaWeek.js'

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const count = (value) => Math.max(0, Math.floor(Number(value) || 0))

/** My timetable's study slots, with subject names the widget can print. */
export function widgetSlots(timetable, subjectLabel = (id) => id) {
  const slots = Array.isArray(timetable?.slots) ? timetable.slots : []
  return slots.slice(0, 40).map((s) => ({
    subject: text(subjectLabel(s.subject) || s.subject, 40),
    topic: text(s.topic, 60),
    start: count(s.start),
    len: count(s.len),
    days: (Array.isArray(s.days) ? s.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
  })).filter((s) => s.subject && s.len > 0 && s.days.length > 0)
}

/** The Monday of the week a `YYYY-MM-DD` day is in. */
function mondayOf(dayKey) {
  const day = new Date(`${dayKey}T00:00:00Z`).getUTCDay() // Sunday 0
  return shiftDayKey(dayKey, -((day + 6) % 7))
}

/**
 * The snapshot after the learner finished something on `dayKey`: the streak,
 * the days studied this week, and the plan row of the same kind ('note',
 * 'quiz', 'paper') ticked. Work counted late, from an earlier day than the
 * snapshot, changes the streak only.
 */
export function withLearning(snapshot, { kind, dayKey, streak, firstOfDay = false }) {
  const next = { ...snapshot, streak: count(streak) }
  if (dayKey < snapshot.dayKey) return next
  const newDay = dayKey > snapshot.dayKey
  const weekStart = mondayOf(dayKey)
  const before = weekStart === snapshot.weekStart ? count(snapshot.weekDays) : 0
  return {
    ...next,
    dayKey,
    weekStart,
    weekDays: Math.min(7, before + (firstOfDay ? 1 : 0)),
    plan: (snapshot.plan || []).map((row) => ({ ...row, done: row.key === kind || (!newDay && row.done) })),
  }
}
