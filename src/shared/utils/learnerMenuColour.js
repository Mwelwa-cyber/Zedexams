/**
 * Z-Study menu colour (2026-12): the colour of the learner's side menu on a
 * computer (Home, Papers, Notes, Games, Progress, the grade and the terms).
 *
 * The owner picked two of the four mockup choices, "Light navy" and "Soft
 * orange", for learners to choose between in Settings; "White" keeps the menu
 * as it was before. New learners get Light navy. The choice lives on this
 * device (`zs:menu`), like the background. It changes nothing on a phone,
 * where the menu is the bottom bar. Styles: shared/styles/zStudyChrome.css.
 */
import { readString, writeString } from './safeStorage.js'

export const MENU_COLOUR_KEY = 'zs:menu'
export const MENU_COLOUR_EVENT = 'zs:menu-change'
export const DEFAULT_MENU_COLOUR = 'navy'

export const MENU_COLOURS = Object.freeze([
  Object.freeze({ id: 'navy', name: 'Light navy', desc: 'Pale blue-grey, navy words' }),
  Object.freeze({ id: 'orange', name: 'Soft orange', desc: 'Light peach, brown words' }),
  Object.freeze({ id: 'white', name: 'White', desc: 'The plain menu' }),
])

const IDS = new Set(MENU_COLOURS.map((m) => m.id))

/** A stored value that is not a known colour reads as the default. */
export function normalizeMenuColour(id) {
  return IDS.has(id) ? id : DEFAULT_MENU_COLOUR
}

export function menuColourName(id) {
  return MENU_COLOURS.find((m) => m.id === normalizeMenuColour(id)).name
}

/** The class the learner shell adds to its root, or '' for White. */
export function menuColourClass(id) {
  const value = normalizeMenuColour(id)
  return value === 'white' ? '' : `zs-menu-${value}`
}

export function readMenuColour() {
  return normalizeMenuColour(readString(MENU_COLOUR_KEY, DEFAULT_MENU_COLOUR))
}

/** Save the choice and tell any open learner shell to redraw. */
export function writeMenuColour(id) {
  const value = normalizeMenuColour(id)
  writeString(MENU_COLOUR_KEY, value)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(MENU_COLOUR_EVENT, { detail: value })) } catch { /* old browser */ }
  }
  return value
}
