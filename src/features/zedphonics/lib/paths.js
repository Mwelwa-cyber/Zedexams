/**
 * Where Zedphonics lives. It is admin-only for now, so it sits under /admin and
 * wears the same two guards as every admin page (see the routes in App.jsx).
 * Opening it to learners means new routes there and this one line here.
 */
export const ZEDPHONICS_BASE = '/admin/zedphonics'
export const ZEDPHONICS_EXIT = '/admin'

export const alphabetPath = () => `${ZEDPHONICS_BASE}/alphabet`
export const lessonPath = (sound) => `${ZEDPHONICS_BASE}/lesson/${sound}`
