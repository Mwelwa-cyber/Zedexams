/**
 * Assessment Results tab — turn a test/exam into a class mark schedule.
 *
 * The teacher can link one of their existing assessments (from Assessment
 * Studio) or just enter a title, pick the assessment type + term, and the
 * class roster auto-loads for marking. Stored as a record of type 'assessment'
 * with sourceAssessmentId when linked. This is the "generate a mark schedule
 * from the selected class list" flow, living on the class so names never get
 * retyped.
 */

import { useEffect, useMemo, useState } from 'react'
import { createRecordFromRoster } from '../../../utils/classRecords'
import { normalizeGradeId } from '../../../config/curriculumCatalog'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { TERMS, samePeriod } from '../../../utils/classTerms'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import ClassRecordsPanel from './ClassRecordsPanel'
import { ASSESSMENT_TYPES, normalizeAssessmentType } from '../../../shared/utils/paperTaxonomy'
import { registerPeriod } from '../lib/registerPeriod'
import SameNameNotice from './SameNameNotice'
import { sameText } from '../lib/sameText'
import MarkColumnsEditor, { cleanColumns } from './MarkColumnsEditor'
import { columnsFromQuestions, numberedColumns, MAX_QUESTION_COLUMNS } from '../lib/resultsAnalysis'

// The Assessment Paper Studio's own types, so a linked paper shows as what it
// is, plus the monthly test, which teachers mark here but the studio does not
// make.
const TYPE_OPTIONS = [
  ...Object.entries(ASSESSMENT_TYPES).map(([value, { label }]) => ({ value, label })),
  { value: 'monthly', label: 'Monthly Test' },
]
const typeOfPaper = (value) => (value === 'monthly' ? 'monthly' : normalizeAssessmentType(value))

const paperOption = (a) => (
  <option key={a.id} value={a.id}>{a.title}{a.totalMarks ? ` (/${a.totalMarks})` : ''}</option>
)

/** This class's papers first (its subject at the top), the other grades under them. */
function groupPapers(papers, register) {
  const grade = normalizeGradeId(formatClassGrade(register.grade))
  const mine = papers.filter((p) => grade && normalizeGradeId(p.grade) === grade)
  const bySubject = (p) => (register.subject && sameText(p.subject, register.subject) ? 0 : 1)
  return {
    mine: [...mine].sort((a, b) => bySubject(a) - bySubject(b)),
    others: papers.filter((p) => !mine.includes(p)),
  }
}

function CreateForm({ register, roster, records = [], onCreated, onCancel }) {
  const { currentUser } = useAuth()
  const { getMyAssessments, getAssessmentQuestions } = useFirestore()
  const toast = useToast()
  const [assessments, setAssessments] = useState([])
  // True when the load threw (network blip, permission failure) — shown as a
  // retryable notice rather than silently hiding the "link an assessment" picker.
  const [assessmentsError, setAssessmentsError] = useState(false)
  const [assessmentsReloadKey, setAssessmentsReloadKey] = useState(0)
  const [sourceId, setSourceId] = useState('')
  const [title, setTitle] = useState('')
  const [assessmentType, setAssessmentType] = useState('topic_test')
  const [term, setTerm] = useState(() => registerPeriod(register).term)
  const [columns, setColumns] = useState([{ label: 'Score', max: 100 }])
  const [saving, setSaving] = useState(false)
  // A result with this name in this term already, once Create has been pressed.
  const [twin, setTwin] = useState(null)
  const papers = useMemo(() => groupPapers(assessments, register), [assessments, register])
  // One column per question powers the results analysis (which question
  // numbers most learners got wrong). Loaded from the linked paper when there
  // is one; otherwise the teacher types how many questions there are.
  const [paperQuestions, setPaperQuestions] = useState([])
  const [questionCount, setQuestionCount] = useState('')
  const [marksEach, setMarksEach] = useState(1)
  const activeCount = roster.filter((r) => r.status === 'active').length

  useEffect(() => {
    if (!currentUser) return
    setAssessmentsError(false)
    getMyAssessments(currentUser.uid)
      .then((rows) => setAssessments(Array.isArray(rows) ? rows : []))
      .catch((err) => {
        console.warn('[AssessmentResultsTab] assessments load failed', err)
        setAssessmentsError(true)
      })
  }, [currentUser, getMyAssessments, assessmentsReloadKey])

  function pickAssessment(id) {
    setTwin(null)
    setSourceId(id)
    setPaperQuestions([])
    if (id) {
      getAssessmentQuestions(id)
        .then((qs) => setPaperQuestions(Array.isArray(qs) ? qs : []))
        .catch((err) => console.warn('[AssessmentResultsTab] questions load failed', err))
    }
    const a = assessments.find((x) => x.id === id)
    if (a) {
      setTitle(a.title || '')
      if (a.assessmentType) setAssessmentType(typeOfPaper(a.assessmentType))
      const max = Number(a.totalMarks) > 0 ? Number(a.totalMarks) : 100
      setColumns([{ label: 'Score', max }])
    }
  }

  async function handleCreate({ again = false } = {}) {
    if (!title.trim()) { toast.error('Enter a title or pick an assessment.'); return }
    const cols = cleanColumns(columns)
    if (cols.length === 0) { toast.error('Add at least one mark column with a maximum.'); return }
    if (activeCount === 0) { toast.error('This class has no active learners yet.'); return }
    const already = records.find((r) => sameText(r.title, title) && samePeriod(r, { term, year: register.year }))
    if (already && !again) { setTwin(already); return }
    const linked = assessments.find((x) => x.id === sourceId)
    setSaving(true)
    try {
      const id = await createRecordFromRoster({
        classId: register.id, teacherUid: currentUser.uid, type: 'assessment',
        title: title.trim(),
        subject: linked?.subject || register.subject || null,
        term, year: register.year,
        assessmentType,
        sourceAssessmentId: sourceId || null,
        columns: cols, roster,
      })
      onCreated(id)
    } catch (err) {
      toast.error(`Could not create record: ${err.message || 'unexpected error'}`)
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm'
  return (
    <div className="theme-card border theme-border rounded-radius-md p-4 space-y-3">
      <h3 className="theme-text font-black">New assessment result</h3>

      {assessmentsError ? (
        <p className="text-xs theme-text-muted" role="alert">
          Couldn't load your assessment papers.{' '}
          <button
            type="button"
            className="underline cursor-pointer theme-text-muted"
            style={{ background: 'none', border: 'none', padding: 0, font: 'inherit' }}
            onClick={() => setAssessmentsReloadKey((k) => k + 1)}
          >
            Try again
          </button>
        </p>
      ) : assessments.length > 0 && (
        <div>
          <label className="block text-xs font-black theme-text-muted uppercase tracking-wider mb-1" htmlFor="assessment-result-source">Link an assessment (optional)</label>
          <select id="assessment-result-source" className={`${inputCls} w-full`} value={sourceId} onChange={(e) => pickAssessment(e.target.value)}>
            <option value="">— None (enter manually) —</option>
            {papers.mine.length > 0 && papers.others.length > 0 ? (
              <>
                <optgroup label={`${formatClassGrade(register.grade)} papers`}>{papers.mine.map(paperOption)}</optgroup>
                <optgroup label="Other grades">{papers.others.map(paperOption)}</optgroup>
              </>
            ) : assessments.map(paperOption)}
          </select>
        </div>
      )}

      <input className={`${inputCls} w-full`} placeholder="Title — e.g. End of Term Maths Exam" value={title}
        onChange={(e) => { setTitle(e.target.value); setTwin(null) }} maxLength={160} />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="assessment-result-type" className="block text-xs font-black theme-text-muted uppercase tracking-wider mb-1">Type</label>
          <select id="assessment-result-type" className={`${inputCls} w-full`} value={assessmentType} onChange={(e) => setAssessmentType(e.target.value)}>
            {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="assessment-result-term" className="block text-xs font-black theme-text-muted uppercase tracking-wider mb-1">Term</label>
          <select id="assessment-result-term" className={`${inputCls} w-full`} value={term} onChange={(e) => { setTerm(e.target.value); setTwin(null) }}>
            {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      <div className="rounded-radius-md border theme-border p-3 space-y-2">
        <p className="text-xs font-black theme-text-muted uppercase tracking-wider">Mark each question (for results analysis)</p>
        <p className="theme-text-muted text-xs">
          One column per question shows you which question numbers most learners got wrong.
        </p>
        {paperQuestions.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setColumns(columnsFromQuestions(paperQuestions.slice(0, MAX_QUESTION_COLUMNS)))}
          >
            Use the paper&apos;s {Math.min(paperQuestions.length, MAX_QUESTION_COLUMNS)} questions
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${inputCls} w-20`} type="number" min={1} max={MAX_QUESTION_COLUMNS} placeholder="e.g. 40"
            value={questionCount} onChange={(e) => setQuestionCount(e.target.value)} aria-label="Number of questions" />
          <span className="theme-text-muted text-xs">questions, each out of</span>
          <input className={`${inputCls} w-16`} type="number" min={1} max={100}
            value={marksEach} onChange={(e) => setMarksEach(e.target.value)} aria-label="Marks for each question" />
          <Button
            size="sm"
            variant="secondary"
            disabled={!(Number(questionCount) > 0)}
            onClick={() => setColumns(numberedColumns(questionCount, marksEach))}
          >
            Set up questions
          </Button>
        </div>
      </div>

      <MarkColumnsEditor columns={columns} setColumns={setColumns} withTopics={columns.length > 1} />
      <p className="theme-text-muted text-xs">{activeCount} active learner{activeCount === 1 ? '' : 's'} will be added automatically.</p>
      {twin ? (
        <SameNameNotice record={twin} term={term} saving={saving}
          onOpen={() => onCreated(twin.id)} onMakeAnother={() => handleCreate({ again: true })} />
      ) : (
        <div className="flex gap-2">
          <Button onClick={() => handleCreate()} loading={saving}>Create &amp; enter marks</Button>
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      )}
    </div>
  )
}

export default function AssessmentResultsTab({ register }) {
  return (
    <ClassRecordsPanel
      register={register}
      type="assessment"
      newLabel="+ New assessment result"
      intro="Test & exam results for this class."
      emptyIcon="🎯"
      emptyTitle="No assessment results yet"
      emptyText="Link a test from the Assessment Paper Studio (or enter a title) — your class list loads automatically for marking."
      renderCreate={(props) => <CreateForm {...props} />}
    />
  )
}
