/**
 * Z-Study backgrounds (2026-12): which picture a learner has chosen to show
 * behind their pages, and on which pages it shows.
 *
 * The choice lives on this device (`zs:bg`), like the reading theme's palette
 * memory. It shows ONLY on Home and on the Background settings screen (where
 * the learner sees the one they picked); questions, quizzes, papers and notes
 * stay plain so they are easy to read. Styles: shared/styles/zStudyBackgrounds.css.
 */
import { readString, writeString } from './safeStorage.js'

export const BACKGROUND_KEY = 'zs:bg'
export const BACKGROUND_EVENT = 'zs:bg-change'

export const BACKGROUNDS = Object.freeze([
  Object.freeze({ id: 'plain', name: 'Plain', desc: 'Clean, no pictures' }),
  Object.freeze({ id: 'doodle', name: 'School doodles', desc: 'Books, pencils, stars' }),
  Object.freeze({ id: 'maths', name: 'Maths', desc: 'Numbers, shapes, rulers' }),
  Object.freeze({ id: 'zambia', name: 'Zambia', desc: 'Baobab, Victoria Falls, fish eagle' }),
])

const IDS = new Set(BACKGROUNDS.map((b) => b.id))

/** The pages a background shows on. Everything else is plain. */
export const BACKGROUND_PATHS = Object.freeze(['/dashboard', '/settings/background'])

/** A stored value that is not a known background reads as Plain. */
export function normalizeBackground(id) {
  return IDS.has(id) ? id : 'plain'
}

export function backgroundName(id) {
  return BACKGROUNDS.find((b) => b.id === normalizeBackground(id)).name
}

/** The background to draw on `pathname`: the choice on the pages above, else plain. */
export function backgroundFor(pathname, choice) {
  const path = String(pathname || '').replace(/\/+$/, '') || '/'
  return BACKGROUND_PATHS.includes(path) ? normalizeBackground(choice) : 'plain'
}

export function readBackground() {
  return normalizeBackground(readString(BACKGROUND_KEY, 'plain'))
}

/** Save the choice and tell any open learner shell to redraw. */
export function writeBackground(id) {
  const value = normalizeBackground(id)
  writeString(BACKGROUND_KEY, value)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(BACKGROUND_EVENT, { detail: value })) } catch { /* old browser */ }
  }
  return value
}
