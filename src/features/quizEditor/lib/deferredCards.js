/**
 * deferredCards — pure rules for drawing question cards only when they are
 * about to be seen.
 *
 * ## Why
 *
 * An open question card mounts up to seven rich-text editors (instructions,
 * question, four options, explanation), each a Tiptap instance with its own
 * toolbar. A 40-question paper opened with every card drawn builds ~280
 * editors in one go, on the main thread, before the page can respond. That
 * is the long freeze when a quiz is opened to work on it.
 *
 * So the list draws the first few cards at once and a light placeholder for
 * the rest. A placeholder turns into the real card when it scrolls near the
 * screen, or when a jump (review list, jump strip, checklist) asks for it.
 * Once drawn, a card stays drawn: unmounting would drop the editor's cursor
 * and undo history.
 *
 * Read-only: nothing here changes a section or a question. View state only.
 */

/** Cards drawn straight away, in display order, before any scrolling. */
export const EAGER_CARD_COUNT = 3

/**
 * How far ahead of the screen a placeholder turns into its card. A screen and
 * a bit, so a card is ready before the teacher scrolls onto it.
 */
export const NEAR_ROOT_MARGIN = '1200px 0px 1200px 0px'

/** Placeholder heights, close to the real cards, so the page does not jump. */
export const STANDALONE_PLACEHOLDER_HEIGHT = 640
export const PASSAGE_PLACEHOLDER_BASE_HEIGHT = 520
export const PASSAGE_QUESTION_PLACEHOLDER_HEIGHT = 560

/**
 * True when this browser can tell us a card is near the screen. Without an
 * IntersectionObserver (old WebViews, jsdom) every card is drawn at once,
 * exactly as before.
 */
export function canDeferCards(win = (typeof window !== 'undefined' ? window : undefined)) {
  return Boolean(win && typeof win.IntersectionObserver === 'function')
}

/** Ids of the first `count` sections, in the order they are shown. */
export function eagerSectionIds(sectionsInOrder = [], count = EAGER_CARD_COUNT) {
  return (Array.isArray(sectionsInOrder) ? sectionsInOrder : [])
    .filter(section => section && section.id)
    .slice(0, Math.max(0, count))
    .map(section => section.id)
}

/**
 * Add ids to the set of drawn cards. Returns the SAME set when nothing is
 * new, so a React state setter skips the re-render.
 */
export function withDrawn(drawn, ids = []) {
  const current = drawn instanceof Set ? drawn : new Set()
  const fresh = (ids || []).filter(id => id && !current.has(id))
  if (!fresh.length) return current
  const next = new Set(current)
  fresh.forEach(id => next.add(id))
  return next
}

/** The question localIds a section holds (one for a standalone card). */
export function sectionQuestionIds(section) {
  if (!section) return []
  if (section.kind === 'passage') {
    return (section.passage?.questions || [])
      .map(question => question?.localId)
      .filter(Boolean)
  }
  return section.question?.localId ? [section.question.localId] : []
}

/** The id of the section holding a question, or null. */
export function sectionIdForQuestion(sections = [], localId) {
  if (!localId) return null
  const section = (Array.isArray(sections) ? sections : [])
    .find(entry => entry && sectionQuestionIds(entry).includes(localId))
  return section ? section.id : null
}

/** Rough height of the real card, for its placeholder. */
export function placeholderHeight(section) {
  if (section?.kind === 'passage') {
    if (section.passage?.collapsed) return 120
    const count = (section.passage?.questions || []).length
    return PASSAGE_PLACEHOLDER_BASE_HEIGHT + count * PASSAGE_QUESTION_PLACEHOLDER_HEIGHT
  }
  return STANDALONE_PLACEHOLDER_HEIGHT
}

/**
 * Whether a section's card is drawn now. Drawn when the browser cannot defer,
 * when it is one of the first cards, or once it has been near the screen.
 */
export function isCardDrawn({ sectionId, canDefer, eagerIds, drawn }) {
  if (!canDefer) return true
  if (eagerIds?.includes(sectionId)) return true
  return Boolean(drawn?.has(sectionId))
}

/**
 * A teacher who adds or pastes in a question expects to see it at once, but
 * an import that brings in a whole paper should stay deferred. So cards that
 * appear since the last render are drawn straight away only when there are
 * few of them. The first render (no previous ids) adds nothing.
 */
export const SMALL_ADD_LIMIT = 5

export function idsToDrawOnAdd(previousIds, nextIds = [], limit = SMALL_ADD_LIMIT) {
  if (!Array.isArray(previousIds)) return []
  const before = new Set(previousIds)
  const added = (nextIds || []).filter(id => id && !before.has(id))
  return added.length > 0 && added.length <= limit ? added : []
}
