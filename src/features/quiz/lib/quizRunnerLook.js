/**
 * Small pure helpers for the quiz runner's look (2026-12-20 redesign).
 *
 * The runner's top bar now says where the learner is ("Question 3 of 10")
 * and Zed says one short line under the question. Both are worked out here
 * so the wording can be tested without mounting the 2,400-line runner.
 */

/**
 * "Question 3 of 10", or "Questions 4 to 7 of 10" for a reading passage
 * that carries several questions on one page.
 *
 * @param {string[]} pageIds  ids of the questions on the page being shown
 * @param {string[]} allIds   ids of every question in the quiz, in order
 * @param {number} sectionIndex  0-based page index (fallback only)
 * @param {number} sectionCount  number of pages (fallback only)
 */
export function questionPositionLabel(pageIds, allIds, sectionIndex, sectionCount) {
  const total = Array.isArray(allIds) ? allIds.length : 0
  const positions = (Array.isArray(pageIds) ? pageIds : [])
    .map(id => allIds.indexOf(id))
    .filter(i => i >= 0)
    .sort((a, b) => a - b)
  if (!total || !positions.length) {
    return `Part ${sectionIndex + 1} of ${Math.max(sectionCount, sectionIndex + 1)}`
  }
  const first = positions[0] + 1
  const last = positions[positions.length - 1] + 1
  if (first === last) return `Question ${first} of ${total}`
  return `Questions ${first} to ${last} of ${total}`
}

/**
 * Zed's line under the question. It speaks about how far the learner has
 * got, never about right or wrong, so it is the same in practice and in an
 * exam (where the runner must not hint at a verdict).
 */
export function zedNudgeText(answered, total) {
  const done = Math.max(0, Number(answered) || 0)
  const all = Math.max(0, Number(total) || 0)
  if (done === 0) return 'Take your time. Read every choice before you pick.'
  if (all > 0 && done >= all) return 'Every question has an answer. Press Submit when you are ready.'
  return `Keep going! You have answered ${done} of ${all}.`
}
