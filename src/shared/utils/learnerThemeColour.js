/**
 * The learner's theme colour (2026-12): the one colour of every learner page's
 * buttons, links and picked things, and of the side menu on a computer.
 *
 * The owner chose Teal as the main colour in place of the orange, with Royal
 * blue, Purple and Green for learners to pick in Settings > Theme colour. The
 * choice lives on this device (`zs:theme`), like the background. The colours
 * themselves are in shared/styles/learnerThemes.css, keyed by the
 * `data-learner-theme` attribute this file puts on <html>.
 *
 * It replaced Settings > Menu colour (Light navy, Soft orange, White), which
 * coloured the side menu alone. That choice (`zs:menu`) is no longer read, so
 * everyone starts on Teal; it is left on the device, not deleted.
 */
import { readString, writeString } from './safeStorage.js'

export const LEARNER_THEME_KEY = 'zs:theme'
export const LEARNER_THEME_EVENT = 'zs:theme-change'
export const DEFAULT_LEARNER_THEME = 'teal'

export const LEARNER_THEMES = Object.freeze([
  Object.freeze({ id: 'teal', name: 'Teal', desc: 'The ZedExams colour' }),
  Object.freeze({ id: 'blue', name: 'Royal blue', desc: 'Bright and strong' }),
  Object.freeze({ id: 'purple', name: 'Purple', desc: 'Deep and bold' }),
  Object.freeze({ id: 'green', name: 'Green', desc: 'Dark leaf green' }),
])

const IDS = new Set(LEARNER_THEMES.map((t) => t.id))

/** A stored value that is not a known theme reads as the default. */
export function normalizeLearnerTheme(id) {
  return IDS.has(id) ? id : DEFAULT_LEARNER_THEME
}

export function learnerThemeName(id) {
  return LEARNER_THEMES.find((t) => t.id === normalizeLearnerTheme(id)).name
}

export function readLearnerTheme() {
  return normalizeLearnerTheme(readString(LEARNER_THEME_KEY, DEFAULT_LEARNER_THEME))
}

/**
 * Put a theme on <html>, so pages drawn outside the learner shell (a quiz, a
 * paper) have it too. Teal is the stylesheet's own default and needs none.
 */
export function applyLearnerTheme(id = readLearnerTheme()) {
  const value = normalizeLearnerTheme(id)
  const root = typeof document !== 'undefined' ? document.documentElement : null
  if (!root) return value
  if (value === DEFAULT_LEARNER_THEME) root.removeAttribute('data-learner-theme')
  else root.setAttribute('data-learner-theme', value)
  return value
}

/** Save the choice, colour the page at once, and tell any open screen. */
export function writeLearnerTheme(id) {
  const value = applyLearnerTheme(id)
  writeString(LEARNER_THEME_KEY, value)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(LEARNER_THEME_EVENT, { detail: value })) } catch { /* old browser */ }
  }
  return value
}
