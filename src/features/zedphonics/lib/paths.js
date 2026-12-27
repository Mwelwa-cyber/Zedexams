/**
 * Where Zedphonics lives: one address for every account, the admin's too (an old
 * /admin/zedphonics link comes here). Who may open what is lib/access.js.
 */
export const ZEDPHONICS_BASE = '/zedphonics'

/** For a teacher, not a child: the sheets to save and print, and how to teach. */
export const teacherPath = () => `${ZEDPHONICS_BASE}/teacher`
export const worksheetsPath = () => `${ZEDPHONICS_BASE}/worksheets`
export const guidePath = (part) => `${teacherPath()}/guide${part ? `?part=${part}` : ''}`
/** The phonics notes, part of the guide: the list, and one of them. */
export const notesPath = () => `${teacherPath()}/guide?note=all`
export const notePath = (id) => `${teacherPath()}/guide?note=${id}`
export const cardPath = (card) => `${teacherPath()}/sounds?card=${card}`
/** The list of sounds: a tap shows the lesson to the class, or opens how to teach it. */
export const soundsPath = ({ show = false, stage } = {}) => {
  const q = new URLSearchParams({ ...(show && { show: 1 }), ...(stage && { stage }) }).toString()
  return `${teacherPath()}/sounds${q && `?${q}`}`
}

const HOME = { to: '/dashboard', label: 'ZedExams home' }
const FOR_TEACHERS = { to: teacherPath(), label: 'For teachers' }
/**
 * The ways out, on the front page at every size, always in words: a screen
 * without the app's own menu must say how to leave it.
 */
export const exitsFor = ({ isAdmin, isTeacher } = {}) => (
  isAdmin ? [FOR_TEACHERS, HOME, { to: '/admin', label: 'Back to admin' }]
    : isTeacher ? [FOR_TEACHERS, { to: '/teacher', label: 'Teacher home' }]
      : [HOME]
)

export const alphabetPath = () => `${ZEDPHONICS_BASE}/alphabet`
/** The front page with one of its five doors open (lib/doors.js). */
export const doorPath = (door) => `${ZEDPHONICS_BASE}?door=${door}`
export const birdsPath = (group) => `${ZEDPHONICS_BASE}/birds${group ? `?group=${group}` : ''}`
/** The picture game and Build the word. */
export const picturesPath = () => `${ZEDPHONICS_BASE}/pictures`
export const wordsPath = () => `${ZEDPHONICS_BASE}/words`
export const everydayPath = () => `${ZEDPHONICS_BASE}/everyday`
export const storiesPath = (id) => `${ZEDPHONICS_BASE}/stories${id ? `?story=${id}` : ''}`
export const checkPath = (stage) => `${ZEDPHONICS_BASE}/check/${stage}`
/** The front page with a stage opened, at one of its groups. */
export const stagePath = (stage, group) => `${ZEDPHONICS_BASE}?stage=${stage}${group ? `&group=${group}` : ''}`
/** A lesson, or that lesson opened where one of its words is slid under. */
export const lessonPath = (sound, word) => `${ZEDPHONICS_BASE}/lesson/${sound}${word ? `?word=${word}` : ''}`

/** The same screens shown to a class: nothing is marked as done, and leaving goes back to the teacher. */
export const toClass = (path) => `${path}${path.includes('?') ? '&' : '?'}for=class`
export const isForClass = (params) => params.get('for') === 'class'

/** My class: one class, or one child in it. The address holds ids, never a name. */
export const classPath = ({ classId, childId } = {}) => {
  const q = new URLSearchParams({ ...(classId && { class: classId }), ...(childId && { child: childId }) }).toString()
  return `${ZEDPHONICS_BASE}/teacher/class${q && `?${q}`}`
}
/** A lesson or a quick check done by one child of a class, on the teacher's own phone or computer. */
export const toChild = (path, { classId, childId }) => `${path}?${new URLSearchParams({ for: 'child', class: classId, child: childId })}`
export const childIn = (params) => {
  const [classId, childId] = [params.get('class'), params.get('child')]
  return params.get('for') === 'child' && classId && childId ? { classId, childId } : null
}
