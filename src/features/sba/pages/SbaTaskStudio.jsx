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

import { noteStudioItemMade } from '../../studioFeedback'
import { useEffect, useMemo, useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { generateSbaTask, TEACHER_LANGUAGES } from '../../../utils/teacherTools'
import { isAiPause } from '../../../utils/aiPause'
import { SBA_CTS_COMPONENTS, SBA_BLOOM_LEVELS } from '../../../config/sba'
import { getSbaCbcMarkOptions } from '../../../config/sbaCbc'
import { SBA_CURRICULUM_CBC, SBA_CURRICULUM_OBC, getSbaCurriculum } from '../../../config/sbaCurriculum'
import { useSbaCurriculum, withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { downloadSbaTaskDocx } from '../../../engines/export-engine/sbaTaskToDocx'
import { downloadSbaTaskPdf } from '../../../engines/export-engine/sbaTaskToPdf'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { checkDownload } from '../../../utils/downloadGuard'
import { attachLibraryToGeneration } from '../../../utils/teacherLibraryService'
import { LIBRARY_TYPES } from '../../../config/library'
import { useAuth } from '../../../contexts/AuthContext'
import { useGenerationGate } from '../../../hooks/useGenerationGate'
import { useIsMounted } from '../../../hooks/useIsMounted'
import { useAiOperationLock } from '../../../hooks/useAiOperationLock'
import { stableFingerprint } from '../../../hooks/aiOperationLockCore'
import { ClipboardCheck, PenLine } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import StudioOutputBoundary from '../../../shared/components/StudioOutputBoundary'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { useGenerationInUrl } from '../../../hooks/useGenerationInUrl'
import { sbaTaskInputDescriptor } from '../../../hooks/draft/descriptors'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import DraftRecoveryPrompt from '../../../shared/components/DraftRecoveryPrompt'
import LiveGenerationCanvas from '../../../shared/components/LiveGenerationCanvas'
import { useToast } from '../../../shared/components/Toast'
import SbaTaskView from '../components/SbaTaskView'
import SbaSheetCheck from '../components/SbaSheetCheck'
import { sbaSheetFaults } from '../../../shared/utils/sbaTaskToPaper'
import SbaWorkflowNote from '../components/SbaWorkflowNote'
import SbaCurriculumSwitch from '../components/SbaCurriculumSwitch'
import { useSbaClass } from '../lib/useSbaClass'
import TopicSubtopicPicker from '../../../shared/components/TopicSubtopicPicker'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const TERMS = [
  { value: '', label: '— Term (optional) —' },
  { value: 'Term 1', label: 'Term 1' },
  { value: 'Term 2', label: 'Term 2' },
  { value: 'Term 3', label: 'Term 3' },
]

// A fresh form for a curriculum: the teacher's own grade, subject and the
// calendar's term, else its first grade and English (the catalogues differ
// between the two instruments).
function blankForm(config, teacherClass, termNumber) {
  const own = teacherClass?.curriculum === config.value ? teacherClass : null
  const grade = own?.grade || config.defaultGrade
  const subject = own?.subject || 'english'
  return {
    grade,
    subject,
    // Old curriculum keeps its original starting task; new starts at the first.
    taskType: config.getTaskType(subject, 'reading_comprehension')?.value || config.getTaskTypes(subject, grade)[0]?.value || '',
    marks: '',
    component: '',
    term: termNumber ? `Term ${termNumber}` : '',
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
  const { curriculum, setCurriculum, autoOld, chosen, config } = useSbaCurriculum()
  const { teacherClass, context } = useSbaClass()
  const termNumber = context?.termNumber
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const [form, setForm] = useState(() => blankForm(config, teacherClass, termNumber))
  // Once the teacher has changed the form, nothing may fill it in for them.
  const touchedRef = useRef(false)
  const [status, setStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const isMounted = useIsMounted()
  const [task, setTask] = useState(null)
  const [generationId, setGenerationId] = useState(null)
  const [usage, setUsage] = useState(null)
  const [warning, setWarning] = useState('')
  // What the task on screen was made for: its file name and library filing go by
  // this, not by the form, which can show something else (after a refresh it
  // shows the defaults).
  const [madeFor, setMadeFor] = useState({})
  const [showAnswers, setShowAnswers] = useState(true)
  // Live Generation Canvas hand-off: watch the task build section by section,
  // then click through to the full editable/export view (see HomeworkStudio).
  const [handedOff, setHandedOff] = useState(false)

  // Keep the finished result reachable across a refresh: the id rides in the URL
  // (?gen=…) and a page that loads with one shows that generation as done.
  const { rememberGeneration, forgetGeneration } = useGenerationInUrl({
    tool: 'sba_task',
    uid: currentUser?.uid,
    onRestore: (output, gen) => {
      const inputs = gen.inputs || {}
      setTask(output)
      setMadeFor({
        curriculum: inputs.curriculum,
        grade: inputs.grade || output.header?.grade,
        subject: inputs.subject || output.header?.subject,
        term: inputs.term || output.header?.term,
      })
      setGenerationId(gen.id)
      setStatus('success')
      setHandedOff(true)
    },
  })
  // Per-run token: stops a resolved callable from hijacking the UI if Stop was
  // clicked before the response landed.
  const runRef = useRef(0)
  // Idempotency lock: one logical generation → one provider call + one saved
  // doc + one usage charge, even across a double-click / rapid tap / refresh /
  // a second tab. generateSbaTask.js's server-side reservation enforces this;
  // this is the client-side belt (mints + persists the key). Separate lock keys
  // for the full generate vs a per-section regenerate so they never collide.
  const { run: runGenerateLocked } = useAiOperationLock('sba-studio:generate')
  const { run: runRegenerateLocked } = useAiOperationLock('sba-studio:regenerate')
  const toast = useToast()
  // School name on the task banner — pre-filled from the teacher's registration
  // profile, but editable in case they set tasks for more than one school.
  const [schoolName, setSchoolName] = useState(
    userProfile?.school || userProfile?.schoolName || '',
  )

  // Keep the field in sync once the profile loads (it can arrive after mount).
  useEffect(() => {
    setSchoolName((prev) => prev || userProfile?.school || userProfile?.schoolName || '')
  }, [userProfile?.school, userProfile?.schoolName])

  // Universal Draft Manager: auto-save the SBA task inputs. The saved form is
  // tagged with its curriculum (untagged = old curriculum, saved before the
  // switch existed). A draft from the other curriculum takes the studio there
  // first, so an old Grade 6/7 draft never lands in the new Grades 4–5 form or
  // vice versa.
  const { featureFlags } = usePlatformSettings().settings
  const restoredFormRef = useRef(null)
  const draft = useDraftManager({
    studioId: 'sba_task',
    uid: currentUser?.uid,
    draftId: 'sba_task-current',
    descriptor: sbaTaskInputDescriptor,
    state: { form: { ...form, curriculum } },
    enabled: Boolean(currentUser?.uid && featureFlags?.universalDrafts !== false),
    onRestore: (payload) => {
      if (!payload?.form) return
      touchedRef.current = true
      const { curriculum: savedCurriculum, ...savedForm } = payload.form
      const draftCurriculum = savedCurriculum || SBA_CURRICULUM_OBC
      if (draftCurriculum !== curriculum) {
        restoredFormRef.current = savedForm
        setCurriculum(draftCurriculum)
        return
      }
      setForm((f) => ({ ...f, ...savedForm }))
    },
  })

  const subjectMeta = config.getSubject(form.subject)
  const taskTypeOptions = useMemo(() => config.getTaskTypes(form.subject, form.grade), [config, form.subject, form.grade])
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
    // A generation still in flight belongs to the OLD curriculum: bump the run
    // token so its completion (success or failure) is discarded on arrival.
    runRef.current += 1
    setForm({ ...blankForm(config, teacherClass, termNumber), ...restoredFormRef.current })
    restoredFormRef.current = null
    setTask(null)
    setGenerationId(null)
    setStatus('idle')
    setWarning('')
  }, [curriculum, config, teacherClass, termNumber])

  // The Teaching Profile can arrive after the page: an untouched form then
  // starts again on the teacher's own class.
  useEffect(() => {
    if (touchedRef.current || lastCurriculumRef.current !== curriculum) return
    if (teacherClass?.curriculum && teacherClass.curriculum !== curriculum) {
      if (!chosen && !autoOld && (teacherClass.grade || teacherClass.subject)) setCurriculum(teacherClass.curriculum)
      return
    }
    setForm((f) => {
      const fresh = blankForm(config, teacherClass, termNumber)
      return f.grade === fresh.grade && f.subject === fresh.subject && f.term === fresh.term ? f : fresh
    })
  }, [teacherClass, termNumber, curriculum, config, chosen, autoOld, setCurriculum])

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

  // The three effects below read the form they are given (`f`), not this
  // render's: a draft restored from the other curriculum is already queued when
  // they run, and must not have its choices written over with defaults.

  // Keep task type valid when the subject or grade changes.
  useEffect(() => {
    // Valid means: exists for the subject AND has a slot in this grade's schedule.
    if (!taskTypeOptions.some((t) => t.value === form.taskType)) {
      setForm((f) => {
        const options = config.getTaskTypes(f.subject, f.grade)
        if (!options.length || options.some((t) => t.value === f.taskType)) return f
        return { ...f, taskType: options[0].value }
      })
    }
  }, [config, taskTypeOptions, form.taskType])

  // Keep the marks choice valid for the task type (new curriculum only).
  useEffect(() => {
    if (!isCbc) return
    if (markOptions.length && !markOptions.includes(Number(form.marks))) {
      setForm((f) => {
        const options = getSbaCbcMarkOptions(f.subject, f.grade, f.taskType)
        if (!options.length || options.includes(Number(f.marks))) return f
        return { ...f, marks: String(options[0]) }
      })
    }
  }, [isCbc, markOptions, form.marks])

  // Default a CTS component when one is required, clear it otherwise.
  useEffect(() => {
    if (needsComponent === Boolean(form.component)) return
    setForm((f) => {
      const needed = Boolean(config.getTaskType(f.subject, f.taskType)?.needsComponent)
      if (needed === Boolean(f.component)) return f
      return { ...f, component: needed ? SBA_CTS_COMPONENTS[0].value : '' }
    })
  }, [config, needsComponent, form.component])

  // What goes to the server: the form plus the curriculum, and (new
  // curriculum only) the schedule marks the teacher picked.
  const sbaRequest = () => ({
    ...form,
    curriculum,
    marks: isCbc ? Number(form.marks) || undefined : undefined,
  })

  const sbaLibraryMeta = (made = madeFor) => ({
    libraryType: LIBRARY_TYPES.SBA_TASKS,
    syllabusHint: (made.curriculum ? getSbaCurriculum(made.curriculum) : config).libraryHint,
    grade: made.grade,
    subject: made.subject,
    term: made.term ? Number(String(made.term).replace(/\D/g, '')) : null,
  })

  // Regenerate a single revealed section: re-run the generator and swap only
  // that key on the current task, leaving the rest of the reveal in place.
  async function regenerateSection(sectionId) {
    if (!ensureCanGenerate('sba_task')) return null
    const run = runRef.current
    const lockResult = await runRegenerateLocked({
      // Section-scoped fingerprint so a regenerate mints its own key rather
      // than resuming the full-generate result.
      fingerprint: stableFingerprint({ ...sbaRequest(), __regenerateSection: sectionId }),
      action: async (idempotencyKey) => {
        const outcome = await generateSbaTask({ ...sbaRequest(), idempotencyKey })
        if (!outcome.ok) {
          const err = new Error(outcome.error || 'Generation failed')
          err.response = outcome
          throw err
        }
        return outcome
      },
    })
    if (lockResult.reason === 'locked') return null
    // The curriculum changed (or a new full generation started) meanwhile.
    if (run !== runRef.current) return null
    const res = lockResult.ok ? lockResult.data : (lockResult.error?.response || { ok: false })
    if (res.ok && res.data?.task) {
      const fresh = res.data.task
      setTask((prev) => (prev ? { ...prev, [sectionId]: fresh[sectionId] } : fresh))
      return fresh
    }
    return null
  }

  function saveToLibrary() {
    if (!generationId) return
    attachLibraryToGeneration(generationId, sbaLibraryMeta()).catch(() => {})
  }

  async function onGenerate(e) {
    e?.preventDefault?.()
    if (!ensureCanGenerate('sba_task')) return
    const run = ++runRef.current
    setHandedOff(false)
    setStatus('generating')
    setErrorMessage('')
    setErrorDetail('')
    setWarning('')
    setTask(null)
    forgetGeneration()
    setGenerationId(null)
    const request = sbaRequest()
    const lockResult = await runGenerateLocked({
      fingerprint: stableFingerprint(request),
      action: async (idempotencyKey) => {
        const outcome = await generateSbaTask({ ...request, idempotencyKey })
        if (!outcome.ok) {
          // generateSbaTask() resolves rather than throws; a genuine failure
          // must be THROWN so the lock keeps the key reserved for a same-input
          // retry (never re-billed) instead of minting a fresh key.
          const err = new Error(outcome.error || 'Generation failed')
          err.response = outcome
          throw err
        }
        return outcome
      },
    })
    if (run !== runRef.current) return
    if (!isMounted.current) return
    if (lockResult.reason === 'locked') {
      // A SBA task the teacher stopped is still being written, so this one was
      // never sent. Say so rather than show "Generating…" with no end.
      setStatus('error')
      setErrorMessage('Your last SBA task is still being made. It will be in My Library. Wait a minute, then try again.')
      setErrorDetail('')
      return
    }
    const res = lockResult.ok ? lockResult.data : (lockResult.error?.response || {
      ok: false, error: lockResult.error?.message || 'We could not make the SBA task. Please try again.',
    })
    if (res.ok && res.data?.status === 'processing') {
      // The lock hook waits for a request already in flight and normally
      // answers with the finished document; if it hands this back, say so.
      setStatus('error')
      setErrorMessage('This SBA task is still being made. Please try again in a minute.')
      return
    }
    if (!res.ok) {
      setStatus('error')
      setErrorMessage(res.error || 'We could not make the SBA task. Please try again.')
      setErrorDetail(
        isAiPause(res.error) ? '' : [res.code && `code: ${res.code}`, res.rawMessage && `detail: ${res.rawMessage}`]
          .filter(Boolean).join(' · '),
      )
      return
    }
    const made = { curriculum, grade: request.grade, subject: request.subject, term: request.term }
    setTask(res.data.task)
    setMadeFor(made)
    noteStudioItemMade('sba_task')
    setGenerationId(res.data.generationId)
    rememberGeneration(res.data.generationId)
    setUsage(res.data.usage)
    setWarning(res.data.warning || '')
    setStatus('success')
    draft.clear().catch(() => {})
    if (res.data.generationId) {
      attachLibraryToGeneration(res.data.generationId, sbaLibraryMeta(made)).catch(() => {})
    }
  }

  async function onExport(includeAnswers) {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_task' })) return
    if (!task) return
    const name = buildDownloadName({
      docType: includeAnswers ? 'SBA Task' : 'SBA Task (learner)',
      grade: madeFor.grade,
      subject: madeFor.subject,
      topic: task.header?.taskType || 'task',
    })
    // Deterministic, zero-cost guard: warn (never block) if the file is junk-named,
    // titleless, or doesn't match the requested grade/subject.
    const { ok, problems } = checkDownload({
      tool: 'sbaTask',
      filename: name,
      output: task,
      inputs: { grade: madeFor.grade, subject: madeFor.subject, topic: task.header?.taskType },
    })
    if (!ok) setWarning(`Heads up: ${problems.map((p) => p.message).join(' ')}`)
    try {
      await downloadSbaTaskDocx(task, name, {
        includeAnswers,
        schoolName,
      })
    } catch (err) {
      console.error('[SbaTaskStudio] export failed', err)
      toast.error('Could not create the file. Please try again.')
    }
  }

  const sheetStopped = sbaSheetFaults(task).stops.length > 0

  async function onExportPdf(includeAnswers) {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_task' })) return
    if (!task) return
    const name = buildDownloadName({
      docType: includeAnswers ? 'SBA Task' : 'SBA Task (learner)',
      grade: madeFor.grade,
      subject: madeFor.subject,
      topic: task.header?.taskType || 'task',
      ext: 'pdf',
    })
    try {
      await downloadSbaTaskPdf(task, name, {
        includeAnswers,
        schoolName,
      })
    } catch (err) {
      console.error('[SbaTaskStudio] pdf export failed', err)
      toast.error('Could not create the PDF. Please try again.')
    }
  }

  return (
    <div className="studio-page">
      <SeoHelmet title="SBA Studio" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow={`Primary SBA Studio · Grades ${isCbc ? '4–5' : '5–7'}`}
          title="School Based Assessment tasks, the ECZ way"
          subtitle={isCbc
            ? 'One compliant task at a time — the right task type and marking scheme for Grades 4–5 under the new curriculum. No multiple choice.'
            : 'One compliant task at a time — the right task type, Bloom level and marking scheme for Grades 5–7. No multiple choice.'}
          icon={ClipboardCheck}
        />

        <SbaCurriculumSwitch curriculum={curriculum} onChange={setCurriculum} autoOld={autoOld} />

        <SbaWorkflowNote current="studio" curriculum={curriculum} />

        <p className="text-xs mb-3" style={{ color: 'var(--zt-text-muted)' }}>
          Teaching Forms 2–3 (language subjects)?{' '}
          <Link to="/teacher/generate/sba-secondary" className="font-bold underline">
            Use the Secondary SBA Studio →
          </Link>
        </p>

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to={withSbaCurriculum('/teacher/generate/sba-tracker', curriculum)} className="studio-btn-ghost">
            🧮 Open the SBA Mark Tracker →
          </Link>
          <Link to={withSbaCurriculum('/teacher/generate/sba-planner', curriculum)} className="studio-btn-ghost">
            🗂️ Open the SBA Year Planner →
          </Link>
        </div>

        <div className="mb-4"><DraftRecoveryPrompt {...draft} label="SBA task" /></div>

        <div className="grid lg:grid-cols-5 gap-6">
          {/* ── Form ── */}
          <form onSubmit={onGenerate} onChange={() => { touchedRef.current = true }} className="lg:col-span-2 studio-card p-5 space-y-4 self-start">
            <div className="flex justify-end">
              <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="studio-label" htmlFor="sba-grade">Grade</label>
                <select id="sba-grade" value={form.grade}
                  onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {config.grades.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="sba-subject">Subject</label>
                <select id="sba-subject" value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="studio-label" htmlFor="sba-type">Task type</label>
              <select id="sba-type" value={form.taskType} onChange={(e) => set('taskType', e.target.value)} className="studio-input">
                {taskTypeOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.group && subjectMeta?.kind === 'language' ? `${t.group} · ` : ''}{t.label}{t.defaultMarks ? ` (${t.defaultMarks})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {isCbc && markOptions.length > 0 && (
              <div>
                <label className="studio-label" htmlFor="sba-marks">Marks</label>
                <select id="sba-marks" value={form.marks} onChange={(e) => set('marks', e.target.value)} className="studio-input">
                  {markOptions.map((m) => <option key={m} value={m}>{m} marks</option>)}
                </select>
                <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
                  As allocated in the ECZ 2026 assessment schedule for this task type.
                </p>
              </div>
            )}

            {needsComponent && (
              <div>
                <label className="studio-label" htmlFor="sba-component">CTS component</label>
                <select id="sba-component" value={form.component}
                  onChange={(e) => setForm((f) => ({ ...f, component: e.target.value, topic: '', outcome: '' }))}
                  className="studio-input">
                  {SBA_CTS_COMPONENTS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="studio-label" htmlFor="sba-term">Term</label>
                <select id="sba-term" value={form.term} onChange={(e) => set('term', e.target.value)} className="studio-input">
                  {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="sba-bloom">Bloom level</label>
                <select id="sba-bloom" value={form.bloomLevel} onChange={(e) => set('bloomLevel', e.target.value)} className="studio-input">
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
            <p className="text-xs -mt-2" style={{ color: 'var(--zt-text-muted)' }}>
              {isCbc
                ? <>Topics come from the <strong>2023 (CBC)</strong> syllabus — the curriculum this SBA is assessed against.</>
                : <>Topics come from the <strong>2013 (OBC)</strong> syllabus — the curriculum this SBA is assessed against.</>}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="studio-label" htmlFor="sba-language">Language</label>
                <select id="sba-language" value={form.language} onChange={(e) => set('language', e.target.value)} className="studio-input">
                  {TEACHER_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="studio-label" htmlFor="sba-extra">Extra instructions <span className="font-normal opacity-70">(optional)</span></label>
              <textarea id="sba-extra" value={form.instructions} maxLength={500} rows={2}
                onChange={(e) => set('instructions', e.target.value)}
                placeholder="Anything specific you want this task to cover."
                className="studio-input" />
            </div>

            <button type="submit" disabled={status === 'generating'}
              className="studio-btn-primary w-full disabled:opacity-50">
              {status === 'generating' ? 'Generating…' : <><PenLine size={16} aria-hidden="true" /> Generate SBA task</>}
            </button>
            {usage && (
              <div className="text-xs theme-text-secondary text-center">
                {usage.used}/{usage.limit} SBA tasks used on the{' '}
                <span className="font-bold capitalize">{usage.plan}</span> plan this month
              </div>
            )}
          </form>

          {/* ── Result ── */}
          <StudioOutputBoundary onRetry={() => setStatus('idle')}>
          <div className="lg:col-span-3">
            {handedOff && status === 'success' && task ? (
              <div className="studio-card p-5 space-y-4">
                <div>
                  <label className="studio-label" htmlFor="sba-school">School name</label>
                  <input
                    id="sba-school"
                    type="text"
                    value={schoolName}
                    maxLength={120}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="Your school name"
                    className="studio-input"
                  />
                  <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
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
                      📄 Learner copy (Word)
                    </button>
                    <button type="button" onClick={() => onExportPdf(false)} disabled={sheetStopped} className="studio-btn-ghost disabled:opacity-50 disabled:cursor-not-allowed">
                      📄 Learner copy (PDF)
                    </button>
                    <button type="button" onClick={() => onExport(true)} className="studio-btn-primary">
                      📄 Teacher copy (Word)
                    </button>
                    <button type="button" onClick={() => onExportPdf(true)} disabled={sheetStopped} className="studio-btn-ghost disabled:opacity-50 disabled:cursor-not-allowed">
                      🔑 Teacher copy (PDF)
                    </button>
                  </div>
                </div>
                <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                  To change the wording, download the Word copy and edit it there.
                </p>
                <SbaSheetCheck task={task} onMakeAgain={() => onGenerate()} />
                {warning && (
                  <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                    {warning}
                  </p>
                )}
                {generationId && (
                  <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                    Saved to your library — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
                  </p>
                )}
                <SbaTaskView task={task} showAnswers={showAnswers} schoolName={schoolName} />
              </div>
            ) : (
              <LiveGenerationCanvas
                tool="sba"
                status={status}
                result={task}
                docTitle={task?.header?.title || currentTaskType?.label}
                title="Setting your SBA task…"
                subtitle="Task, stimulus and marking scheme, the ECZ way."
                emptyState={
                  <div className="rounded-xl border border-dashed theme-border py-16 text-center text-sm" style={{ color: 'var(--zt-text-muted)' }}>
                    Choose a subject and task type, then generate. Your ECZ-compliant SBA task appears here.
                  </div>
                }
                errorMessage={[errorMessage, errorDetail].filter(Boolean).join(' — ')}
                choicesSaved
                savedToLibrary={Boolean(generationId)}
                onStop={() => { runRef.current += 1; setStatus('idle') }}
                onRegenerate={() => onGenerate()}
                onRegenerateSection={regenerateSection}
                onSaveToLibrary={saveToLibrary}
                onContinueEditing={() => setHandedOff(true)}
                onRetry={() => setStatus('idle')}
                continueLabel="Continue to download"
              />
            )}
          </div>
          </StudioOutputBoundary>
        </div>
      </div>
    </div>
  )
}
