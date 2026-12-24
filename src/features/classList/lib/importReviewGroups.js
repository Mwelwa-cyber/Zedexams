/**
 * What a teacher has to look at in an import, and what is only a note.
 *
 * importReviewCore says what is missing from a row. A name is all a register
 * needs, so a row with a name is READY: a missing admission number or gender
 * is a quiet note, filled in whenever it suits. What needs a person is a name
 * that was hard to read, something in the file we could not use, or a learner
 * who may be on the list already.
 */

import { isRowRemoved } from '../../../utils/importReviewCore'

const DETAIL_REASONS = ['missing_admission_number', 'missing_gender']

/** 'ready' | 'needs_checking' | 'duplicate', or null for a row taken out. */
export function reviewGroup(row) {
  if (isRowRemoved(row)) return null
  if (row.bucket === 'duplicate') return 'duplicate'
  if (row.blocking) return 'needs_checking'
  const unclear = row.bucket === 'needs_checking' || row.importWarnings?.length > 0 || row.struckThrough
  return unclear && !row.checkedByTeacher ? 'needs_checking' : 'ready'
}

export function isMissingDetails(row) {
  return !isRowRemoved(row) && DETAIL_REASONS.some((r) => row.reasons?.includes(r))
}

/** What has to be asked about a row, without the details that can wait. */
export function questionReasons(row) {
  return (row.reasons || []).filter((r) => !DETAIL_REASONS.includes(r))
}

/** Is this row still a question once it is on the class list? */
export function savesForReview(row) {
  const group = reviewGroup(row)
  return group === 'needs_checking' || (group === 'duplicate' && !row.decisionSetByTeacher)
}

/** "No admission number or gender": the note under a name, or ''. */
export function missingNote(row) {
  const missing = [
    row.reasons?.includes('missing_admission_number') ? 'admission number' : '',
    row.reasons?.includes('missing_gender') ? 'gender' : '',
  ].filter(Boolean)
  return missing.length ? `No ${missing.join(' or ')}` : ''
}

export function countReviewGroups(rows) {
  const counts = { all: rows.length, ready: 0, needs_checking: 0, duplicate: 0, missing_info: 0 }
  for (const row of rows) {
    const group = reviewGroup(row)
    if (group) counts[group] += 1
    if (isMissingDetails(row)) counts.missing_info += 1
  }
  return counts
}

/** `keepIds` stay in view: rows changed since the filter was chosen. */
export function filterReviewGroups(rows, filter, keepIds) {
  if (filter === 'all') return rows
  return rows.filter((row) => keepIds.has(row.reviewId)
    || (filter === 'missing_info' ? isMissingDetails(row) : reviewGroup(row) === filter))
}
