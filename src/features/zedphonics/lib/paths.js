/**
 * Where Zedphonics lives. It is admin-only for now, so it sits under /admin and
 * wears the same two guards as every admin page (see the routes in App.jsx).
 * Opening it to learners means new routes there and the lines here.
 */
export const ZEDPHONICS_BASE = '/admin/zedphonics'

/**
 * The ways out, on the front page at every size, always in words: a screen
 * without the app's own menu must say how to leave it. The first belongs to
 * admins; take it out when Zedphonics opens to learners.
 */
export const ZEDPHONICS_EXITS = [
  { to: '/admin', label: 'Back to admin' },
  { to: '/dashboard', label: 'ZedExams home' },
]

/**
 * What everyone signed in may open: the alphabet, free, as a taste of the rest.
 * The front page shows every other part greyed out as "Coming soon". A teacher has
 * a page of their own beside it, with the worksheets and the guide. Admins keep the
 * whole of it under /admin.
 */
export const ZEDPHONICS_OPEN = '/zedphonics'
export const openDoorPath = (door) => `${ZEDPHONICS_OPEN}?door=${door}`
export const openAlphabetPath = () => `${ZEDPHONICS_OPEN}/alphabet`
/** Its one way out, to where that person came from. */
export const openExits = ({ isAdmin } = {}) => [
  isAdmin ? { to: ZEDPHONICS_BASE, label: 'Admin view' } : { to: '/dashboard', label: 'ZedExams home' },
]

/** The front page with one of its five doors open (lib/doors.js). */
export const doorPath = (door) => `${ZEDPHONICS_BASE}?door=${door}`
export const birdsPath = (group) => `${ZEDPHONICS_BASE}/birds${group ? `?group=${group}` : ''}`
/** The picture game and Build the word. */
export const picturesPath = () => `${ZEDPHONICS_BASE}/pictures`
export const wordsPath = () => `${ZEDPHONICS_BASE}/words`
export const everydayPath = () => `${ZEDPHONICS_BASE}/everyday`
export const storiesPath = (id) => `${ZEDPHONICS_BASE}/stories${id ? `?story=${id}` : ''}`
/**
 * For a teacher, not a child: the sheets to save and print, and how to teach. The
 * same pages stand at two addresses, every teacher's and the admin's, and
 * hooks/useDesk.js gives a page the paths of the one it is open at.
 */
const deskAt = (base) => ({
  alphabetPath: () => `${base}/alphabet`,
  worksheetsPath: () => `${base}/worksheets`,
  teacherPath: () => `${base}/teacher`,
  guidePath: (part) => `${base}/teacher/guide${part ? `?part=${part}` : ''}`,
  /** The phonics notes, part of the guide: the list, and one of them. */
  notesPath: () => `${base}/teacher/guide?note=all`,
  notePath: (id) => `${base}/teacher/guide?note=${id}`,
  cardPath: (card) => `${base}/teacher/sounds?card=${card}`,
  /** The list of sounds: a tap shows the lesson to the class, or opens how to teach it. */
  soundsPath: ({ show = false, stage } = {}) => {
    const q = new URLSearchParams({ ...(show && { show: 1 }), ...(stage && { stage }) }).toString()
    return `${base}/teacher/sounds${q && `?${q}`}`
  },
})
export const ADMIN_DESK = deskAt(ZEDPHONICS_BASE)
export const TEACHER_DESK = deskAt(ZEDPHONICS_OPEN)
export const { alphabetPath, soundsPath, teacherPath } = ADMIN_DESK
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
