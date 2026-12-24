import { orderPaperGroups } from '../../../utils/quizSections.js'

/** Which Part a block belongs to, and how a block is put in one. */

/** The block's Part id, or null when it sits outside every Part. */
export function sectionPartId(section) {
  if (!section) return null
  if (section.kind === 'passage') return section.partId ?? null
  return section.question?.partId ?? null
}

/**
 * The block, placed in `partId` (null = no Part). A passage carries the Part on
 * itself AND on each of its questions. A page break belongs to no Part.
 */
export function withSectionPart(section, partId) {
  const part = partId || null
  if (section?.kind === 'passage') {
    return {
      ...section,
      partId: part,
      passage: {
        ...section.passage,
        questions: (section.passage?.questions || []).map(q => ({ ...q, partId: part })),
      },
    }
  }
  if (!section?.question) return section
  return { ...section, question: { ...section.question, partId: part } }
}

/**
 * Where "add it at the end" lands: after the last block the teacher sees, in
 * the same section. The list is not kept in printed order (loose questions can
 * print before the sections), so the last block in it may sit at the top.
 *
 * @returns {{ index: number|null, partId: string|null }} index null = empty paper
 */
export function endOfPaper(sections = [], parts = [], ungroupedOrder = 0) {
  const known = new Set(parts.map(p => p.id))
  const partOf = section => (known.has(sectionPartId(section)) ? sectionPartId(section) : null)
  const groups = orderPaperGroups(parts, ungroupedOrder, sections.some(s => !partOf(s)))
  for (let g = groups.length - 1; g >= 0; g -= 1) {
    const partId = groups[g].type === 'part' ? groups[g].part.id : null
    for (let i = sections.length - 1; i >= 0; i -= 1) {
      if (partOf(sections[i]) === partId) return { index: i, partId }
    }
  }
  return { index: null, partId: null }
}
