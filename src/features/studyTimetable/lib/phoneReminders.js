/**
 * My timetable → the Android phone's own ringing reminders (pure rules).
 *
 * In the Android app the phone sets each study reminder itself
 * (android/…/StudyReminderScheduler.java), so it rings at the slot's start
 * even when ZedExams is closed or offline. This turns the learner's weekly
 * timetable into the list the phone keeps: one entry per study slot per day
 * it repeats on, in day-and-time order.
 *
 *   { key, weekday, minute, title, text, path, link }
 *     key      `${slot.id}:${day}` — the same slot on the same day keeps its key
 *     weekday  0 = Monday … 6 = Sunday (the Z-Study week)
 *     minute   minutes after midnight, Zambian time (as the website's reminders)
 *     text     the same words as the in-app reminder card (reminderText)
 *     path     the subject page the reminder opens when tapped
 *     link     the slot's topic page, only when that page exists
 *
 * The website never uses this: it only runs where the native plugin exists.
 */
import { normalizeTimetable, reminderText } from './studyTimetableCore.js'

/** The phone keeps at most this many (40 slots × 7 days, the timetable's own limit). */
export const MAX_PHONE_REMINDERS = 280

/** The list the phone should keep for `timetable`; `labelOf(subjectId)` names a subject,
 *  `linkOf(slot)` is where "Study" on the slot goes. */
export function phoneReminderList(timetable, labelOf = (id) => id, linkOf = () => '') {
  const t = normalizeTimetable(timetable)
  const out = []
  for (const slot of t.slots) {
    const path = `/subjects/${slot.subject}`
    const link = linkOf(slot)
    for (const day of slot.days) {
      out.push({
        key: `${slot.id}:${day}`,
        weekday: day,
        minute: slot.start,
        title: 'ZedExams',
        text: reminderText(slot, labelOf(slot.subject) || slot.subject),
        path,
        ...(link && link !== path ? { link } : {}),
      })
    }
  }
  return out
    .sort((a, b) => a.weekday - b.weekday || a.minute - b.minute || a.key.localeCompare(b.key))
    .slice(0, MAX_PHONE_REMINDERS)
}

/** A short fingerprint of a list, so the same list is not handed over twice. */
export function phoneReminderSignature(list) {
  return (Array.isArray(list) ? list : [])
    .map((r) => `${r.key}|${r.weekday}|${r.minute}|${r.text}|${r.path}|${r.link || ''}`)
    .join('\n')
}
