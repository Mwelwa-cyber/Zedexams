/**
 * useTimetableToday — today's study slots from the learner's own timetable
 * ("My timetable"), for Home's Today's plan.
 *
 * One read of studyTimetables/{uid}, again when the timetable is saved in
 * this tab. The clock (Africa/Lusaka) is re-read every minute so "Now" and
 * "Next" move along while Home is open. A failed read shows nothing: the
 * slots are a reminder, never something Today's plan depends on.
 *
 * Returns `{ slots, timetable, now }`: today's slots for Today's plan, the
 * whole timetable (or null) for the Android widget's next-reminder line,
 * so Home reads the document once for both, and the minute clock (ms).
 */
import { useEffect, useMemo, useState } from 'react'
import { lusakaParts } from '../../../shared/utils/lusakaWeek.js'
import { loadStudyTimetable, slotsForToday, TIMETABLE_CHANGE_EVENT } from '../../studyTimetable'

const TICK_MS = 60 * 1000

function clockNow() {
  const date = new Date()
  const p = lusakaParts(date)
  return { day: p.weekday - 1, minutes: p.hour * 60 + p.minute, at: date.getTime() }
}

export default function useTimetableToday(uid) {
  const [timetable, setTimetable] = useState(null)
  const [clock, setClock] = useState(clockNow)

  useEffect(() => {
    if (!uid) { setTimetable(null); return undefined }
    let alive = true
    const load = () => {
      loadStudyTimetable(uid)
        .then((t) => { if (alive) setTimetable(t) })
        .catch(() => {})
    }
    load()
    window.addEventListener(TIMETABLE_CHANGE_EVENT, load)
    return () => {
      alive = false
      window.removeEventListener(TIMETABLE_CHANGE_EVENT, load)
    }
  }, [uid])

  useEffect(() => {
    const id = setInterval(() => setClock(clockNow()), TICK_MS)
    return () => clearInterval(id)
  }, [])

  const slots = useMemo(
    () => (timetable ? slotsForToday(timetable, clock) : []),
    [timetable, clock],
  )
  // `now` moves with the same minute clock, so Today's plan can switch to
  // its evening lengths while Home stays open.
  const now = clock.at
  return useMemo(() => ({ slots, timetable, now }), [slots, timetable, now])
}
