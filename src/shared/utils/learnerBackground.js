/**
 * Z-Study backgrounds (2026-12): which picture a learner has chosen to show
 * behind their pages, and on which pages it shows.
 *
 * The choice lives on this device (`zs:bg`), like the reading theme's palette
 * memory. It shows behind every page of the learner app (Mahenga, 2026-12-20:
 * the other pages "are not having the background once it's changed"). On Home
 * and on the Background screen it shows at full strength; on every other page
 * it is SOFT, washed with the page colour, so it never gets in the way of a
 * question, a note or a game. Cards stay solid on top of it.
 * Styles: shared/styles/zStudyBackgrounds.css.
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

/** The pages a background shows on at full strength. Everywhere else it is soft. */
export const FULL_BACKGROUND_PATHS = Object.freeze(['/dashboard', '/settings/background'])

function cleanPath(pathname) {
  return String(pathname || '').replace(/\/+$/, '') || '/'
}

/** A stored value that is not a known background reads as Plain. */
export function normalizeBackground(id) {
  return IDS.has(id) ? id : 'plain'
}

export function backgroundName(id) {
  return BACKGROUNDS.find((b) => b.id === normalizeBackground(id)).name
}

/** The background to draw on a learner page: the learner's choice, on every page. */
export function backgroundFor(pathname, choice) {
  return normalizeBackground(choice)
}

/** 'full' on Home and the Background screen, 'soft' on every other page. */
export function backgroundStrength(pathname) {
  return FULL_BACKGROUND_PATHS.includes(cleanPath(pathname)) ? 'full' : 'soft'
}

/** The learner shell's classes for a background: '' for Plain. */
export function backgroundClass(pathname, choice) {
  const bg = backgroundFor(pathname, choice)
  if (bg === 'plain') return ''
  return backgroundStrength(pathname) === 'soft' ? `zs-bg zs-bg-${bg} zs-bg-soft` : `zs-bg zs-bg-${bg}`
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
