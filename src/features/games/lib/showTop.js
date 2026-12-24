/**
 * A ref for a screen that replaces a longer one: the page keeps its scroll
 * position, so without this the new screen can open with its top (the score,
 * the first question) above the glass. A stable function, so React calls it
 * once per mount. Does nothing when the top is already showing.
 */
export function showTop(node) {
  if (node?.getBoundingClientRect && node.getBoundingClientRect().top < 0) node.scrollIntoView?.({ block: 'start' })
}
