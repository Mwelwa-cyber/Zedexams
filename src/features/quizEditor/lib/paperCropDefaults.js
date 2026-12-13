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
 *    and every stored quiz relies on that, so what null MEANS is not changed.
 *    The editor's default is 'below': a question that had no figure and gets
 *    its first one (an upload, a crop from the paper or a library diagram) is
 *    set to 'below', on every quiz. A position the admin already chose is
 *    never overwritten, and replacing an existing figure keeps whatever
 *    position it had (null stays null, i.e. above).
 *
 * 3. WHERE the crop box starts.
 *    A question carries the region its picture was cut from
 *    (`figureMeta: { sourcePage, box }`). The importer writes it for figures
 *    it located; a crop made by hand used to record nothing, so re-cropping a
 *    hand-cropped picture started from the generic centred box every time.
 *    Now a crop from the paper records its page and region, and the next crop
 *    of that question opens on exactly that region. The box only means
 *    anything on the page it was recorded for; on any other page, and for a
 *    question with no record, the modal keeps its centred default.
 *
 *    The modal PADS the box it is given (an importer's box hugs the figure),
 *    so the box stored for a hand crop is the slightly smaller one whose
 *    padded form is the region the admin drew — otherwise each re-crop would
 *    open a little larger than the last.
 *
 * 4. AN OPTION'S PICTURE cropped from the paper.
 *    The choices of one question are printed side by side, so once option A
 *    has been cropped, option B's crop opens on the same page with the box
 *    where A's was: the admin slides it across instead of redrawing it. That
 *    memory is for ONE question and lasts only while the editor is open —
 *    nothing is stored on the quiz for it. The first option of a question
 *    opens where the question's own picture was cut from (the choices are
 *    printed right under it), else on the page last cropped from.
 */
import { DEFAULT_CROP_PADDING, padAndClampBox } from '../../../utils/paperFigureAttachCore.js'

function finiteBox(box) {
  if (!box || typeof box !== 'object') return null
  const x = Number(box.x)
  const y = Number(box.y)
  const w = Number(box.w)
  const h = Number(box.h)
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null
  return { x, y, w, h }
}

function pageNumber(value) {
  const page = Number.parseInt(value, 10)
  return Number.isInteger(page) && page >= 1 ? page : null
}

/** The page a question/passage's figure is recorded on, or null. */
export function recordedFigurePage(source) {
  return pageNumber(source?.figureMeta?.sourcePage) ?? pageNumber(source?.sourcePage)
}

/**
 * The box the crop modal should open on, or null for its centred default.
 * `page` is the paper page being shown; null/undefined means the crop is of
 * the question's own picture, not of a paper page, where a page-relative box
 * means nothing.
 */
export function resolveInitialCropBox({ source, page, fromPaper = false } = {}) {
  if (!fromPaper) return null
  const shown = pageNumber(page)
  if (shown == null || shown !== recordedFigurePage(source)) return null
  return finiteBox(source?.figureMeta?.box)
}

/**
 * The box to STORE for a region the admin drew (fractions of the page), such
 * that padAndClampBox(stored) is that region again. Null for an unusable rect.
 */
export function boxForDrawnRegion(rect, padding = DEFAULT_CROP_PADDING) {
  const box = finiteBox(rect)
  if (!box) return null
  const x0 = Math.max(0, box.x)
  const y0 = Math.max(0, box.y)
  const x1 = Math.min(1, box.x + box.w)
  const y1 = Math.min(1, box.y + box.h)
  if (x1 <= x0 || y1 <= y0) return null
  const pad = Math.max(0, Number(padding) || 0)
  const w = (x1 - x0) / (1 + 2 * pad)
  const h = (y1 - y0) / (1 + 2 * pad)
  return { x: x0 + w * pad, y: y0 + h * pad, w, h }
}

/**
 * The figureMeta to record after a crop, or null when nothing should be
 * recorded (the crop was of the question's own picture, or the page/region is
 * unusable) — in which case whatever is already recorded is left alone.
 */
export function figureMetaForCrop({ fromPaper, page, rect } = {}) {
  if (!fromPaper) return null
  const sourcePage = pageNumber(page)
  const box = boxForDrawnRegion(rect)
  if (sourcePage == null || !box) return null
  // `manual` says the region is an admin's own crop, not the importer's guess.
  // It only changes what the modal CALLS the box ("Last crop", not
  // "Auto-detect"); where the box opens is the same either way.
  return { sourcePage, box, manual: true }
}

/**
 * True when the box resolveInitialCropBox returns for the same arguments is a
 * region an admin cropped by hand. A box recorded before the `manual` marker
 * existed reads as false, whoever drew it.
 */
export function initialCropBoxIsOwn({ source, page, fromPaper = false } = {}) {
  return source?.figureMeta?.manual === true
    && resolveInitialCropBox({ source, page, fromPaper }) != null
}

/**
 * What to remember after an option's picture is cropped from the paper, or
 * null when there is nothing usable to remember.
 */
export function rememberOptionCrop({ questionKey, page, rect } = {}) {
  const key = questionKey == null ? '' : String(questionKey)
  const sourcePage = pageNumber(page)
  const box = boxForDrawnRegion(rect)
  if (!key || sourcePage == null || !box) return null
  return { questionKey: key, page: sourcePage, box }
}

function rememberedForQuestion(remembered, questionKey) {
  if (!remembered || questionKey == null || String(questionKey) === '') return null
  return remembered.questionKey === String(questionKey) ? remembered : null
}

/**
 * The page an option crop opens on: where this question's previous option was
 * cropped, else the question's recorded page, else the page last cropped from,
 * else page 1.
 */
export function resolveOptionCropStartPage({ questionKey, source, remembered, rememberedPage } = {}) {
  const own = rememberedForQuestion(remembered, questionKey)
  return resolveCropStartPage({
    sourcePage: pageNumber(own?.page) ?? recordedFigurePage(source),
    rememberedPage,
  })
}

/**
 * The box an option crop opens on, for the page being shown: this question's
 * previous option region when it was cut from that page, else the region of
 * the question's own picture, else null (the modal's centred default).
 */
export function resolveOptionCropBox({ questionKey, source, remembered, page } = {}) {
  const shown = pageNumber(page)
  if (shown == null) return null
  const own = rememberedForQuestion(remembered, questionKey)
  if (own && pageNumber(own.page) === shown) {
    const box = finiteBox(own.box)
    if (box) return box
  }
  return resolveInitialCropBox({ source, page: shown, fromPaper: true })
}

/**
 * True when the box resolveOptionCropBox returns for the same arguments is the
 * admin's own crop: this question's previous option region (always drawn by
 * hand), or a hand-cropped region of the question's own picture.
 */
export function optionCropBoxIsOwn({ questionKey, source, remembered, page } = {}) {
  const shown = pageNumber(page)
  if (shown == null) return false
  const own = rememberedForQuestion(remembered, questionKey)
  if (own && pageNumber(own.page) === shown && finiteBox(own.box)) return true
  return initialCropBoxIsOwn({ source, page: shown, fromPaper: true })
}

export { padAndClampBox }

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

/** Where the editor puts a question's first figure. */
export const DEFAULT_IMAGE_POSITION = 'below'

/**
 * @param {object} args
 * @param {unknown} args.previousImageUrl the question's figure before this one
 *   (an image URL or a library diagram); falsy when it had none
 * @param {string|null|undefined} args.currentPosition the stored imagePosition
 * @returns {string|null} the imagePosition to store
 */
export function imagePositionForUpload({ previousImageUrl, currentPosition } = {}) {
  if (currentPosition) return currentPosition
  if (!previousImageUrl) return DEFAULT_IMAGE_POSITION
  return null
}
