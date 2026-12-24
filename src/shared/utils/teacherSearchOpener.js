/**
 * Opens the teacher search from anywhere on a teacher page. The panel is the
 * shell's (TeacherLayout mounts it once); a page or header inside the shell
 * asks for it here, so no feature has to import another.
 */
export const TEACHER_SEARCH_EVENT = 'zedexams:open-teacher-search'

export function openTeacherSearch() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(TEACHER_SEARCH_EVENT))
}
