/**
 * useTodaySlots — today's study slots from the learner's own timetable
 * ("My timetable"), for the Focus room's "What are you studying?" list.
 *
 * One read of studyTimetables/{uid} through the timetable's front door, again
 * when the timetable is saved in this tab; the Lusaka clock is re-read every
 * minute so a slot that has ended drops off. A failed read lists no slots.
 */
import { useEffect, useMemo, useState } from 'react'
import { lusakaParts } from '../../../shared/utils/lusakaWeek.js'
import { loadStudyTimetable, slotsForToday, TIMETABLE_CHANGE_EVENT } from '../../studyTimetable'

function clockNow() {
  const p = lusakaParts(new Date())
  return { day: p.weekday - 1, minutes: p.hour * 60 + p.minute }
}

export default function useTodaySlots(uid) {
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
    return () => { alive = false; window.removeEventListener(TIMETABLE_CHANGE_EVENT, load) }
  }, [uid])

  useEffect(() => {
    const id = setInterval(() => setClock(clockNow()), 60 * 1000)
    return () => clearInterval(id)
  }, [])

  return useMemo(() => (timetable ? slotsForToday(timetable, clock) : []), [timetable, clock])
}
