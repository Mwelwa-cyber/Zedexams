/**
 * The name, description and address Google and a shared link show for one past
 * paper. Used by the build, which writes a small page for every published
 * paper (scripts/prerenderPapers.mjs), so it must run in plain node.
 *
 * Only what is known is said: a paper with no recorded source is not called an
 * ECZ paper, and questions are only offered when its quiz is open.
 */
import { PAPER_SUBJECTS } from '../../config/curriculum.js'
import { getPaperSource, paperNumberLabel } from '../../config/paperSources.js'

/** `/papers/<id>/<slug>`, or `/papers/<id>` for a paper with no slug. */
export function paperPagePath(paper) {
  return `/papers/${paper.id}${paper.slug ? `/${paper.slug}` : ''}`
}

export function paperPageWords(paper) {
  const subject = PAPER_SUBJECTS.find((s) => s.id === paper.subject)?.label || ''
  const name = [paper.grade && `Grade ${paper.grade}`, subject, paper.year].filter(Boolean).join(' ')
  const from = getPaperSource(paper.source)?.label
  const number = paperNumberLabel(paper.paperNumber)
  const first = [`${name || paper.title} past paper`, number && number.toLowerCase() !== subject.toLowerCase() && number, from]
    .filter(Boolean).join(', ')
  const next = paper.quizStatus === 'attached' && paper.quizId
    ? 'Practise questions from it on your phone and see your mark.'
    : 'Read it on your phone with a free account.'
  return { title: paper.title || `${name} past paper`, description: `${first}. ${next}` }
}
