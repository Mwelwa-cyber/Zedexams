/**
 * src/utils/sbaCrossYear.js
 *
 * Cross-year SBA matching for the Final SBA (/30) record. Within ONE teacher's
 * own registers, find each learner's Grade 5 / 6 / 7 SBA mark out of 10 for a
 * subject and line them up, so the teacher doesn't re-enter prior-grade marks.
 *
 * Matching is by linked account first (snapshot.linkedUid), then by normalised
 * full name (rosterNameKey) — the same learner taught across years usually keeps
 * the same name and, if they have a ZedExams account, the same uid. Owner-scoped
 * (only the calling teacher's own registers), so no Firestore rules change.
 *
 * The pure core (buildCrossYearIndex + matchLearnerMarks) is node-testable; the
 * async gatherer wires in the Firestore reads.
 */

import { computeRecordRows, maxTotalOf } from '../../../utils/classRecordMath.js'
import { convertSbaMark } from '../../../config/sba.js'
import { rosterNameKey } from '../../../utils/rosterImport.js'
import { recordCurriculum, recordGrade } from './sbaRecordConversion.js'
import { getSbaCbcGradeTotal } from '../../../config/sbaCbc.js'

// SBA runs in Grades 4–7 across the two curricula.
const SBA_FIRST_GRADE = 4
const SBA_LAST_GRADE = 7

// Old curriculum: Grades 5–7, each a mark out of 10. New curriculum: Grades
// 4–5, each the learner's RAW task total (the Final SBA weights the sum to 30).
const GRADE_COLS = {
  obc: { 5: 'g5', 6: 'g6', 7: 'g7' },
  cbc: { 4: 'g4', 5: 'g5' },
}
const colsFor = (curriculum) => GRADE_COLS[curriculum === 'cbc' ? 'cbc' : 'obc']

// A custom-column Grade 4/5 record may not add up to the official grade total;
// scale the learner's raw total so it fits the Final record's column.
function scaleToBlueprint(total, max, subject, grade) {
  const official = getSbaCbcGradeTotal(subject, `G${grade}`)
  if (!(official > 0) || !(max > 0) || max === official) return total
  return Math.round((total / max) * official * 10) / 10
}

// Strongest first: the permanent learner id (survives a corrected name and
// tells same-name learners apart), then a linked account, then the name.
function matchKeys({ learnerId, linkedUid, fullName }) {
  const keys = []
  if (learnerId) keys.push(`id:${learnerId}`)
  if (linkedUid) keys.push(`uid:${linkedUid}`)
  const nk = rosterNameKey(fullName)
  if (nk) keys.push(`name:${nk}`)
  return keys
}

// Who owns each name in an index, per grade: the learnerIds seen under that
// name, and whether any record under it has no id (older records). Kept beside
// the index (not in it) so the index's shape — grade → Map(key → mark) — stays
// as callers and tests expect.
const NAME_OWNERS = new WeakMap()

function noteNameOwner(owners, grade, snap) {
  const nameKey = `name:${rosterNameKey(snap.fullName)}`
  if (nameKey === 'name:') return
  const forGrade = owners[grade] || (owners[grade] = new Map())
  const entry = forGrade.get(nameKey) || { ids: new Set(), anyUnknown: false }
  if (snap.learnerId) entry.ids.add(snap.learnerId)
  else entry.anyUnknown = true
  forGrade.set(nameKey, entry)
}

// A learner with a permanent id must not take marks off a same-name learner
// who has a DIFFERENT id: when every record under that name belongs to other
// ids, the name is not theirs to claim.
function nameBelongsToSomeoneElse(owners, grade, nameKey, learnerId) {
  if (!learnerId) return false
  const entry = owners?.[grade]?.get(nameKey)
  if (!entry || entry.anyUnknown || entry.ids.size === 0) return false
  return !entry.ids.has(learnerId)
}

/**
 * Build an index of the best /10 mark per grade per learner-key for one subject.
 * `registers` = [{ grade, sbaRecords: [record…] }] (each record is a year-long
 * 'sba' record with columns/rosterSnapshot/marks). Returns { 5|6|7: Map(key→/10) }.
 */
export function buildCrossYearIndex(registers, subject, curriculum = 'obc') {
  const index = Object.fromEntries(Object.keys(colsFor(curriculum)).map((g) => [g, new Map()]))
  const owners = {}
  NAME_OWNERS.set(index, owners)
  const isCbc = curriculum === 'cbc'
  for (const reg of registers || []) {
    for (const rec of reg.sbaRecords || []) {
      if (rec.type !== 'sba') continue
      // A record knows the grade it was made for; older records don't, so they
      // take the register's grade (right unless the register was moved up).
      const grade = recordGrade(rec, reg.grade)
      if (!index[grade]) continue
      // Grade 5 exists in both curricula: only count records of this one.
      if (recordCurriculum(rec) !== (isCbc ? 'cbc' : 'obc')) continue
      if (subject && rec.subject !== subject) continue
      const max = maxTotalOf(rec.columns || [])
      const rows = computeRecordRows({ snapshot: rec.rosterSnapshot || [], columns: rec.columns || [], marks: rec.marks || {} })
      const rowById = new Map(rows.map((r) => [r.rosterId, r]))
      for (const snap of rec.rosterSnapshot || []) {
        const row = rowById.get(snap.rosterId)
        // No marks at all is a learner who was absent, not one who scored 0.
        if (!row || !row.sat) continue
        const figure = isCbc ? scaleToBlueprint(row.total, max, subject, grade) : convertSbaMark(row.total, max).rounded
        noteNameOwner(owners, grade, snap)
        for (const k of matchKeys(snap)) {
          const prev = index[grade].get(k)
          if (prev == null || figure > prev) index[grade].set(k, figure) // keep the best
        }
      }
    }
  }
  return index
}

/**
 * For each current roster entry, look up its g5/g6/g7 /10 from the index.
 * Returns { [rosterEntryId]: { g5?, g6?, g7? } } — only learners with at least
 * one match are included.
 */
export function matchLearnerMarks(index, rosterEntries, curriculum = 'obc') {
  const gradeCols = colsFor(curriculum)
  const owners = NAME_OWNERS.get(index)
  const out = {}
  for (const e of rosterEntries || []) {
    const keys = matchKeys({ learnerId: e.learnerId, linkedUid: e.linkedUid, fullName: e.fullName })
    const marks = {}
    for (const [grade, col] of Object.entries(gradeCols)) {
      for (const k of keys) {
        if (k.startsWith('name:') && nameBelongsToSomeoneElse(owners, grade, k, e.learnerId)) continue
        const v = index[grade]?.get(k)
        if (v != null) { marks[col] = v; break }
      }
    }
    if (Object.keys(marks).length) out[e.id] = marks
  }
  return out
}

/**
 * Which learners will have an empty column in a Final SBA built from `marks`
 * (the auto-fill result, keyed by roster entry id). Only the class's own grade
 * and earlier grades are expected — a Grade 4 class has nothing from Grade 5.
 * Returns [{ col, grade, names }] for each column with at least one gap.
 */
export function findMissingFinalMarks(marks, rosterEntries, curriculum, registerGrade) {
  const current = Number(registerGrade)
  const out = []
  for (const [grade, col] of Object.entries(colsFor(curriculum))) {
    if (Number.isFinite(current) && Number(grade) > current) continue
    const names = (rosterEntries || [])
      .filter((e) => marks?.[e.id]?.[col] == null)
      .map((e) => e.fullName || 'Unnamed learner')
    if (names.length) out.push({ col, grade: Number(grade), names })
  }
  return out
}

/**
 * Async: gather the cross-year G5/G6/G7 marks for the given active roster
 * entries and subject, across all of the teacher's registers. Returns marks
 * keyed by roster entry id, ready to seed a Final SBA record.
 *
 * `deps` ({ listTeacherRegisters, listRecords }) is required: the browser
 * caller (SbaTab) passes the real Firestore services, the node test passes
 * fakes. Injecting them keeps this module import-free of Firestore — it has
 * to load under plain `node` for scripts/test-sba-cross-year.mjs — without
 * the old dynamic-import fallback, which Rollup warned about (the services
 * are statically imported across the register tab, so a lazy import() here
 * could never split them into another chunk anyway).
 */
export async function gatherCrossYearSbaMarks(teacherUid, subject, rosterEntries, deps, curriculum = 'obc') {
  const { listTeacherRegisters, listRecords } = deps
  const registers = await listTeacherRegisters(teacherUid, { status: null, limit: 200 })
  const withRecords = []
  for (const reg of registers) {
    // Any register in the SBA range may hold records stamped with an earlier
    // grade (a class that moved up), so read them all, not just this grade's.
    const registerGrade = Number(reg.grade)
    if (!(registerGrade >= SBA_FIRST_GRADE && registerGrade <= SBA_LAST_GRADE)) continue
    const sbaRecords = await listRecords(reg.id, { type: 'sba' })
    withRecords.push({ grade: reg.grade, sbaRecords })
  }
  const index = buildCrossYearIndex(withRecords, subject, curriculum)
  return matchLearnerMarks(index, rosterEntries, curriculum)
}
