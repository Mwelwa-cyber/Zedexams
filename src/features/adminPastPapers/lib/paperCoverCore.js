/**
 * Cover pictures for the Papers list (2026-12-20) — the pure half.
 *
 * The owner asked for the coloured top of each paper card on a computer to
 * show the top of that paper's own front page, cropped, with no year chip on
 * it ("Only for pc and remove the year"). The picture is cut ONCE, by an
 * admin, from page 1 of the paper's file, and saved beside the paper as
 * `coverTop: {url, path, page, madeAtMs}`. The list never renders a PDF.
 *
 * Which papers get one, and how page 1 is cropped, are decided here so they
 * can be tested under node. The rendering and the upload live in
 * `../services/paperCoverService.js`.
 *
 * Pure: no React, no Firebase.
 */

/** How much of page 1 the picture keeps, from the top: the paper's heading. */
export const COVER_TOP_FRACTION = 0.3

/** Width the picture is saved at. A computer card is about 260px wide. */
export const COVER_WIDTH = 720

/**
 * Where to cut page 1 and how big to save it.
 * @param {number} width  the rendered page's width in pixels
 * @param {number} height the rendered page's height in pixels
 * @returns {null | {sx, sy, sw, sh, dw, dh}}
 */
export function coverCropRect(width, height) {
  const w = Number(width)
  const h = Number(height)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null
  const sh = Math.max(1, Math.round(h * COVER_TOP_FRACTION))
  const dw = Math.min(COVER_WIDTH, Math.round(w))
  const dh = Math.max(1, Math.round((sh * dw) / w))
  return { sx: 0, sy: 0, sw: Math.round(w), sh, dw, dh }
}

/**
 * The paper's question-paper files, in the shape `openPaperPages` reads. The
 * mark scheme is never used. A legacy paper keeps its PDF at `pdfPath`.
 */
export function coverAssets(paper) {
  const assets = (Array.isArray(paper?.assets) ? paper.assets : []).filter((a) => a && a.role !== 'mark-scheme' && a.path)
  if (assets.length) return assets
  if (typeof paper?.pdfPath === 'string' && paper.pdfPath) {
    return [{ path: paper.pdfPath, contentType: 'application/pdf', role: 'paper', filename: paper.pdfFilename || 'paper.pdf' }]
  }
  return []
}

/** True when the paper already has a saved cover picture. */
export function hasCover(paper) {
  return typeof paper?.coverTop?.url === 'string' && paper.coverTop.url.length > 0
}

/**
 * The published papers to make a picture for: every one with a file, and
 * (unless `redo`) without a picture yet. Drafts and archived papers are left
 * out; they are not on the list.
 */
export function papersNeedingCover(papers, { redo = false } = {}) {
  return (Array.isArray(papers) ? papers : []).filter((p) => p
    && p.id
    && (p.status || 'draft') === 'published'
    && coverAssets(p).length > 0
    && (redo || !hasCover(p)))
}

/** "Made 12 cover pictures. 2 could not be made." */
export function coverRunSummary({ made = 0, failed = 0 } = {}) {
  const m = `Made ${made} cover picture${made === 1 ? '' : 's'}.`
  if (!failed) return m
  return `${m} ${failed} could not be made.`
}
