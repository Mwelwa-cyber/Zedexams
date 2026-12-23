/**
 * studyWidgetSnapshot — what the Android home screen widget is told.
 *
 * The widget (android/.../StudyWidgets.java) is native code that runs while
 * the app is closed, so it cannot read Firestore or run this app's logic.
 * Home therefore hands it a small, plain snapshot every time it has fresh
 * numbers, and the widget works out the rest from the phone's clock:
 *
 *   - dayKey / weekStart  the Lusaka day and its Monday, so a snapshot from
 *                         yesterday never shows yesterday's ticks as today's
 *   - streak, weekDays    the same numbers Home's greeting card shows
 *   - plan                Today's plan's three rows (the widget's "next step"
 *                         is the first row not done today)
 *   - exam                the next exam start (or the yearly estimate Home
 *                         shows once a season is over), or null
 *   - slots               My timetable's study times, for the next-reminder
 *                         widget
 *
 * Nothing in it identifies the learner: no name, uid or email. It sits in the
 * app's private storage on the phone and is cleared on sign-out.
 *
 * Pure: no React, no Firebase, no Capacitor, so `node` tests run it directly.
 */
import { lusakaDayString, lusakaParts, shiftDayKey } from '../../../shared/utils/lusakaWeek.js'
import { listSessions } from '../../../utils/examTimetableLogic.js'
import { getExamCountdownState, estimateNextExam } from './learnerHomeCore.js'
import { examStartForGrade } from '../../../config/examDates.js'
import { safeWidgetRoute } from '../../../utils/studyWidgetRoute.js'

export { safeWidgetRoute }

export const WIDGET_SNAPSHOT_VERSION = 1

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const count = (value) => Math.max(0, Math.floor(Number(value) || 0))

/**
 * The exam the widget counts down to, the same one Home's chip names:
 * the next paper session of the published timetable, else Home's yearly
 * estimate for the grade, else null.
 */
export function widgetExam({ timetables = null, grade = null, now = Date.now() } = {}) {
  const active = timetables?.active || null
  const sessions = active
    ? listSessions(active)
        .filter((s) => (s.papers || []).length > 0)
        .map((s) => ({ startsAt: Date.parse(s.start), endsAt: Date.parse(s.end) }))
    : []
  const state = getExamCountdownState(sessions, now)
  if (state.phase === 'upcoming') return { atMs: state.session.startsAt, estimate: false }
  if (state.phase === 'in_progress') return null // exams under way: no countdown
  const gradeNo = String(grade ?? '').match(/\d+/)?.[0] || null
  const estimate = gradeNo ? estimateNextExam(examStartForGrade(gradeNo), now) : null
  return estimate ? { atMs: estimate.date.getTime(), estimate: true } : null
}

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

/** The Monday (`YYYY-MM-DD`) of the Lusaka week `now` falls in. */
export function lusakaWeekStart(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now)
  return shiftDayKey(lusakaDayString(date), 1 - lusakaParts(date).weekday)
}

/** The whole snapshot. `plan` is buildTodayPlan's rows. */
export function buildWidgetSnapshot({
  streak = 0, weekDays = 0, plan = [], timetables = null, grade = null,
  timetable = null, subjectLabel, now = new Date(),
} = {}) {
  const date = now instanceof Date ? now : new Date(now)
  return {
    v: WIDGET_SNAPSHOT_VERSION,
    signedIn: true,
    dayKey: lusakaDayString(date),
    weekStart: lusakaWeekStart(date),
    streak: count(streak),
    weekDays: count(weekDays),
    plan: (Array.isArray(plan) ? plan : []).slice(0, 3).map((row) => ({
      key: text(row?.key, 12),
      title: text(row?.title, 60),
      detail: text(row?.detail, 90),
      mins: count(row?.mins),
      done: Boolean(row?.done),
      // A plain path is all the widget may open (studyWidgetRoute), so a link
      // that names a topic opens its page without the topic.
      to: safeWidgetRoute(typeof row?.to === 'string' ? row.to.split('?')[0] : row?.to),
    })),
    exam: widgetExam({ timetables, grade, now: date.getTime() }),
    slots: widgetSlots(timetable, subjectLabel),
  }
}
