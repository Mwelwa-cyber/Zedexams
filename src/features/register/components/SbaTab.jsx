/**
 * SBA tab — record School-Based Assessment marks against a Class Register, with
 * the ECZ conversions built in.
 *
 * Two record kinds, chosen in the create form:
 *   • Year marks (/10) — pick an SBA subject; the official ECZ task blueprint
 *     for the class's grade loads as the mark columns and the roster auto-loads,
 *     so the teacher only enters marks. Each learner's running total converts to
 *     a mark out of 10 (their 10% for this grade) — shown in MarkEntryGrid.
 *   • Final SBA (/30) — combines a learner's Grade 5 + 6 + 7 /10 marks into the
 *     final /30 the OMES portal wants. The current grade's column can be
 *     pre-filled from this class's year-long SBA record; the earlier grades are
 *     typed in from the learner's prior records.
 *
 * Two curricula, kept apart (see config/sbaCurriculum.js): the old one runs in
 * Grades 5–7 and banks a /10 per grade; the new one runs in Grades 4–5, ECZ
 * takes the RAW task marks, and the Grade 4 + 5 total is weighted to 30. Each
 * record stores its `curriculum`; a record without one is the old curriculum.
 * Grade 4 is new-only and Grades 6–7 old-only; Grade 5 follows the switch.
 */

import { useState } from 'react'
import { createRecordFromRoster, listRecords } from '../../../utils/classRecords'
import { listTeacherRegisters } from '../../../utils/classRegister'
import { maxTotalOf } from '../../../utils/classRecordMath'
import { gatherCrossYearSbaMarks, findMissingFinalMarks } from '../lib/sbaCrossYear'
import { useAuth } from '../../../contexts/AuthContext'
import { SBA_MAX_FINAL_MARK } from '../../../config/sba'
import { getSbaCurriculum, SBA_CURRICULUM_CBC } from '../../../config/sbaCurriculum'
import { SBA_CBC_GRADES, SBA_CBC_WEIGHT, getSbaCbcGradeTotal, convertSbaCbcMark } from '../../../config/sbaCbc'
import { useSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { SbaCurriculumSwitch } from '../../sba'
import {
  curriculumForGrade, sbaGradeFor, sbaYearFigure, sbaYearLabel, recordCurriculum,
  subjectsWithRecord, firstOpenSubject,
} from '../lib/sbaRecordConversion'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import ClassRecordsPanel from './ClassRecordsPanel'
import SbaProgressOverview from './SbaProgressOverview'
import MarkColumnsEditor, { cleanColumns } from './MarkColumnsEditor'

// The SBA tab lists both year-long marks and the final /30 combiner.
const SBA_TYPES = ['sba', 'sba_final']

// Fixed /30 columns — explicit keys so the G7 pre-fill can target the column.
const FINAL_COLUMNS = [
  { key: 'g5', label: 'Grade 5 (/10)', max: 10 },
  { key: 'g6', label: 'Grade 6 (/10)', max: 10 },
  { key: 'g7', label: 'Grade 7 (/10)', max: 10 },
]

// New curriculum: one raw-marks column per grade, sized to the subject's grade
// total (explicit keys so the pre-fill can target the column).
function cbcFinalColumns(subject) {
  return SBA_CBC_GRADES.map((g) => ({
    key: g.value.toLowerCase(),
    label: `Grade ${g.value.slice(1)} (raw /${getSbaCbcGradeTotal(subject, g.value)})`,
    max: getSbaCbcGradeTotal(subject, g.value),
  }))
}

function blueprintColumns(config, subject, sbaGrade) {
  const bp = sbaGrade ? config.getBlueprint(subject, sbaGrade) : null
  if (!bp) return null
  return bp.columns.map((c) => ({
    label: `${String(c.group || '').replace('Term ', 'T')} ${c.label}`.trim(),
    max: c.max,
  }))
}

function YearMarksForm({ register, roster, records, curriculum, onCreated, onCancel }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const config = getSbaCurriculum(curriculum)
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const sbaGrade = sbaGradeFor(register.grade, curriculum)
  const done = subjectsWithRecord(records, 'sba', curriculum)
  const [subject, setSubject] = useState(() => firstOpenSubject(config.subjects, done))
  const [columns, setColumns] = useState(() => blueprintColumns(config, firstOpenSubject(config.subjects, done), sbaGrade) || [{ label: 'Task', max: 20 }])
  const [saving, setSaving] = useState(false)
  const activeCount = roster.filter((r) => r.status === 'active').length
  const gradeTotal = sbaGrade ? config.getBlueprint(subject, sbaGrade)?.total || 0 : 0

  function pickSubject(value) {
    setSubject(value)
    const cols = blueprintColumns(config, value, sbaGrade)
    if (cols) setColumns(cols)
  }

  async function handleCreate() {
    const cols = cleanColumns(columns)
    if (cols.length === 0) { toast.error('Add at least one mark column with a maximum.'); return }
    if (activeCount === 0) { toast.error('This class has no active learners yet.'); return }
    const subjLabel = config.subjects.find((s) => s.value === subject)?.label || subject
    setSaving(true)
    try {
      const id = await createRecordFromRoster({
        classId: register.id, teacherUid: currentUser.uid, type: 'sba',
        title: `SBA${isCbc ? ' (new curriculum)' : ''} — ${subjLabel} (Grade ${register.grade} · ${register.year})`,
        subject, term: '', year: register.year,
        assessmentType: 'sba', columns: cols, roster,
        curriculum, grade: Number(register.grade),
      })
      onCreated(id)
    } catch (err) {
      toast.error(`Could not create SBA record: ${err.message || 'unexpected error'}`)
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm'
  return (
    <>
      {!sbaGrade && (
        <p className="text-amber-600 text-xs">
          {isCbc ? 'The new-curriculum SBA runs in Grades 4–5.' : 'ECZ SBA runs in Grades 5–7.'} This class is Grade {register.grade}, so no official
          blueprint loads — you can still record marks with custom columns.
        </p>
      )}
      <div>
        <label className="block text-xs font-black theme-text-muted uppercase tracking-wider mb-1">Subject</label>
        <select className={`${inputCls} w-full sm:w-72`} value={subject} onChange={(e) => pickSubject(e.target.value)}>
          {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}{done.has(s.value) ? ' ✓ done' : ''}</option>)}
        </select>
      </div>
      {done.has(subject) && (
        <p className="text-amber-600 text-xs" role="status">
          This class already has a record for this subject — creating another makes a duplicate.
          Open the existing one from the list instead, unless you need a second sheet.
        </p>
      )}
      {gradeTotal > 0 && (
        <p className="theme-text-muted text-xs">
          Official ECZ blueprint loaded · <span className="theme-text font-black">{gradeTotal} marks</span> total
          {isCbc ?
            ' — raw marks go to ECZ; the Grade 4 + 5 total is weighted to 30%.' :
            ' → converts to a mark out of 10 (the grade\u2019s 10%).'}
        </p>
      )}
      <MarkColumnsEditor columns={columns} setColumns={setColumns} />
      <p className="theme-text-muted text-xs">{activeCount} active learner{activeCount === 1 ? '' : 's'} will be added automatically.</p>
      <div className="flex gap-2">
        <Button onClick={handleCreate} loading={saving}>Create &amp; enter marks</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </>
  )
}

function FinalForm({ register, roster, records, curriculum, onCreated, onCancel }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const config = getSbaCurriculum(curriculum)
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const done = subjectsWithRecord(records, 'sba_final', curriculum)
  const [subject, setSubject] = useState(() => firstOpenSubject(config.subjects, done))
  const [autoFill, setAutoFill] = useState(true)
  const [saving, setSaving] = useState(false)
  // Learners with no prior-grade mark: shown once so the teacher decides
  // whether to create the Final anyway or fix the earlier records first.
  const [gaps, setGaps] = useState(null)
  const activeCount = roster.filter((r) => r.status === 'active').length

  function pickSubject(value) { setSubject(value); setGaps(null) }

  async function handleCreate(confirmed = false) {
    if (activeCount === 0) { toast.error('This class has no active learners yet.'); return }
    setSaving(true)
    try {
      // Pull each learner's G5/G6/G7 /10 from this teacher's own registers
      // (matched by linked account, then by name) for the chosen subject.
      // The Firestore services are injected — sbaCrossYear stays free of
      // Firestore imports so its node test can load it directly.
      let marks = {}
      if (autoFill) {
        const active = roster.filter((r) => r.status === 'active')
        marks = await gatherCrossYearSbaMarks(
          currentUser.uid, subject, active, { listTeacherRegisters, listRecords }, curriculum,
        )
        const missing = findMissingFinalMarks(marks, active, curriculum, register.grade)
        if (missing.length > 0 && !confirmed) {
          setGaps(missing)
          setSaving(false)
          return
        }
      }
      const subjLabel = config.subjects.find((s) => s.value === subject)?.label || subject
      const id = await createRecordFromRoster({
        classId: register.id, teacherUid: currentUser.uid, type: 'sba_final',
        title: `Final SBA${isCbc ? ' (new curriculum)' : ''} (/30) — ${subjLabel} (${register.year})`,
        subject, term: '', year: register.year,
        assessmentType: 'sba_final', columns: isCbc ? cbcFinalColumns(subject) : FINAL_COLUMNS, roster, marks,
        curriculum,
      })
      onCreated(id)
    } catch (err) {
      toast.error(`Could not create Final SBA record: ${err.message || 'unexpected error'}`)
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm'
  return (
    <>
      <p className="theme-text-muted text-xs">
        {isCbc ?
          `Adds each learner\u2019s Grade 4 and Grade 5 raw SBA totals and weights the sum to ${SBA_CBC_WEIGHT} — the figure that counts toward the final mark. ECZ itself takes the raw task marks.` :
          `Combines each learner\u2019s Grade 5 + 6 + 7 SBA marks (each out of 10) into the final mark out of ${SBA_MAX_FINAL_MARK} entered on the ECZ OMES portal.`}
      </p>
      <div>
        <label className="block text-xs font-black theme-text-muted uppercase tracking-wider mb-1">Subject</label>
        <select className={`${inputCls} w-full sm:w-72`} value={subject} onChange={(e) => pickSubject(e.target.value)}>
          {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}{done.has(s.value) ? ' ✓ done' : ''}</option>)}
        </select>
      </div>
      {done.has(subject) && (
        <p className="text-amber-600 text-xs" role="status">
          This class already has a record for this subject — creating another makes a duplicate.
          Open the existing one from the list instead, unless you need a second sheet.
        </p>
      )}
      <label className="flex items-start gap-2 text-xs theme-text-muted cursor-pointer">
        <input type="checkbox" checked={autoFill} onChange={(e) => setAutoFill(e.target.checked)} className="mt-0.5" />
        <span>
          Auto-fill from my other classes — pulls each learner&apos;s {isCbc ? 'Grade 4/5 raw SBA total' : 'Grade 5/6/7 SBA mark'} for
          this subject from your own registers (matched by account, then by name). Learners
          with no match are left blank to enter by hand.
        </span>
      </label>
      {gaps && (
        <div className="border border-amber-500 rounded-radius-md p-3 space-y-2 text-xs" role="alert">
          <p className="theme-text font-black">Some marks are missing — the Final /30 will be short for these learners:</p>
          <ul className="space-y-1">
            {gaps.map((g) => (
              <li key={g.col} className="theme-text-muted">
                <span className="theme-text font-bold">Grade {g.grade}</span>
                {' '}— {g.names.length} learner{g.names.length === 1 ? '' : 's'}: {g.names.slice(0, 6).join(', ')}
                {g.names.length > 6 ? ` and ${g.names.length - 6} more` : ''}
              </li>
            ))}
          </ul>
          <p className="theme-text-muted">
            Add or finish the earlier SBA records first (names must match, or the learner must be linked),
            or create the Final now and type those marks in by hand.
          </p>
          <div className="flex gap-2">
            <Button onClick={() => handleCreate(true)} loading={saving}>Create anyway</Button>
            <Button variant="ghost" onClick={() => setGaps(null)}>Go back</Button>
          </div>
        </div>
      )}
      <p className="theme-text-muted text-xs">{activeCount} active learner{activeCount === 1 ? '' : 's'} will be added automatically.</p>
      {!gaps && (
        <div className="flex gap-2">
          <Button onClick={() => handleCreate(false)} loading={saving}>Create &amp; enter marks</Button>
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      )}
    </>
  )
}

function CreateForm(props) {
  const [mode, setMode] = useState('marks')
  const { curriculum: preferred, setCurriculum, autoOld } = useSbaCurriculum()
  const grade = String(props.register.grade || '').trim()
  // Grade 4 is new-only and Grades 6–7 old-only; Grade 5 (or anything else)
  // follows the switch. Remount the forms when it flips so they reload.
  const curriculum = curriculumForGrade(grade, preferred)
  const choosable = curriculum === preferred && !['4', '6', '7'].includes(grade)
  return (
    <div className="theme-card border theme-border rounded-radius-md p-4 space-y-3">
      {choosable ?
        <SbaCurriculumSwitch curriculum={preferred} onChange={setCurriculum} autoOld={autoOld} /> :
        <p className="theme-text-muted text-xs">
          Grade {grade} uses the {getSbaCurriculum(curriculum).short.toLowerCase()} SBA.
        </p>}
      <div className="flex gap-1 border-b theme-border">
        {[['marks', curriculum === SBA_CURRICULUM_CBC ? 'Year marks (raw)' : 'Year marks (/10)'], ['final', 'Final SBA (/30)']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMode(key)}
            className={`px-3 py-2 text-sm font-black border-b-2 ${mode === key ? 'theme-accent-text border-current' : 'theme-text-muted border-transparent'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'marks' ?
        <YearMarksForm key={curriculum} {...props} curriculum={curriculum} /> :
        <FinalForm key={curriculum} {...props} curriculum={curriculum} />}
    </div>
  )
}

function describeSbaRecord(rec) {
  const learners = rec.rosterSnapshot?.length || 0
  const isCbc = recordCurriculum(rec) === SBA_CURRICULUM_CBC
  const max = maxTotalOf(rec.columns || [])
  if (rec.type === 'sba_final') {
    const avg30 = isCbc ? convertSbaCbcMark(rec.stats?.classAverageMark, max) : rec.stats?.classAverageMark
    const avg = rec.stats?.count ? `class avg ${avg30}/${30}` : 'not marked yet'
    return `Final /30 · ${learners} learners · ${avg}`
  }
  if (isCbc) {
    if (!rec.stats?.count) return `${learners} learners · raw /${max} · not marked yet`
    return `${learners} learners · raw /${max} · class avg ${rec.stats.classAverage}%`
  }
  if (!rec.stats?.count) return `${learners} learners · /${max} → ${sbaYearLabel(rec).unit} · not marked yet`
  const avg10 = sbaYearFigure(rec, rec.stats.classAverageMark, max)
  return `${learners} learners · class avg ${avg10}/10 · ${rec.stats.classAverage}%`
}

export default function SbaTab({ register }) {
  const { curriculum: preferred } = useSbaCurriculum()
  const curriculum = curriculumForGrade(String(register.grade || '').trim(), preferred)
  return (
    <ClassRecordsPanel
      register={register}
      type={SBA_TYPES}
      periodScoped={false}
      newLabel="+ New SBA record"
      intro="School-Based Assessment — old curriculum marks convert to the ECZ 10% per grade; new curriculum raw marks go to ECZ and weight to 30%."
      emptyIcon="📝"
      emptyTitle="No SBA records yet"
      emptyText="Pick a subject — the official ECZ blueprint and your class list load automatically, so you just enter marks."
      describeRecord={describeSbaRecord}
      renderSummary={(records) => (sbaGradeFor(register.grade, curriculum) ? (
        <SbaProgressOverview
          records={records}
          subjects={getSbaCurriculum(curriculum).subjects}
          curriculum={curriculum}
          gradeLabel={`Grade ${register.grade}`}
        />
      ) : null)}
      renderCreate={(props) => <CreateForm {...props} />}
    />
  )
}
