// Small decisions the My Teaching Timetable page makes about showing a week.
// Pure apart from the device's own storage; tested in TimetablePanel.spec.jsx.
import { assignmentLabel } from '../../../utils/teachingProfileCore'
import { TIMETABLE_DAYS } from '../../../utils/teacherSettingsCore'
import { lusakaParts } from '../../../shared/utils/lusakaWeek'

/**
 * What a period is called: the class and subject of the assignment it belongs
 * to, then the label saved with it (which survives an assignment being
 * removed), then the grade and subject saved with it.
 */
export function blockTitle(block, assignments = []) {
  const assignment = block.assignmentId && assignments.find((a) => a.id === block.assignmentId)
  if (assignment) return assignmentLabel(assignment)
  const { label, grade, subject, className } = block.snapshot
  if (label) return label
  return (grade || subject ? assignmentLabel({ grade, subject, className }) : '') || 'Lesson'
}

/** The day the Daily view opens on: today in Zambia, or Monday at the weekend. */
export function openingDay(now = new Date()) {
  return TIMETABLE_DAYS[lusakaParts(now).weekday - 1] || TIMETABLE_DAYS[0]
}

// Which view a teacher last picked, on this device. Not part of the saved
// timetable: looking at it another way is not a change to it.
const VIEW_KEY = 'zedexams:my-timetable-view'
const VIEWS = ['grid', 'day', 'list']

export function readTimetableView() {
  try {
    const v = window.localStorage.getItem(VIEW_KEY)
    return VIEWS.includes(v) ? v : null
  } catch {
    return null
  }
}

export function rememberTimetableView(mode) {
  try { window.localStorage.setItem(VIEW_KEY, mode) } catch { /* not remembered */ }
}
