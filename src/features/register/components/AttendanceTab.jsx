/**
 * Attendance tab — the Class Register Studio workspace inside one register's
 * detail page (/teacher/register/:classId/attendance). Opens on the class's own
 * current term/year (the selector at the top of the detail page), or on the
 * school calendar's when the class has none (registerPeriod.js); the
 * standalone studio at /teacher/attendance adds free year/term/class pickers
 * around the same AttendanceWorkspace.
 */

import { registerPeriod } from '../lib/registerPeriod'
import AttendanceWorkspace from './attendance/AttendanceWorkspace'

export default function AttendanceTab({ register }) {
  const { term, year } = registerPeriod(register)
  return (
    <AttendanceWorkspace
      key={`${register.id}|${term}|${year}`}
      register={register}
      termSelection={{ term, year }}
    />
  )
}
