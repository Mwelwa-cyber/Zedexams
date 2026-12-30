/**
 * studyTimetable — the learner's own weekly study timetable ("My timetable").
 *
 * The PAGE is deliberately not exported: it is route-mounted with
 * `lazy(() => import('…/pages/StudyTimetablePage'))`, and so is the app-level
 * reminder watcher (components/SlotReminders).
 *
 * What IS exported is what Home's Today's plan needs to list today's slots:
 * one read of the learner's own timetable, the pure "today's slots" helper,
 * the 24-hour time format and the event a save fires.
 */
export { loadStudyTimetable } from './lib/studyTimetableService'
export { slotsForToday, formatTime } from './lib/studyTimetableCore'
// Where "Study" on a slot goes (its topic, or its subject), for Home and the
// Focus room.
export { loadSlotTopics, slotPath } from './lib/slotTopics'
export { TIMETABLE_CHANGE_EVENT } from './lib/reminderPrefs'
// The one-day reminder at the end of a guided lesson.
export { setOnceReminder } from './lib/onceReminder'
// Home's question about reminders waits for a visit without this one.
export { ringWasOffered, timetableRingsHere } from './lib/phoneRing'
