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
