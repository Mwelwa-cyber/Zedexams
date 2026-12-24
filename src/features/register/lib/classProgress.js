/**
 * src/utils/classProgress.js
 *
 * Aggregate a class's marking records into a per-learner progress view:
 * each learner's percentage in every record, their average, and the class
 * average per record. Pure + dependency-free (reuses classRecordMath) so
 * scripts/test-class-progress.mjs can unit-test it with node.
 */

import { hasAnyMark } from '../../../shared/utils/markSchedule.js'
import { computeRecordRows } from '../../../utils/classRecordMath.js'
import { gradeLabelForPercent } from '../../../config/grading.js'

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** True when any learner has at least one mark entered in the record. */
function isMarked(record) {
  return Object.values(record?.marks || {}).some((m) => hasAnyMark(m, record?.columns))
}

/**
 * Build the progress matrix from a class's records (newest-first as returned
 * by listRecords). Only marked records are included — empty ones add noise.
 *
 * Returns:
 *   {
 *     records: [{ id, title, term, type, classAverage }],  // oldest → newest
 *     learners: [{ rosterId, fullName }],                  // sorted by name
 *     cells: { [rosterId]: { [recordId]: { percentage, gradeLabel } } },
 *     averages: { [rosterId]: number | null },             // mean % across present records
 *   }
 * A learner with no marks in a record has no cell for it, and one with none in
 * any record has a null average: nothing was scored, so nothing reads as 0%.
 */
export function buildClassProgress(allRecords) {
  const records = (allRecords || []).filter(isMarked)
  // Present oldest → newest so a row reads as a trend left-to-right.
  records.reverse()

  const learnerName = new Map() // rosterId → fullName (latest non-empty wins)
  const cells = {}
  const recordMeta = []

  for (const record of records) {
    const rows = computeRecordRows({
      snapshot: record.rosterSnapshot || [],
      columns: record.columns || [],
      marks: record.marks || {},
    })
    let sum = 0
    let marked = 0
    rows.forEach((r) => {
      if (r.fullName) learnerName.set(r.rosterId, r.fullName)
      if (!cells[r.rosterId]) cells[r.rosterId] = {}
      if (!r.sat) return
      marked += 1
      cells[r.rosterId][record.id] = { percentage: r.percentage, gradeLabel: r.gradeLabel }
      sum += num(r.percentage)
    })
    recordMeta.push({
      id: record.id,
      title: record.title || 'Untitled',
      term: record.term || '',
      type: record.type || 'mark_schedule',
      classAverage: marked ? Math.round(sum / marked) : 0,
    })
  }

  const learners = [...learnerName.entries()]
    .map(([rosterId, fullName]) => ({ rosterId, fullName }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName))

  const averages = {}
  for (const { rosterId } of learners) {
    const present = Object.values(cells[rosterId] || {})
    averages[rosterId] = present.length
      ? Math.round(present.reduce((s, c) => s + num(c.percentage), 0) / present.length)
      : null
  }

  return { records: recordMeta, learners, cells, averages }
}

/** Convenience: a learner's overall grade label from their average. */
export function overallGrade(averagePercent) {
  if (averagePercent == null) return ''
  return gradeLabelForPercent(averagePercent)
}
