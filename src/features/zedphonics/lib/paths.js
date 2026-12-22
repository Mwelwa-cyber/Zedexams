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

export const alphabetPath = () => `${ZEDPHONICS_BASE}/alphabet`
export const birdsPath = (group) => `${ZEDPHONICS_BASE}/birds${group ? `?group=${group}` : ''}`
export const everydayPath = () => `${ZEDPHONICS_BASE}/everyday`
export const storiesPath = (id) => `${ZEDPHONICS_BASE}/stories${id ? `?story=${id}` : ''}`
/** For a teacher, not a child: the sheets to save and print. */
export const worksheetsPath = () => `${ZEDPHONICS_BASE}/worksheets`
export const checkPath = (stage) => `${ZEDPHONICS_BASE}/check/${stage}`
/** The front page with a stage opened, at one of its groups. */
export const stagePath = (stage, group) => `${ZEDPHONICS_BASE}?stage=${stage}${group ? `&group=${group}` : ''}`
export const lessonPath = (sound) => `${ZEDPHONICS_BASE}/lesson/${sound}`
