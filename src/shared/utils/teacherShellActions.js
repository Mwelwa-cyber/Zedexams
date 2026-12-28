/**
 * Two things only the teacher shell (TeacherLayout) does, asked for from a
 * page inside it: log out, and switch between dark and light. On a phone they
 * are on the My profile page, and a page may not import the shell. Same way
 * round as teacherSearchOpener.
 */
export const TEACHER_LOGOUT_EVENT = 'zedexams:teacher-logout'
export const TEACHER_THEME_TOGGLE_EVENT = 'zedexams:teacher-theme-toggle'

function ask(name) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(name))
}

/** The shell asks "Log out of ZedExams?" first. */
export const requestTeacherLogout = () => ask(TEACHER_LOGOUT_EVENT)
export const toggleTeacherTheme = () => ask(TEACHER_THEME_TOGGLE_EVENT)
