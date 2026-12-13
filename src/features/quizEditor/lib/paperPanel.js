/**
 * paperPanel — pure rules for the Quiz Editor's "paper beside the editor"
 * panel (components/PaperSidePanel.jsx). Kept here so they test under plain
 * node:
 *   - which page to show, and what Previous / Next do at either end;
 *   - the zoom steps (1 = the page fitted to the panel's width);
 *   - the page a question is known to be printed on, if any.
 *
 * Read-only: nothing here changes a question, and nothing about the panel is
 * saved on the quiz.
 */

/** Zoom steps, smallest first. 1 fits the page to the panel's width. */
export const PAPER_ZOOM_LEVELS = [1, 1.5, 2, 3]
export const PAPER_ZOOM_FIT = 1

function wholePage(value) {
  // A page is a whole number: "2.5" and "3 of 12" are not pages.
  if (typeof value === 'string' && !/^\s*\d+\s*$/.test(value)) return null
  const page = typeof value === 'number' ? value : Number.parseInt(value, 10)
  return Number.isInteger(page) && page >= 1 ? page : null
}

function knownCount(pageCount) {
  return Number.isInteger(pageCount) && pageCount >= 1 ? pageCount : null
}

/**
 * The page to show for a requested one. Anything that is not a page becomes
 * page 1; a page past the end becomes the last page when the count is known.
 * An unknown count (still loading, or the count failed) clamps the low end only.
 */
export function clampPaperPage(page, pageCount = null) {
  const wanted = wholePage(page) ?? 1
  const count = knownCount(pageCount)
  return count ? Math.min(wanted, count) : wanted
}

/** The page `delta` steps away, kept inside the paper. */
export function stepPaperPage(page, delta, pageCount = null) {
  const step = Number.isInteger(delta) ? delta : 0
  return clampPaperPage(Math.max(1, clampPaperPage(page, pageCount) + step), pageCount)
}

export function canStepPaperPage(page, delta, pageCount = null) {
  return stepPaperPage(page, delta, pageCount) !== clampPaperPage(page, pageCount)
}

/** "Page 3 of 12", or "Page 3" while the count is unknown. */
export function paperPageLabel(page, pageCount = null) {
  const shown = clampPaperPage(page, pageCount)
  const count = knownCount(pageCount)
  return count ? `Page ${shown} of ${count}` : `Page ${shown}`
}

/** The nearest zoom step to a value; anything unusable is fit-to-width. */
export function normalizePaperZoom(zoom) {
  const value = Number(zoom)
  if (!Number.isFinite(value) || value <= 0) return PAPER_ZOOM_FIT
  return PAPER_ZOOM_LEVELS.reduce((best, level) => (
    Math.abs(level - value) < Math.abs(best - value) ? level : best
  ), PAPER_ZOOM_LEVELS[0])
}

/** One zoom step in (direction > 0) or out (direction < 0), held at the ends. */
export function stepPaperZoom(zoom, direction) {
  const index = PAPER_ZOOM_LEVELS.indexOf(normalizePaperZoom(zoom))
  const next = index + (direction > 0 ? 1 : direction < 0 ? -1 : 0)
  return PAPER_ZOOM_LEVELS[Math.min(PAPER_ZOOM_LEVELS.length - 1, Math.max(0, next))]
}

export function canStepPaperZoom(zoom, direction) {
  return stepPaperZoom(zoom, direction) !== normalizePaperZoom(zoom)
}

/** "100%" for fit-to-width, "150%", … */
export function paperZoomLabel(zoom) {
  return `${Math.round(normalizePaperZoom(zoom) * 100)}%`
}

/**
 * The page of the paper a question is known to sit on, or null.
 *
 * Two places record one: a picture cropped from the paper
 * (`figureMeta.sourcePage`) and the importer (`sourcePage`). The importer's
 * field needs care — imports made before the printed number had its own
 * field stored the QUESTION NUMBER in `sourcePage` as a string, so a string
 * there counts as a page only when `sourceQuestionNumber` is also present
 * (the same rule the card's "p.3" badge uses). A question typed by hand with
 * no cropped picture has no known page.
 */
export function questionPaperPage(question) {
  if (!question || typeof question !== 'object') return null
  const cropped = wholePage(question.figureMeta?.sourcePage)
  if (cropped) return cropped
  const raw = question.sourcePage
  if (typeof raw === 'number') return wholePage(raw)
  if (typeof raw === 'string' && Number.isFinite(question.sourceQuestionNumber)) return wholePage(raw)
  return null
}
