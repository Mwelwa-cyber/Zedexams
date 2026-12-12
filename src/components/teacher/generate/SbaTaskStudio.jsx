/**
 * SBA Studio — /teacher/generate/sba
 *
 * Generates ONE ECZ-compliant School Based Assessment task (Grades 5–7) with
 * the marking artefact its task type requires. Distinct from the Assessment
 * Generator (formal graded test): SBA tasks follow the per-subject ECZ task
 * taxonomy, never use MCQs, and carry an observation sheet / method marks /
 * rubric rather than a plain answer key.
 *
 * The mark-aggregation side lives in the SBA Mark Tracker
 * (/teacher/generate/sba-tracker).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { generateSbaTask, TEACHER_LANGUAGES } from '../../../utils/teacherTools'
import { SBA_CTS_COMPONENTS, SBA_BLOOM_LEVELS } from '../../../config/sba'
import { getSbaCbcMarkOptions } from '../../../config/sbaCbc'
import { SBA_CURRICULUM_CBC } from '../../../config/sbaCurriculum'
import { useSbaCurriculum, withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { downloadSbaTaskDocx } from '../../../utils/sbaTaskToDocx'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { checkDownload } from '../../../utils/downloadGuard'
import { attachLibraryToGeneration, isFreePlanTeacher } from '../../../utils/teacherLibraryService'
import { LIBRARY_TYPES } from '../../../config/library'
import { useAuth } from '../../../contexts/AuthContext'
import { useGenerationGate } from '../../../hooks/useGenerationGate'
import StudioPageHeader from '../StudioPageHeader'
import SeoHelmet from '../../seo/SeoHelmet'
import AiGenerationProgress from '../../ui/AiGenerationProgress'
import SbaTaskView from '../views/SbaTaskView'
import SbaWorkflowNote from '../SbaWorkflowNote'
import SbaCurriculumSwitch from '../SbaCurriculumSwitch'
import TopicSubtopicPicker from './TopicSubtopicPicker'

const TERMS = [
  { value: '', label: '— Term (optional) —' },
  { value: 'Term 1', label: 'Term 1' },
  { value: 'Term 2', label: 'Term 2' },
  { value: 'Term 3', label: 'Term 3' },
]

// A fresh form for a curriculum: its first grade, English, and that subject's
// first task type (the catalogues differ between the two instruments).
function blankForm(config) {
  return {
    grade: config.defaultGrade,
    subject: 'english',
    // Old curriculum keeps its original starting task; new starts at the first.
    taskType: config.getTaskType('english', 'reading_comprehension')?.value || config.getTaskTypes('english')[0]?.value || '',
    marks: '',
    component: '',
    term: '',
    topic: '',
    outcome: '',
    bloomLevel: '',
    language: 'english',
    instructions: '',
  }
}

// CBC KB subject keys differ from the SBA ones for Science.
const CBC_SYLLABUS_SUBJECT = { science: 'integrated_science' }

export default function SbaTaskStudio() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const { ensureCanGenerate } = useGenerationGate(currentUser?.uid)
  const { curriculum, setCurriculum, autoOld, config } = useSbaCurriculum()
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const [form, setForm] = useState(() => blankForm(config))
  const [status, setStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [task, setTask] = useState(null)
  const [generationId, setGenerationId] = useState(null)
  const [warning, setWarning] = useState('')
  const [showAnswers, setShowAnswers] = useState(true)
  // School name on the task banner — pre-filled from the teacher's registration
  // profile, but editable in case they set tasks for more than one school.
  const [schoolName, setSchoolName] = useState(
    userProfile?.school || userProfile?.schoolName || '',
  )

  // Keep the field in sync once the profile loads (it can arrive after mount).
  useEffect(() => {
    setSchoolName((prev) => prev || userProfile?.school || userProfile?.schoolName || '')
  }, [userProfile?.school, userProfile?.schoolName])

  const subjectMeta = config.getSubject(form.subject)
  const taskTypeOptions = useMemo(() => config.getTaskTypes(form.subject), [config, form.subject])
  const currentTaskType = config.getTaskType(form.subject, form.taskType)
  const needsComponent = Boolean(currentTaskType?.needsComponent)
  // New curriculum: the same task type carries different marks at different
  // points in the schedule (e.g. Maths assignment 10 or 20) — let the teacher pick.
  const markOptions = useMemo(
    () => (isCbc ? getSbaCbcMarkOptions(form.subject, form.grade, form.taskType) : []),
    [isCbc, form.subject, form.grade, form.taskType],
  )

  // Switching curriculum swaps the grades, subjects and task catalogue, so
  // start the form afresh rather than carrying over values that don't exist.
  const lastCurriculumRef = useRef(curriculum)
  useEffect(() => {
    if (lastCurriculumRef.current === curriculum) return
    lastCurriculumRef.current = curriculum
    setForm(blankForm(config))
    setTask(null)
    setGenerationId(null)
    setStatus('idle')
    setWarning('')
  }, [curriculum, config])

  // Which syllabus to draw topics/outcomes from. The old SBA sits on the 2013
  // OBC curriculum; the new one on the 2023 CBC. In the old SBA, CTS has no
  // syllabus of its own — its components are the KB subjects, so route the
  // picker through the chosen component (the 2013 OBC names the technical
  // strand "Design & Technology"). (Where the syllabus has no rows, the
  // picker degrades to free text on its own.)
  const syllabusSubject = isCbc
    ? (CBC_SYLLABUS_SUBJECT[form.subject] || form.subject)
    : form.subject === 'creative_and_technology_studies' && form.component
      ? (form.component === 'technology_studies' ? 'design_and_technology' : form.component)
      : form.subject

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Keep task type valid when the subject changes.
  useEffect(() => {
    if (!config.getTaskType(form.subject, form.taskType)) {
      const first = config.getTaskTypes(form.subject)[0]
      if (first) setForm((f) => ({ ...f, taskType: first.value }))
    }
  }, [config, form.subject, form.taskType])

  // Keep the marks choice valid for the task type (new curriculum only).
  useEffect(() => {
    if (!isCbc) return
    if (markOptions.length && !markOptions.includes(Number(form.marks))) {
      setForm((f) => ({ ...f, marks: String(markOptions[0]) }))
    }
  }, [isCbc, markOptions, form.marks])

  // Default a CTS component when one is required, clear it otherwise.
  useEffect(() => {
    if (needsComponent && !form.component) {
      setForm((f) => ({ ...f, component: SBA_CTS_COMPONENTS[0].value }))
    } else if (!needsComponent && form.component) {
      setForm((f) => ({ ...f, component: '' }))
    }
  }, [needsComponent, form.component])

  async function onGenerate(e) {
    e.preventDefault()
    if (!ensureCanGenerate('sba_task')) return
    setStatus('generating')
    setErrorMessage('')
    setWarning('')
    setTask(null)
    setGenerationId(null)
    const res = await generateSbaTask({
      ...form,
      curriculum,
      marks: isCbc ? Number(form.marks) || undefined : undefined,
    })
    if (!res.ok) {
      setStatus('error')
      setErrorMessage(res.error || 'Generation failed.')
      return
    }
    setTask(res.data.task)
    setGenerationId(res.data.generationId)
    setWarning(res.data.warning || '')
    setStatus('success')
    if (res.data.generationId) {
      attachLibraryToGeneration(res.data.generationId, {
        libraryType: LIBRARY_TYPES.SBA_TASKS,
        syllabusHint: config.libraryHint,
        grade: form.grade,
        subject: form.subject,
        term: form.term ? Number(form.term.replace(/\D/g, '')) : null,
      }).catch(() => {})
    }
  }

  function onExport(includeAnswers) {
    if (!task) return
    const name = buildDownloadName({
      docType: includeAnswers ? 'SBA Task' : 'SBA Task (learner)',
      grade: form.grade,
      subject: form.subject,
      topic: task.header?.taskType || currentTaskType?.label || 'task',
    })
    // Deterministic, zero-cost guard: warn (never block) if the file is junk-named,
    // titleless, or doesn't match the requested grade/subject.
    const { ok, problems } = checkDownload({
      tool: 'sbaTask',
      filename: name,
      output: task,
      inputs: { grade: form.grade, subject: form.subject, topic: task.header?.taskType },
    })
    if (!ok) setWarning(`Heads up: ${problems.map((p) => p.message).join(' ')}`)
    downloadSbaTaskDocx(task, name, {
      includeAnswers,
      schoolName,
      attribution: isFreePlanTeacher({ userProfile, isAdmin }),
    })
  }

  return (
    <div className="studio-page">
      <SeoHelmet title="SBA Studio" noIndex />
      <div className="max-w-7xl mx-auto">
        <StudioPageHeader
          eyebrow="SBA Studio"
          title="School Based Assessment tasks, the ECZ way"
          subtitle={isCbc
            ? 'One compliant task at a time — the right task type and marking scheme for Grades 4–5 under the new curriculum. No multiple choice.'
            : 'One compliant task at a time — the right task type, Bloom level and marking scheme for Grades 5–7. No multiple choice.'}
          emoji="🏫"
        />

        <SbaCurriculumSwitch curriculum={curriculum} onChange={setCurriculum} autoOld={autoOld} />

        <SbaWorkflowNote current="studio" curriculum={curriculum} />

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to={withSbaCurriculum('/teacher/generate/sba-tracker', curriculum)} className="studio-btn-ghost">
            🧮 Open the SBA Mark Tracker →
          </Link>
          <Link to={withSbaCurriculum('/teacher/generate/sba-planner', curriculum)} className="studio-btn-ghost">
            🗂️ Open the SBA Year Planner →
          </Link>
        </div>

        <div className="grid lg:grid-cols-5 gap-6">
          {/* ── Form ── */}
          <form onSubmit={onGenerate} className="lg:col-span-2 studio-card p-5 space-y-4 self-start">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="studio-label">Grade</label>
                <select value={form.grade}
                  onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {config.grades.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label">Subject</label>
                <select value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="studio-label">Task type</label>
              <select value={form.taskType} onChange={(e) => set('taskType', e.target.value)} className="studio-input">
                {taskTypeOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.group && subjectMeta?.kind === 'language' ? `${t.group} · ` : ''}{t.label}{t.defaultMarks ? ` (${t.defaultMarks})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {isCbc && markOptions.length > 0 && (
              <div>
                <label className="studio-label">Marks</label>
                <select value={form.marks} onChange={(e) => set('marks', e.target.value)} className="studio-input">
                  {markOptions.map((m) => <option key={m} value={m}>{m} marks</option>)}
                </select>
                <p className="text-[11px] mt-1" style={{ color: '#7a8e94' }}>
                  As allocated in the ECZ 2026 assessment schedule for this task type.
                </p>
              </div>
            )}

            {needsComponent && (
              <div>
                <label className="studio-label">CTS component</label>
                <select value={form.component}
                  onChange={(e) => setForm((f) => ({ ...f, component: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {SBA_CTS_COMPONENTS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="studio-label">Term</label>
                <select value={form.term} onChange={(e) => set('term', e.target.value)} className="studio-input">
                  {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label">Bloom level</label>
                <select value={form.bloomLevel} onChange={(e) => set('bloomLevel', e.target.value)} className="studio-input">
                  <option value="">— Any (optional) —</option>
                  {SBA_BLOOM_LEVELS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            </div>

            <TopicSubtopicPicker
              grade={form.grade}
              subject={syllabusSubject}
              framework={config.framework}
              lockFramework
              topic={form.topic}
              subtopic={form.outcome}
              onChangeTopic={(v) => set('topic', v)}
              onChangeSubtopic={(v) => set('outcome', v)}
              topicLabel="Topic / focus"
              subtopicLabel={<>Syllabus outcome <span className="font-normal opacity-70">(optional)</span></>}
              topicPlaceholder="e.g. The environment, Fractions, The human body"
              subtopicPlaceholder="e.g. Add fractions with the same denominator"
              topicMaxLength={160}
              subtopicMaxLength={200}
            />
            <p className="text-[11px] -mt-2" style={{ color: '#7a8e94' }}>
              {isCbc
                ? <>Topics come from the <strong>2023 (CBC)</strong> syllabus — the curriculum this SBA is assessed against.</>
                : <>Topics come from the <strong>2013 (OBC)</strong> syllabus — the curriculum this SBA is assessed against.</>}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="studio-label">Language</label>
                <select value={form.language} onChange={(e) => set('language', e.target.value)} className="studio-input">
                  {TEACHER_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="studio-label">Extra instructions <span className="font-normal opacity-70">(optional)</span></label>
              <textarea value={form.instructions} maxLength={500} rows={2}
                onChange={(e) => set('instructions', e.target.value)}
                placeholder="Anything specific you want this task to cover."
                className="studio-input" />
            </div>

            <button type="submit" disabled={status === 'generating'}
              className="studio-btn-primary w-full disabled:opacity-50">
              {status === 'generating' ? 'Generating…' : '✨ Generate SBA task'}
            </button>
            {status === 'error' && (
              <p className="text-sm text-rose-700 font-bold">{errorMessage}</p>
            )}
          </form>

          {/* ── Result ── */}
          <div className="lg:col-span-3 studio-card p-5">
            {status === 'generating' && (
              <AiGenerationProgress variant="card" preset="assessment" running title="Setting your SBA task and its marking scheme…" />
            )}

            {status !== 'generating' && !task && (
              <div className="rounded-xl border border-dashed theme-border bg-white/60 py-16 text-center text-sm" style={{ color: '#566f76' }}>
                Choose a subject and task type, then generate. Your ECZ-compliant SBA task appears here.
              </div>
            )}

            {task && (
              <div className="space-y-4">
                <div>
                  <label className="studio-label">School name</label>
                  <input
                    type="text"
                    value={schoolName}
                    maxLength={120}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="Your school name"
                    className="studio-input"
                  />
                  <p className="text-[11px] mt-1" style={{ color: '#7a8e94' }}>
                    Pulled from your profile — edit it here and it appears on the task sheet and the download.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs font-bold theme-text">
                    <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} />
                    Show marking scheme
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    <button type="button" onClick={() => onExport(false)} className="studio-btn-ghost">
                      📄 Learner copy
                    </button>
                    <button type="button" onClick={() => onExport(true)} className="studio-btn-primary">
                      📄 Teacher copy (.docx)
                    </button>
                  </div>
                </div>
                {warning && (
                  <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                    {warning}
                  </p>
                )}
                {generationId && (
                  <p className="text-xs" style={{ color: '#566f76' }}>
                    Saved to your library — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
                  </p>
                )}
                <SbaTaskView task={task} showAnswers={showAnswers} schoolName={schoolName} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
