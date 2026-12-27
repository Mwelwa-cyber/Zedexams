/**
 * A paper that would not open: is it gone, or is the connection bad?
 *
 * The database REFUSES a paper that was removed, is a draft or never existed;
 * it does not say "missing". So a refusal means gone, and anything else (no
 * signal, a timeout) is the connection's fault and worth trying again. The one
 * refusal that is not about the paper is a phone whose check-in with the
 * server had not finished: then the list of papers is refused too, or still
 * has this paper in it, and Try again is the right answer.
 *
 * Pure: the caller passes the list loader (test:paper-gone).
 */
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus.js'

export const isRefused = (err) => /(^|\/)permission-denied$/.test(String(err?.code || ''))

/** The newest paper with a quiz, to offer in place of one that is gone. */
export function newestWithQuiz(papers) {
  return (Array.isArray(papers) ? papers : [])
    .filter((p) => p?.id && paperQuizIsAttached(p))
    .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0))[0] || null
}

/** What the screen for a paper that is gone offers next, "Practise Grade 7 Mathematics 2025", or null. A teacher is told "Open". */
export function insteadLabel(paper, subjectLabel, verb = 'Practise') {
  if (!paper) return null
  return [verb, paper.grade && `Grade ${paper.grade}`, subjectLabel, paper.year].filter(Boolean).join(' ')
}

/**
 * @param {Error|null} err what the read failed with; null when it answered "no such paper"
 * @returns {Promise<{instead: object|null}|null>} null: not gone, keep Try again
 */
export async function findOutIfGone(err, paperId, loadPapers) {
  if (err && !isRefused(err)) return null
  try {
    const papers = await loadPapers()
    if (err && papers.some((p) => p.id === paperId)) return null
    return { instead: newestWithQuiz(papers) }
  } catch {
    return err ? null : { instead: null }
  }
}
