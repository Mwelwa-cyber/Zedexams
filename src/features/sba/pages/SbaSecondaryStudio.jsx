/**
 * Secondary SBA Studio — /teacher/generate/sba-secondary
 *
 * Generates ONE School Based Assessment task for Form 2 or Form 3 of the ECSEOL
 * language subjects, from the ECZ "Assessment Schemes for ECSEOL 2026". The
 * primary studio (SbaTaskStudio, Grades 5–7) is untouched: it is hard-wired to
 * the 2013 OBC syllabus, three grades and six subjects, whereas this one is
 * driven by Forms, Elements of Construct and the revised Bloom's Taxonomy.
 * What the two share is the OUTPUT — the same `sba_task` shape, the same view,
 * exports and library type — so a secondary task is filed and printed like any
 * other.
 *
 * Every number on this page (tasks per form, marks, which task types a subject
 * offers) comes from `config/sbaSecondary.js`, a re-export of the one module the
 * Cloud Function also reads.
 */

import { noteStudioItemMade } from '../../studioFeedback'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { generateSecondarySbaTask } from '../../../utils/teacherTools'
import { isAiPause } from '../../../utils/aiPause'
import {
  SEC_FORMS,
  SEC_TERMS,
  SEC_BLOOM_LEVELS,
  SEC_SUBJECTS,
  SEC_MIN_TASK_MARKS,
  SEC_MAX_TASK_MARKS,
  getSecondarySubject,
  getSecondaryVariants,
  secondaryTaskTypesFor,
  resolveSecondaryTaskType,
  buildSecondaryBlueprint,
  checkMarkBudget,
  eocCoverage,
  secondaryWeightingLabel,
  resolveSecondaryRequest,
} from '../../../config/sbaSecondary'
import { downloadSbaTaskDocx } from '../../../engines/export-engine/sbaTaskToDocx'
import { downloadSbaTaskPdf } from '../../../engines/export-engine/sbaTaskToPdf'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { attachLibraryToGeneration } from '../../../utils/teacherLibraryService'
import { LIBRARY_TYPES } from '../../../config/library'
import { useAuth } from '../../../contexts/AuthContext'
import { useGenerationGate } from '../../../hooks/useGenerationGate'
import { useIsMounted } from '../../../hooks/useIsMounted'
import { useAiOperationLock } from '../../../hooks/useAiOperationLock'
import { stableFingerprint } from '../../../hooks/aiOperationLockCore'
import { useGenerationInUrl } from '../../../hooks/useGenerationInUrl'
import { ClipboardCheck, PenLine } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import StudioOutputBoundary from '../../../shared/components/StudioOutputBoundary'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LiveGenerationCanvas from '../../../shared/components/LiveGenerationCanvas'
import { useToast } from '../../../shared/components/Toast'
import SbaTaskView from '../components/SbaTaskView'
import SbaSheetCheck from '../components/SbaSheetCheck'
import { sbaSheetFaults } from '../../../shared/utils/sbaTaskToPaper'
import { useSbaClass } from '../lib/useSbaClass'
import { planKey, readPlanMarks, rememberPlanMarks } from '../lib/planMarks'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const MAX_BLOOM = 3

// Teaching Profile subjects that have a secondary SBA scheme.
const PROFILE_SUBJECTS = {
  english: 'english',
  literature_in_english: 'literature_english',
  zambian_language: 'zambian_languages',
  cinyanja: 'zambian_languages',
}

export default function SbaSecondaryStudio() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const { ensureCanGenerate } = useGenerationGate(currentUser?.uid)
  const [form, setForm] = useState({
    subject: 'english',
    variant: '',
    form: 'F2',
    slotKey: 'F2-1',
    taskType: '',
    eoc: '',
    term: 'Term 1',
    marks: 17,
    bloomLevels: [],
    topic: '',
    setText: '',
    instructions: '',
  })
  // Teacher's per-slot marks for each plan (subject and Form), kept on this
  // device. A plan starts from the scheme's even split; the teacher edits it to
  // match their own.
  const uid = currentUser?.uid
  const [marksByPlan, setMarksByPlan] = useState(() => readPlanMarks(uid, window.localStorage))
  const plan = planKey(form.subject, form.form)
  const marksByKey = useMemo(() => marksByPlan[plan] || {}, [marksByPlan, plan])
  const setPlanMarks = (slotKey, n) => {
    const next = { ...marksByPlan, [plan]: { ...marksByKey, [slotKey]: n } }
    setMarksByPlan(next)
    rememberPlanMarks(uid, next, window.localStorage)
  }
  const [status, setStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const [task, setTask] = useState(null)
  const [generationId, setGenerationId] = useState(null)
  const [usage, setUsage] = useState(null)
  const [warning, setWarning] = useState('')
  const [showAnswers, setShowAnswers] = useState(true)
  const [handedOff, setHandedOff] = useState(false)
  const { teacherClass, classes, context } = useSbaClass()
  const touchedRef = useRef(false)
  const isMounted = useIsMounted()
  const runRef = useRef(0)
  const toast = useToast()
  const [schoolName, setSchoolName] = useState(
    userProfile?.school || userProfile?.schoolName || '',
  )
  useEffect(() => {
    setSchoolName((prev) => prev || userProfile?.school || userProfile?.schoolName || '')
  }, [userProfile?.school, userProfile?.schoolName])

  // What the task on screen was made for: its file name and library filing go by
  // this, not by the form, which can show something else (after a refresh it
  // shows the defaults).
  const [madeFor, setMadeFor] = useState({})
  const { rememberGeneration, forgetGeneration } = useGenerationInUrl({
    tool: 'sba_task',
    uid: currentUser?.uid,
    onRestore: (output, gen) => {
      const inputs = gen.inputs || {}
      setTask(output)
      setMadeFor({
        form: inputs.form || output.header?.grade,
        subject: inputs.subject || output.header?.subject,
        term: inputs.term || output.header?.term,
      })
      setGenerationId(gen.id)
      setStatus('success')
      setHandedOff(true)
    },
  })
  const { run: runGenerateLocked } = useAiOperationLock('sba-secondary-studio:generate')

  const subject = getSecondarySubject(form.subject)
  const variants = getSecondaryVariants(subject)
  const taskTypes = useMemo(() => secondaryTaskTypesFor(form.subject), [form.subject])
  const blueprint = useMemo(() => buildSecondaryBlueprint(form.subject, form.form), [form.subject, form.form])
  const budget = checkMarkBudget(blueprint, marksByKey)
  const columns = useMemo(() => (blueprint ? blueprint.columns.map((c) => ({
    ...c,
    marks: Number.isFinite(Number(marksByKey[c.key])) && marksByKey[c.key] !== undefined
      ? Number(marksByKey[c.key]) : c.marks,
  })) : []), [blueprint, marksByKey])
  const coverage = subject ? eocCoverage(subject, columns.map((c) => c.eoc)) : { covered: [], missing: [] }
  const currentType = resolveSecondaryTaskType(form.subject, form.taskType)
  const currentEoc = subject?.eocs.find((e) => e.id === form.eoc)
  const formMeta = subject?.forms[form.form]

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Select a slot in the plan: it fills term, type, EoC and marks.
  function pickSlot(col) {
    touchedRef.current = true
    setForm((f) => ({
      ...f, slotKey: col.key, term: col.term, taskType: col.type, eoc: col.eoc, marks: col.marks,
    }))
  }

  // Changing subject or form re-seeds from slot 1 of the new blueprint.
  useEffect(() => {
    if (!blueprint) return
    // The plan's first task in the term school is in, when the plan has one.
    const first = blueprint.columns.find((c) => c.term === `Term ${context?.termNumber}`) || blueprint.columns[0]
    if (first) {
      setForm((f) => ({
        ...f, slotKey: first.key, term: first.term, taskType: first.type, eoc: first.eoc,
        marks: marksByKey[first.key] ?? first.marks,
        variant: variants.length ? (variants.some((v) => v.value === f.variant) ? f.variant : '') : '',
      }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.subject, form.form])

  // Start on the teacher's own Form and subject, until they change something.
  useEffect(() => {
    if (touchedRef.current) return
    const own = [teacherClass, ...classes].find((c) => c?.form && PROFILE_SUBJECTS[c.subject])
    if (!own) return
    const subjectKey = PROFILE_SUBJECTS[own.subject]
    setForm((f) => (f.form === own.form && f.subject === subjectKey ? f
      : { ...f, form: own.form, subject: subjectKey, variant: '' }))
  }, [teacherClass, classes])

  // A task type carries its own default EoC.
  function changeTaskType(value) {
    const t = resolveSecondaryTaskType(form.subject, value)
    setForm((f) => ({ ...f, taskType: value, eoc: t?.eoc || f.eoc }))
  }

  function setSlotMarks(col, raw) {
    touchedRef.current = true
    const n = Math.max(0, Math.round(Number(raw) || 0))
    setPlanMarks(col.key, n)
    if (col.key === form.slotKey) set('marks', n)
  }

  function toggleBloom(level) {
    setForm((f) => {
      const has = f.bloomLevels.includes(level)
      if (has) return { ...f, bloomLevels: f.bloomLevels.filter((b) => b !== level) }
      if (f.bloomLevels.length >= MAX_BLOOM) return f
      return { ...f, bloomLevels: [...f.bloomLevels, level] }
    })
  }

  const slotLabel = blueprint
    ? `Task ${columns.find((c) => c.key === form.slotKey)?.number ?? ''} of ${blueprint.taskCount}, ${form.form === 'F2' ? 'Form 2' : 'Form 3'}`
    : ''

  const request = {
    subject: form.subject,
    variant: form.variant,
    form: form.form,
    taskType: form.taskType,
    eoc: form.eoc,
    term: form.term,
    marks: form.marks,
    bloomLevels: form.bloomLevels,
    topic: form.topic,
    setText: form.setText,
    instructions: form.instructions,
    slotLabel,
  }
  const resolved = resolveSecondaryRequest(request)
  const isLiterature = /literature/i.test(subject?.label || '')

  const libraryMeta = (made = madeFor) => ({
    libraryType: LIBRARY_TYPES.SBA_TASKS,
    syllabusHint: 'CBC',
    grade: made.form,
    subject: made.subject,
    term: made.term ? Number(String(made.term).replace(/\D/g, '')) : null,
  })

  async function onGenerate(e) {
    e?.preventDefault?.()
    if (!resolved.ok) return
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
    const lockResult = await runGenerateLocked({
      fingerprint: stableFingerprint(request),
      action: async (idempotencyKey) => {
        const outcome = await generateSecondarySbaTask({ ...request, idempotencyKey })
        if (!outcome.ok) {
          // Thrown so the lock keeps the key for a same-input retry (never re-billed).
          const err = new Error(outcome.error || 'Generation failed')
          err.response = outcome
          throw err
        }
        return outcome
      },
    })
    if (run !== runRef.current || !isMounted.current) return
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
    const made = { form: request.form, subject: request.subject, term: request.term }
    setTask(res.data.task)
    setMadeFor(made)
    noteStudioItemMade('sba_task')
    setGenerationId(res.data.generationId)
    rememberGeneration(res.data.generationId)
    setUsage(res.data.usage)
    setWarning(res.data.warning || '')
    setStatus('success')
    if (res.data.generationId) {
      attachLibraryToGeneration(res.data.generationId, libraryMeta(made)).catch(() => {})
    }
  }

  function saveToLibrary() {
    if (generationId) attachLibraryToGeneration(generationId, libraryMeta()).catch(() => {})
  }

  const exportName = (learner, ext) => buildDownloadName({
    docType: learner ? 'SBA Task (learner)' : 'SBA Task',
    grade: madeFor.form,
    subject: getSecondarySubject(madeFor.subject)?.label || madeFor.subject,
    topic: task?.header?.taskType || 'task',
    ...(ext ? { ext } : {}),
  })
  const exportOpts = (includeAnswers) => ({
    includeAnswers,
    schoolName,
  })

  const sheetStopped = sbaSheetFaults(task).stops.length > 0

  async function onExport(includeAnswers) {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_task' })) return
    if (!task) return
    try {
      await downloadSbaTaskDocx(task, exportName(!includeAnswers), exportOpts(includeAnswers))
    } catch (err) {
      console.error('[SbaSecondaryStudio] export failed', err)
      toast.error('Could not create the file. Please try again.')
    }
  }
  async function onExportPdf(includeAnswers) {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_task' })) return
    if (!task) return
    try {
      await downloadSbaTaskPdf(task, exportName(!includeAnswers, 'pdf'), exportOpts(includeAnswers))
    } catch (err) {
      console.error('[SbaSecondaryStudio] pdf export failed', err)
      toast.error('Could not create the PDF. Please try again.')
    }
  }

  const notesCard = { color: 'var(--zt-text-muted)' }

  return (
    <div className="studio-page">
      <SeoHelmet title="Secondary SBA Studio" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="Forms 2–3 · Language subjects"
          title="Secondary SBA Studio"
          subtitle="One School Based Assessment task at a time for the ECSEOL language subjects — the right task type, Element of Construct and marking scheme for the form."
          icon={ClipboardCheck}
        />

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to="/teacher/sba" className="studio-btn-ghost">← SBA Hub</Link>
          <Link to="/teacher/generate/sba" className="studio-btn-ghost">Primary SBA Studio (Grades 4–7) →</Link>
        </div>

        <section className="studio-card p-4 mb-4 border-l-4 text-xs space-y-1" style={{ borderLeftColor: '#b45309', ...notesCard }}>
          <p>
            <strong>Check before you use.</strong> The ECZ scoring rubrics sit in a separate document,
            <em> School Based Assessment Guidelines for ECSEOL</em>, which is not built into ZedExams. The
            criteria written here are a draft from the assessment scheme — confirm them against the Guidelines.
            Tasks are <strong>not grounded on a stored secondary syllabus</strong>.
          </p>
          {subject?.variants && (
            <p>
              Text in Zambian languages is AI-generated and needs review by a competent speaker before
              learners see it — especially for Lunda, Luvale and Kiikaonde.
            </p>
          )}
        </section>

        <div className="grid lg:grid-cols-5 gap-6">
          <form onSubmit={onGenerate} onChange={() => { touchedRef.current = true }} className="lg:col-span-2 studio-card p-5 space-y-4 self-start">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="studio-label" htmlFor="sec-subject">Subject</label>
                <select id="sec-subject" value={form.subject} className="studio-input"
                  onChange={(e) => set('subject', e.target.value)}>
                  {SEC_SUBJECTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="sec-form">Form</label>
                <select id="sec-form" value={form.form} className="studio-input"
                  onChange={(e) => set('form', e.target.value)}>
                  {SEC_FORMS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </div>
            </div>

            {variants.length > 0 && (
              <div>
                <label className="studio-label" htmlFor="sec-variant">Zambian language</label>
                <select id="sec-variant" value={form.variant} className="studio-input"
                  onChange={(e) => set('variant', e.target.value)}>
                  <option value="">— Choose a language —</option>
                  {variants.map((v) => <option key={v.value} value={v.value}>{v.label || v.language}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className="studio-label" htmlFor="sec-type">Task type</label>
              <select id="sec-type" value={form.taskType} className="studio-input"
                onChange={(e) => changeTaskType(e.target.value)}>
                {taskTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              {currentType && (
                <p className="text-xs mt-1" style={notesCard}>
                  {currentType.mode === 'oral' ? 'Spoken task — marked on an observation sheet.'
                    : currentType.mode === 'project' ? 'Project — marked across its stages.'
                      : currentType.marking === 'criteria_rubric' ? 'Written product — marked against criteria.'
                        : 'Written task — marked with an answer key.'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="studio-label" htmlFor="sec-eoc">Element of Construct</label>
                <select id="sec-eoc" value={form.eoc} className="studio-input" onChange={(e) => set('eoc', e.target.value)}>
                  {subject?.eocs.map((e) => <option key={e.id} value={e.id}>{e.id} · {e.skill}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="sec-term">Term</label>
                <select id="sec-term" value={form.term} className="studio-input" onChange={(e) => set('term', e.target.value)}>
                  {SEC_TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            {currentEoc && <p className="text-xs -mt-2" style={notesCard}>{currentEoc.title}</p>}

            <div>
              <label className="studio-label" htmlFor="sec-marks">Marks for this task</label>
              <input id="sec-marks" type="number" className="studio-input"
                min={SEC_MIN_TASK_MARKS} max={SEC_MAX_TASK_MARKS} value={form.marks}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value) || 0)
                  set('marks', n)
                  const col = columns.find((c) => c.key === form.slotKey)
                  if (col) setPlanMarks(col.key, n)
                }} />
            </div>

            <fieldset>
              <legend className="studio-label">
                Bloom level <span className="font-normal opacity-70">(revised, up to {MAX_BLOOM})</span>
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {SEC_BLOOM_LEVELS.map((b) => {
                  const on = form.bloomLevels.includes(b)
                  return (
                    <button type="button" key={b} aria-pressed={on} onClick={() => toggleBloom(b)}
                      className={on ? 'studio-btn-primary' : 'studio-btn-ghost'}
                      style={{ fontSize: 12, padding: '8px 12px' }}>
                      {b}
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <div>
              <label className="studio-label" htmlFor="sec-topic">Topic / focus <span className="font-normal opacity-70">(optional)</span></label>
              <input id="sec-topic" type="text" className="studio-input" maxLength={160} value={form.topic}
                onChange={(e) => set('topic', e.target.value)} placeholder="e.g. Giving directions, a school debate on cyberbullying" />
            </div>

            {isLiterature && (
              <div>
                <label className="studio-label" htmlFor="sec-settext">Set text / extract <span className="font-normal opacity-70">(optional)</span></label>
                <textarea id="sec-settext" className="studio-input" rows={4} maxLength={3000} value={form.setText}
                  onChange={(e) => set('setText', e.target.value)}
                  placeholder="Paste the extract the questions should be based on. Left empty, the task uses a short original extract — it never reproduces a published text." />
              </div>
            )}

            <div>
              <label className="studio-label" htmlFor="sec-extra">Extra instructions <span className="font-normal opacity-70">(optional)</span></label>
              <textarea id="sec-extra" className="studio-input" rows={2} maxLength={500} value={form.instructions}
                onChange={(e) => set('instructions', e.target.value)} />
            </div>

            {!resolved.ok && (
              <ul className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 space-y-0.5">
                {resolved.errors.map((m) => <li key={m}>{m}</li>)}
              </ul>
            )}

            <button type="submit" disabled={status === 'generating' || !resolved.ok}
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

          <StudioOutputBoundary onRetry={() => setStatus('idle')}>
            <div className="lg:col-span-3 space-y-4">
              {subject && formMeta && blueprint && (
                <section className="studio-card p-4" aria-label="The form's SBA plan">
                  <h2 className="text-sm font-black theme-text">
                    {subject.label} · {form.form === 'F2' ? 'Form 2' : 'Form 3'} plan
                  </h2>
                  <p className="text-xs mt-1" style={notesCard}>
                    {blueprint.taskCount} tasks · {blueprint.total} marks · SBA : Examination{' '}
                    <strong>{secondaryWeightingLabel(subject)}</strong>
                    {blueprint.focus ? ` · ${blueprint.focus}` : ''}
                  </p>
                  {!blueprint.termsStated && (
                    <p className="text-xs mt-1" style={notesCard}>
                      The scheme does not say which term each task falls in, or how its marks divide —
                      the spread below is a suggestion you can edit.
                    </p>
                  )}
                  <div className="overflow-x-auto mt-3">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left" style={notesCard}>
                          <th className="py-1 pr-2">#</th><th className="pr-2">Term</th>
                          <th className="pr-2">Task</th><th className="pr-2">EoC</th><th>Marks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {columns.map((c) => {
                          const sel = c.key === form.slotKey
                          return (
                            <tr key={c.key} className={sel ? 'font-bold' : ''}
                              style={sel ? { background: 'rgba(14,116,144,0.08)' } : undefined}>
                              <td className="py-1 pr-2">
                                <button type="button" className="underline" onClick={() => pickSlot(c)}
                                  aria-label={`Use task ${c.number}`}>
                                  {c.number}
                                </button>
                              </td>
                              <td className="pr-2">{c.term}</td>
                              <td className="pr-2">{resolveSecondaryTaskType(form.subject, c.type)?.label || c.type}</td>
                              <td className="pr-2">{c.eoc}</td>
                              <td>
                                <input type="number" aria-label={`Marks for task ${c.number}`} min={0} max={SEC_MAX_TASK_MARKS}
                                  className="studio-input" style={{ width: 64, padding: '2px 6px' }}
                                  value={c.marks} onChange={(e) => setSlotMarks(c, e.target.value)} />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p role="status" className="text-xs mt-2 font-bold"
                    style={{ color: budget.status === 'exact' ? '#047857' : '#b45309' }}>
                    {budget.status === 'exact'
                      ? `Marks add up to ${budget.total}.`
                      : `${Math.abs(budget.diff)} mark${Math.abs(budget.diff) === 1 ? '' : 's'} ${budget.status === 'over' ? 'over' : 'short'} of the form's ${budget.total}.`}
                  </p>
                  {coverage.missing.length > 0 && (
                    <p className="text-xs mt-1" style={notesCard}>
                      Not yet covered in this form: {coverage.missing.join(', ')}. The scheme asks SBA to draw on every
                      Element of Construct across the two years.
                    </p>
                  )}
                  {subject.project && (
                    <p className="text-xs mt-1" style={notesCard}>
                      Also: {subject.project.label} — {subject.project.marks} marks ({subject.project.years}).
                    </p>
                  )}
                  {subject.notes.length > 0 && (
                    <ul className="list-disc pl-4 mt-2 text-xs space-y-0.5" style={notesCard}>
                      {subject.notes.map((n) => <li key={n}>{n}</li>)}
                    </ul>
                  )}
                  {subject.discrepancies.length > 0 && (
                    <ul className="mt-2 text-xs space-y-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
                      {subject.discrepancies.map((n) => <li key={n}>{n}</li>)}
                    </ul>
                  )}
                </section>
              )}

              {handedOff && status === 'success' && task ? (
                <div className="studio-card p-5 space-y-4">
                  <div>
                    <label className="studio-label" htmlFor="sec-school">School name</label>
                    <input id="sec-school" type="text" value={schoolName} maxLength={120} className="studio-input"
                      onChange={(e) => setSchoolName(e.target.value)} placeholder="Your school name" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold theme-text">
                      <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} />
                      Show marking scheme
                    </label>
                    <div className="flex gap-2 flex-wrap">
                      <button type="button" onClick={() => onExport(false)} className="studio-btn-ghost">📄 Learner copy (Word)</button>
                      <button type="button" onClick={() => onExportPdf(false)} disabled={sheetStopped} className="studio-btn-ghost disabled:opacity-50 disabled:cursor-not-allowed">📄 Learner copy (PDF)</button>
                      <button type="button" onClick={() => onExport(true)} className="studio-btn-primary">📄 Teacher copy (Word)</button>
                      <button type="button" onClick={() => onExportPdf(true)} disabled={sheetStopped} className="studio-btn-ghost disabled:opacity-50 disabled:cursor-not-allowed">🔑 Teacher copy (PDF)</button>
                    </div>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                    To change the wording, download the Word copy and edit it there.
                  </p>
                  <SbaSheetCheck task={task} onMakeAgain={() => onGenerate()} />
                  {warning && (
                    <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">{warning}</p>
                  )}
                  {generationId && (
                    <p className="text-xs" style={notesCard}>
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
                  docTitle={task?.header?.title || currentType?.label}
                  title="Setting your SBA task…"
                  subtitle="Scenario, task and marking scheme, the ECZ way."
                  emptyState={
                    <div className="rounded-xl border border-dashed theme-border py-16 text-center text-sm" style={notesCard}>
                      Pick a task from the plan (or set your own), then generate. Your task appears here.
                    </div>
                  }
                  errorMessage={[errorMessage, errorDetail].filter(Boolean).join(' — ')}
                  savedToLibrary={Boolean(generationId)}
                  onStop={() => { runRef.current += 1; setStatus('idle') }}
                  onRegenerate={() => onGenerate()}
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
