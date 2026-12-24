/**
 * The rules behind the /admin/papers list: what counts as waiting for a quiz
 * or a source, and what the search box and the three filters keep.
 *
 * Every number on the page and the list it opens ask the same question here,
 * so "3 with no source" always lists three.
 */
import { SUBJECTS } from '../../../config/curriculum.js'
import {
  SOURCE_CONFIDENCE, isOfficialSource, normalizeSourceConfidence, paperNumberLabel, paperSourceLabel,
} from '../../../config/paperSources.js'
import { hasReadablePaperSource } from '../../../shared/utils/publishedPaperAssets.js'
import { QUIZ_STATUSES, derivePaperQuizStatus } from '../../../utils/pastPaperQuizStatus.js'

export const statusOf = (paper) => paper?.status || 'draft'

export const subjectName = (paper) => SUBJECTS.find((s) => s.id === paper?.subject)?.label || paper?.subject || ''

/** Has something a learner could open. A draft somebody started and left does not. */
export const hasFile = (paper) => hasReadablePaperSource(paper)

/** Nobody has said where this paper comes from. */
export function hasNoSource(paper) {
  return normalizeSourceConfidence(paper?.sourceConfidence) === SOURCE_CONFIDENCE.UNKNOWN
    || !paperSourceLabel(paper?.source)
}

/**
 * Live, and nothing on it says whether it is a real ECZ paper or a mock.
 * Learners can open it all the same: a missing source has never hidden one.
 */
export const needsSource = (paper) => statusOf(paper) === 'published' && hasNoSource(paper)

/** Has a paper to make a quiz from, and no quiz yet. */
export const needsQuiz = (paper) => hasFile(paper) && derivePaperQuizStatus(paper) === QUIZ_STATUSES.PENDING

const haystack = (paper) => [
  paper.title, `grade ${paper.grade}`, subjectName(paper), paper.year,
  paperNumberLabel(paper.paperNumber), paperSourceLabel(paper.source), paper.session, paper.examBoard,
].filter(Boolean).join(' ').toLowerCase()

/** Every word typed must be somewhere in the title, grade, subject, year or source. */
export function matchesSearch(paper, search) {
  const words = String(search || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const text = haystack(paper)
  return words.every((word) => text.includes(word))
}

export function filterPapers(papers, { q = '', status = 'all', quiz = 'all', source = 'all' } = {}) {
  return (papers || []).filter((p) => {
    if (status !== 'all' && statusOf(p) !== status) return false
    if (quiz === QUIZ_STATUSES.PENDING && !needsQuiz(p)) return false
    if (quiz === QUIZ_STATUSES.ATTACHED && derivePaperQuizStatus(p) !== QUIZ_STATUSES.ATTACHED) return false
    if (source === 'unknown' && !needsSource(p)) return false
    if (source === 'official' && !isOfficialSource(p.source)) return false
    if (source === 'mock' && (hasNoSource(p) || isOfficialSource(p.source))) return false
    return matchesSearch(p, q)
  })
}
