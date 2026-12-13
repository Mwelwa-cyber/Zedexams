/**
 * questionJump — pure helpers for the Quiz Editor's question jump strip.
 *
 * The strip is one numbered chip per question. Everything it needs to know is
 * decided here so it can be tested under plain node:
 *   - which questions exist, in the order the cards are drawn;
 *   - the number each card shows (the editor's own numbering map, so a chip
 *     and its card can never disagree);
 *   - whether a question still lacks a correct answer (the review list's
 *     rule, imported — not a second copy);
 *   - which passage, if any, has to be opened before its card exists to
 *     scroll to (a collapsed passage draws none of its questions).
 *
 * Read-only: nothing here mutates a section or a question.
 */

import { questionLacksAnswer } from './reviewUtils.js'

/**
 * Flatten sections into jump items, in display order. Each item:
 *   { localId, number, needsAnswer, inPassage, sectionIndex, collapsed }
 * `collapsed` is true when the question sits in a collapsed passage.
 * Questions with no localId are skipped — there is no card to find.
 */
export function collectJumpItems(sections = [], questionNumbers = {}) {
  const items = []
  let counter = 0

  const push = (question, sectionIndex, inPassage, collapsed) => {
    if (!question) return
    counter += 1
    if (!question.localId) return
    const mapped = questionNumbers?.[question.localId]
    items.push({
      localId: question.localId,
      number: Number.isFinite(mapped) && mapped > 0 ? mapped : counter,
      needsAnswer: questionLacksAnswer(question),
      inPassage,
      sectionIndex,
      collapsed,
    })
  }

  ;(Array.isArray(sections) ? sections : []).forEach((section, sectionIndex) => {
    if (section?.kind === 'passage') {
      const collapsed = Boolean(section.passage?.collapsed)
      ;(section.passage?.questions || []).forEach(q => push(q, sectionIndex, true, collapsed))
    } else if (section?.kind === 'standalone') {
      push(section.question, sectionIndex, false, false)
    }
    // pagebreak / unknown kinds hold no question.
  })

  return items
}

/** How many items still lack a correct answer. */
export function countNeedingAnswer(items = []) {
  return items.filter(item => item.needsAnswer).length
}

/**
 * The next question lacking an answer AFTER `activeId`, wrapping round to the
 * start. With no (or an unknown) `activeId` it is the first one. Returns the
 * item, or null when every question has an answer. If the only one left is
 * the active question itself, that one is returned.
 */
export function nextNeedingAnswer(items = [], activeId = null) {
  if (!items.length) return null
  const start = items.findIndex(item => item.localId === activeId)
  for (let step = 1; step <= items.length; step += 1) {
    const item = items[(start + step + items.length) % items.length]
    if (item.needsAnswer) return item
  }
  return null
}

/**
 * Which question is "current" for a set of card positions. `tops` is
 * [{ localId, top }] in display order (top = px from the viewport top) and
 * `line` the reading line. The current question is the last card whose top is
 * at or above the line; before the first card reaches it, the first card.
 */
export function pickActiveId(tops = [], line = 0) {
  let active = null
  for (const entry of tops) {
    if (!entry || !Number.isFinite(entry.top)) continue
    if (active == null) active = entry.localId
    if (entry.top <= line) active = entry.localId
    else break
  }
  return active
}
