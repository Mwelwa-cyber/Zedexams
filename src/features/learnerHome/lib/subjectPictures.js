/**
 * The owner's subject pictures (cut from their own design, Dec 2026): each is
 * an illustration already sitting on its rounded coloured tile, ~5 KB WebP.
 * Keyed by curriculum subject id. A subject without one keeps a line icon.
 *
 * Read by Home's My subjects tiles and by the sidebar's Terms list, so both
 * show a subject with the same picture.
 */
export const SUBJECT_PICTURE_BASE = '/assets/learner/subject-tiles'

export const SUBJECT_PICTURES = Object.freeze({
  english: 'english',
  mathematics: 'mathematics',
  science: 'integrated-science',
  'social-studies': 'social-studies',
  technology: 'technology',
  'expressive-arts': 'expressive-arts',
  'home-economics': 'home-economics',
})

/** The picture's URL for a subject id, or null when it has none. */
export function subjectPictureUrl(subjectId) {
  const stem = SUBJECT_PICTURES[subjectId]
  return stem ? `${SUBJECT_PICTURE_BASE}/${stem}.webp` : null
}

/**
 * The picture for a subject named by its topic-quiz catalog slug
 * ("integrated-science", "technology-studies"): the slug is the picture's
 * name, its curriculum id, or starts with the picture's name. Null otherwise.
 */
export function subjectPictureForSlug(slug) {
  if (!slug) return null
  if (SUBJECT_PICTURES[slug]) return subjectPictureUrl(slug)
  const id = Object.keys(SUBJECT_PICTURES).find((k) => {
    const stem = SUBJECT_PICTURES[k]
    return stem === slug || String(slug).startsWith(`${stem}-`)
  })
  return id ? subjectPictureUrl(id) : null
}
