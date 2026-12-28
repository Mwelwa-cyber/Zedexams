/**
 * The name the phone header shows for a teacher page: the same word the menu
 * uses, found by the longest matching address. null on the dashboard and on an
 * address nothing names, where the header shows the ZedExams name instead.
 */
import { CANONICAL_TOOL_LABELS, TEACHER_NAV_GROUPS } from '../../../shared/constants/dashboardV2Config'

const NAMES = [
  ...Object.entries(CANONICAL_TOOL_LABELS),
  ...TEACHER_NAV_GROUPS.flatMap((g) => g.items).map((item) => [item.to, item.label]),
  ['/teacher/lesson-plans', 'Lesson Plans'],
  ['/teacher/lessons', 'Slide lessons'],
  ['/teacher/sba', 'SBA'],
  ['/teacher/generate/sba', 'SBA Studio'],
  ['/teacher/generate/sba-planner', 'SBA Year Planner'],
  ['/teacher/generate/sba-tracker', 'SBA Mark Tracker'],
  ['/teacher/generate/sba-secondary', 'Secondary SBA'],
  ['/teacher/drafts', 'Drafts'],
  ['/teacher/account', 'My profile'],
].filter(([to]) => to && to !== '/teacher').sort((a, b) => b[0].length - a[0].length)

export function teacherPageTitle(pathname = '') {
  const path = String(pathname || '').replace(/\/+$/, '')
  const hit = NAMES.find(([to]) => path === to || path.startsWith(`${to}/`))
  return hit ? hit[1] : null
}
