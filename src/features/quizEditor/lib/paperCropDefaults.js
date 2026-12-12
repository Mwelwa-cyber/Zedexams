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
