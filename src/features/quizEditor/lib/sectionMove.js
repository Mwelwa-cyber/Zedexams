/**
 * sectionMove — what ↑ and ↓ on a question card do in the Quiz Editor.
 *
 * sections[] is one flat list, but the page draws it in groups: ungrouped
 * cards first, then each Part. Swapping with the neighbour in the flat list
 * could swap with a card in another Part, which changes nothing on screen (or
 * moves the wrong card). A card therefore swaps with the nearest card of its
 * OWN group, and stops at the group's ends.
 */

export function sectionPartOf(section) {
  if (section?.kind === 'passage') return section.partId ?? null
  return section?.question?.partId ?? null
}

/** Index of the card it would swap with, or -1 at the end of its group. */
export function moveTargetIndex(sections = [], index, direction) {
  if (!sections[index]) return -1
  const step = direction < 0 ? -1 : 1
  const partId = sectionPartOf(sections[index]) || null
  for (let i = index + step; i >= 0 && i < sections.length; i += step) {
    if ((sectionPartOf(sections[i]) || null) === partId) return i
  }
  return -1
}

/** Returns the same array when there is nowhere to move. */
export function moveSectionInGroup(sections = [], index, direction) {
  const target = moveTargetIndex(sections, index, direction)
  if (target < 0) return sections
  const next = [...sections]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}
