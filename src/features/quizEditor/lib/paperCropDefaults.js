/**
 * Two small decisions the Quiz Editor makes for quizzes built from a past
 * paper. Pure, so they can be pinned by a plain `node` test.
 *
 * 1. WHICH PAGE "Crop from paper" opens on.
 *    A question the importer located carries the page it was printed on
 *    (`figureMeta.sourcePage` / `sourcePage`), and that page wins. A question
 *    an admin added by hand has no page at all — before this, such a question
 *    offered no "Crop from paper" button, so every figure in a hand-built quiz
 *    had to be photographed and uploaded separately. Now it opens on the page
 *    the admin last cropped from in this editing session (papers are cropped
 *    front to back, so that is nearly always the right page or the one before
 *    it), and on page 1 only when nothing has been cropped yet. The modal's
 *    Prev/Next buttons cover the rest.
 *
 * 2. WHERE a question's first picture sits.
 *    `imagePosition: null` means "above the text" everywhere it is rendered,
 *    and every stored quiz relies on that, so the default itself is not
 *    changed. But an ECZ paper prints the figure BELOW the question, so on a
 *    past-paper quiz a question that had no picture and gets its first one is
 *    set to 'below'. A position the admin already chose is never overwritten,
 *    and replacing an existing picture keeps whatever position it had.
 *
 * 3. WHERE the crop box starts.
 *    `figureMeta.box` is a region of the paper's page, in fractions. It gets
 *    there two ways: the importer located the figure (a guess, so the modal
 *    pads it a little), or an admin cropped the figure from the paper by hand
 *    (`manual: true` — the exact region, opened as it was left). Before this,
 *    a hand crop recorded nothing, so "From page" on a question whose picture
 *    needed a second try opened a generic box on whichever page was cropped
 *    last, and the admin drew the same rectangle again.
 *    Two cases get NO box, and fall back to the modal's centred default:
 *    another page of the paper (the box only means something on its own
 *    page), and "Crop" on the picture itself once that picture IS the hand
 *    crop — page fractions laid over an already-cropped picture select
 *    nothing sensible.
 */

/**
 * @param {object} args
 * @param {unknown} args.sourcePage   page recorded on the question/passage, if any
 * @param {unknown} args.rememberedPage page last cropped from in this session
 * @returns {number} a 1-based page number
 */
export function resolveCropStartPage({ sourcePage, rememberedPage } = {}) {
  for (const candidate of [sourcePage, rememberedPage]) {
    const page = Number.parseInt(candidate, 10)
    if (Number.isInteger(page) && page >= 1) return page
  }
  return 1
}

/**
 * @param {object} args
 * @param {boolean} args.isPastPaperQuiz quiz is linked to an uploaded past paper
 * @param {string}  args.previousImageUrl the question's picture before this upload
 * @param {string|null|undefined} args.currentPosition the stored imagePosition
 * @returns {string|null} the imagePosition to store
 */
export function imagePositionForUpload({ isPastPaperQuiz, previousImageUrl, currentPosition } = {}) {
  if (currentPosition) return currentPosition
  if (isPastPaperQuiz && !previousImageUrl) return 'below'
  return currentPosition ?? null
}

function usableBox(box) {
  if (!box || typeof box !== 'object') return null
  const x = Number(box.x)
  const y = Number(box.y)
  const w = Number(box.w)
  const h = Number(box.h)
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null
  return { x, y, w, h }
}

function usablePage(value) {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 ? page : null
}

/**
 * @param {object} args
 * @param {object|null} args.source the question/passage the crop was opened from
 * @param {number|null} args.page   the paper page shown (null = cropping the picture itself)
 * @returns {{ box: {x:number,y:number,w:number,h:number}, exact: boolean } | null}
 *   `exact` — the region an admin cropped by hand; open it unpadded.
 */
export function resolveInitialCropBox({ source, page } = {}) {
  const meta = source?.figureMeta
  const box = usableBox(meta?.box)
  if (!box) return null
  const manual = meta.manual === true
  if (page == null) return manual ? null : { box, exact: false }
  const recordedPage = usablePage(meta.sourcePage) ?? usablePage(source?.sourcePage)
  if (usablePage(page) == null || usablePage(page) !== recordedPage) return null
  return { box, exact: manual }
}

const round4 = (n) => Math.round(n * 10000) / 10000

/**
 * The figureMeta to record after an admin crops a figure out of the paper.
 * Returns null when there is nothing usable to record (the caller then leaves
 * whatever was stored alone).
 *
 * @param {object} args
 * @param {unknown} args.page 1-based page the crop was taken from
 * @param {object}  args.rect the crop rectangle, fractions of the page
 */
export function figureMetaAfterPaperCrop({ page, rect } = {}) {
  const sourcePage = usablePage(page)
  const box = usableBox(rect)
  if (sourcePage == null || sourcePage > 9999 || !box) return null
  const x = Math.min(1, Math.max(0, box.x))
  const y = Math.min(1, Math.max(0, box.y))
  const w = Math.min(1 - x, box.w)
  const h = Math.min(1 - y, box.h)
  if (w <= 0 || h <= 0) return null
  return {
    sourcePage,
    box: { x: round4(x), y: round4(y), w: round4(w), h: round4(h) },
    manual: true,
  }
}
