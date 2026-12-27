/**
 * Which reading palette the past papers paint for a TEACHER.
 *
 * The papers pages are learner surfaces, so they paint the READING palette on
 * <body>. A teacher has no control for that one: their light or dark choice is
 * the WORKSPACE theme (teacherThemeStore), which on its own can only darken
 * these pages (`html[data-theme='night'] body` in index.css), never lighten
 * them. A teacher whose device or account held Midnight therefore got dark
 * papers from a light workspace, with nothing on the page to change it.
 *
 * Owner, 2026-12-27: the papers follow the teacher's own light or dark choice.
 * Everyone else (learners, visitors, guardians, an admin checking the pages)
 * keeps the reading palette they had.
 *
 * Pure: the caller passes `papersOnly` from `readsPapersOnly`
 * (shared/utils/papersOnly.js) and the two live themes from useTheme().
 */
import { isDarkReadingThemeId } from './readingThemeCore.js'
import { DARK_TEACHER_THEME_IDS } from './teacherThemeCore.js'

const DARK_READING_THEME = 'midnight'

/** The list of papers, its leaderboard, and a single paper with its marking key. */
export function isPapersPath(pathname) {
  return typeof pathname === 'string' && (pathname === '/papers' || pathname.startsWith('/papers/'))
}

/**
 * @param {{pathname?: string, papersOnly?: boolean, theme: string, lightTheme: string, teacherTheme: string}} input
 * @returns {string} the reading palette id to paint
 */
export function readingThemeFor({ pathname, papersOnly = false, theme, lightTheme, teacherTheme }) {
  if (!papersOnly || !isPapersPath(pathname)) return theme
  if (DARK_TEACHER_THEME_IDS.includes(teacherTheme)) return DARK_READING_THEME
  return isDarkReadingThemeId(theme) ? lightTheme : theme
}
