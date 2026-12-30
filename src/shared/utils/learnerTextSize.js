/**
 * Settings > Text size: Normal, Large or Largest, for every learner page.
 *
 * The choice lives on this device (`zs:text`), like the background and the
 * theme colour: a shared phone keeps the size that was picked on it, signed in
 * or not. It reaches the page as `data-learner-text` on <html>, and
 * shared/styles/learnerTextSize.css turns that into `--tx`, which every
 * learner font size is multiplied by when the site is built
 * (scripts/lib/textScale.mjs). Normal sets no attribute at all, so a learner
 * who never opens the setting gets exactly the page as it was.
 *
 * It is on the page only while a LEARNER page is open. Teachers have a Text
 * size of their own (utils/accessibility.js), and admin, the marketing pages
 * and Zedphonics (whose letters are already sized to fill the screen) keep
 * theirs. The "Aa" buttons on notes, quizzes and games still work, on top.
 */
import { readString, writeString } from './safeStorage.js'

export const LEARNER_TEXT_KEY = 'zs:text'
export const LEARNER_TEXT_EVENT = 'zs:text-change'
export const LEARNER_TEXT_ATTR = 'data-learner-text'
export const DEFAULT_LEARNER_TEXT = 'normal'

/** `scale` is what learnerTextSize.css gives `--tx`; a test holds them together. */
export const LEARNER_TEXT_SIZES = Object.freeze([
  Object.freeze({ id: 'normal', name: 'Normal', scale: 1 }),
  Object.freeze({ id: 'large', name: 'Large', scale: 1.15 }),
  Object.freeze({ id: 'largest', name: 'Largest', scale: 1.3 }),
])

const find = (id) => LEARNER_TEXT_SIZES.find((s) => s.id === id)

/** A stored value that is not a known size reads as Normal. */
export function normalizeLearnerText(id) {
  return find(id) ? id : DEFAULT_LEARNER_TEXT
}

export function learnerTextName(id) {
  return find(normalizeLearnerText(id)).name
}

export function readLearnerText() {
  return normalizeLearnerText(readString(LEARNER_TEXT_KEY, DEFAULT_LEARNER_TEXT))
}

/** The first part of every address a learner studies on (app/App.jsx). */
const LEARNER_PAGES = new Set([
  'daily', 'dashboard', 'dashboard-preview', 'exam-results', 'focus', 'games', 'guardian', 'lessons',
  'my-papers', 'my-subscription', 'notes', 'notifications', 'offline', 'papers', 'profile', 'progress',
  'quiz', 'quizzes', 'results', 'school-calendar', 'settings', 'setup', 'study-plan', 'study-timetable',
  'study-topic', 'subjects', 'take-quiz', 'timetable', 'topics',
])

export function isLearnerPage(pathname) {
  return LEARNER_PAGES.has(String(pathname || '').split('/')[1])
}

/**
 * Put the size on <html>, or take it off.
 * @param {{id?: string, on?: boolean}} [options] `on` false: not a learner page
 */
export function applyLearnerText({ id = readLearnerText(), on = true } = {}) {
  const value = normalizeLearnerText(id)
  const root = typeof document !== 'undefined' ? document.documentElement : null
  if (!root) return value
  if (!on || value === DEFAULT_LEARNER_TEXT) root.removeAttribute(LEARNER_TEXT_ATTR)
  else root.setAttribute(LEARNER_TEXT_ATTR, value)
  return value
}

/** Save the choice and tell the page, which changes at once (useLearnerText). */
export function writeLearnerText(id) {
  const value = normalizeLearnerText(id)
  writeString(LEARNER_TEXT_KEY, value)
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(LEARNER_TEXT_EVENT, { detail: value })) } catch { /* old browser */ }
  }
  return value
}

/**
 * A font size written in a component's own `style`, which the build step does
 * not see: `style={{ fontSize: textPx(14) }}` grows with the rest.
 */
export function textPx(px) {
  return `calc(${px}px * var(--tx, 1))`
}
