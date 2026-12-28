/**
 * readingPrefsCore — the learner's reading settings for a note: text size,
 * typeface and page style. Pure (no React, no DOM) so the rules are pinned
 * by a node test (readingPrefsCore.test.js).
 *
 * The choice is a DEVICE preference, kept in localStorage under one key:
 * a shared school tablet keeps whatever the last reader chose, and nothing
 * here needs a signed-in account. A missing, broken or out-of-date value
 * always reads back as the defaults, so the reader can never be left on a
 * size or font that no longer exists.
 *
 * Dark is not a page style here. The app already has a full Night palette
 * (body.theme-midnight) that every reader card is styled for; the settings
 * panel switches that, rather than inventing a second dark that the cards
 * would not match.
 */

export const READING_PREFS_KEY = 'zx:noteReading'

/** Text size steps. `scale` multiplies the note's reading text. */
export const READING_SIZES = Object.freeze([
  Object.freeze({ id: 's', label: 'Small', scale: 0.9 }),
  Object.freeze({ id: 'm', label: 'Normal', scale: 1 }),
  Object.freeze({ id: 'l', label: 'Large', scale: 1.15 }),
  Object.freeze({ id: 'xl', label: 'Extra large', scale: 1.3 }),
])

/** Typefaces. 'rounded' is the app's own pair, Andika and Lexend, so it adds no class. */
export const READING_FONTS = Object.freeze([
  Object.freeze({ id: 'rounded', label: 'Rounded' }),
  Object.freeze({ id: 'book', label: 'Book' }),
  Object.freeze({ id: 'clear', label: 'Clear' }),
])

/**
 * Page styles. New readers start on 'lines' (notebook paper lines); 'plain'
 * is the page the reader had before, still one tap away.
 */
export const READING_PAGES = Object.freeze([
  Object.freeze({ id: 'plain', label: 'Plain' }),
  Object.freeze({ id: 'lines', label: 'Lines' }),
  Object.freeze({ id: 'squares', label: 'Squares' }),
])

export const DEFAULT_READING_PREFS = Object.freeze({ size: 'm', font: 'rounded', page: 'lines' })

const pick = (list, value, fallback) => (list.some((o) => o.id === value) ? value : fallback)

/** Any input → a complete, valid prefs object. */
export function normalizeReadingPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  return {
    size: pick(READING_SIZES, src.size, DEFAULT_READING_PREFS.size),
    font: pick(READING_FONTS, src.font, DEFAULT_READING_PREFS.font),
    page: pick(READING_PAGES, src.page, DEFAULT_READING_PREFS.page),
  }
}

/** Read from a Storage-like object. Never throws. */
export function readReadingPrefs(storage) {
  try {
    const text = storage?.getItem?.(READING_PREFS_KEY)
    return normalizeReadingPrefs(text ? JSON.parse(text) : null)
  } catch {
    return normalizeReadingPrefs(null)
  }
}

/** Write to a Storage-like object. Returns false when storage refused. */
export function writeReadingPrefs(storage, prefs) {
  try {
    storage?.setItem?.(READING_PREFS_KEY, JSON.stringify(normalizeReadingPrefs(prefs)))
    return Boolean(storage?.setItem)
  } catch {
    return false
  }
}

/** The text scale for a size id (1 for anything unknown). */
export function readingScale(size) {
  return (READING_SIZES.find((o) => o.id === size) || { scale: 1 }).scale
}

/**
 * Class names for the note body. Default font and plain page add nothing;
 * the default page (lines) adds rp-page-lines.
 */
export function readingClassName(prefs) {
  const p = normalizeReadingPrefs(prefs)
  const out = []
  if (p.font !== 'rounded') out.push(`rp-font-${p.font}`)
  if (p.page !== 'plain') out.push(`rp-page-${p.page}`)
  return out.join(' ')
}
