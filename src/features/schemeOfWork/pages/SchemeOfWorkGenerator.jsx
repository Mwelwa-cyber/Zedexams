import { noteStudioItemMade } from '../../studioFeedback'
import { useState, useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { useGenerationGate } from '../../../hooks/useGenerationGate'
import { useIsMounted } from '../../../hooks/useIsMounted'
import {
  generateSchemeOfWork,
  TEACHER_LANGUAGES,
  SCHEME_TERMS,
} from '../../../utils/teacherTools'
import { downloadSchemeOfWorkPdf } from '../../../engines/export-engine/schemeOfWorkToPdf'
import { buildDownloadName } from '../../../utils/downloadFilename'
import SchemeOfWorkView from '../components/SchemeOfWorkView'
import SchemeEditableTable from '../components/SchemeEditableTable'
import SchemePreviewCard from '../components/SchemePreviewCard'
import ObcLayoutPicker from '../components/ObcLayoutPicker'
import { useFormDefaultsFromUrl } from '../../../utils/useFormDefaultsFromUrl'
import { CalendarRange } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import {
  attachLibraryToGeneration,
  isFreePlanTeacher,
  listMyGenerations,
  titleForGeneration,
  updateGenerationContent,
} from '../../../utils/teacherLibraryService'
import { LIBRARY_TYPES } from '../../../config/library'
import LiveGenerationCanvas from '../../../shared/components/LiveGenerationCanvas'
import { FreePreviewUpsell } from '../../teacherPaywall'
import { StudioNextSteps } from '../../teacherPaywall'
import { capture } from '../../../utils/analytics'
import {
  FREE_PREVIEW_LIMITS,
  STARTER_NAME,
  isOnStarter,
  resolveTeacherPlan,
} from '../../../engines/payment-engine/teacherPlans'
import { giftsLeft } from '../../../engines/payment-engine/teacherGifts'
import { useToast } from '../../../shared/components/Toast'
import StudioCurriculumSelector from '../../../shared/components/StudioCurriculumSelector'
import { curriculumSeedFromProfile, lessonStudioSeed } from '../../../utils/teacherDefaults'
import { getSchoolProfile } from '../../../utils/schoolProfileService'
import { SCHOOL_RESOURCE_LEVELS, DEFAULT_SCHOOL_RESOURCES } from '../../../config/schoolResources'
import { readActiveAssignmentSeed, resolveStudioSeed } from '../../../utils/activeAssignmentSeed'
import StudioAssignmentChangeNotice from '../../../shared/components/StudioAssignmentChangeNotice'
import { SOURCE_META } from '../components/SchemeOfWorkView'
import {
  FieldText,
  FieldTextarea,
  FieldSelect,
  AdvancedOptions,
  GenerateButton,
  StudioEmptyState,
} from '../../../shared/components/studioFields'
import StudioOutputBoundary from '../../../shared/components/StudioOutputBoundary'
import { useStudioInputDraft } from '../../../hooks/draft/useStudioInputDraft'
import { useGenerationInUrl } from '../../../hooks/useGenerationInUrl'
import { schemeInputDescriptor } from '../../../hooks/draft/descriptors'
import { useLibraryDocSave } from '../../../hooks/useLibraryDocSave'
import LibrarySaveStatus from '../../../shared/components/LibrarySaveStatus'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import DraftRecoveryPrompt from '../../../shared/components/DraftRecoveryPrompt'
import { getCalendarYears, getCurrentForecastWeek } from '../../../utils/moeCalendar'
import { resolveSchemeTermYear, isOffCurrentTerm } from '../lib/schemeCalendarDefaults'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import {
  buildTermPlan,
  reserveWeeks,
  toWeekPlanPayload,
  reservedWeekCount,
  deliveryWeekCount,
  defaultRevisionWeeks,
  fitPlanToWeeks,
  clampSchemeWeeks,
  MIN_SCHEME_WEEKS,
  MAX_SCHEME_WEEKS,
} from '../lib/schemeTermPlan'
import { matchFrameworkSubject, periodsPerWeekLabel } from '../../../curriculum/resolvers/frameworkSubjectMatch'
import { evaluate as evaluateReadiness } from '../lib/schemeReadiness'
import { normalizeCurriculum, normalizeObcLayout, curriculumLabel, schemeCurriculum } from '../../../shared/utils/schemeFormat'
import { readString, writeString } from '../../../shared/utils/safeStorage'
import { buildForecastDays } from '../../../shared/utils/weeklyForecast'
import { lessonPlanLink } from '../../../shared/utils/lessonPlanLink'
import { genYear } from '../../../utils/prepareThisWeek'
import { stampEditHistory } from '../../../utils/schemeEditHistory'
import { useSubjectTopics } from '../../../shared/hooks/useSubjectTopics'
import SchemeTermPreview from '../components/SchemeTermPreview'
import { toTopicSelectionPayload } from '../lib/schemeTermDivision'
import { useAiOperationLock } from '../../../hooks/useAiOperationLock'
import { stableFingerprint } from '../../../hooks/aiOperationLockCore'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const CALENDAR_YEARS = getCalendarYears()

/** Where a teacher's last choice of OBC layout is kept, on this device. */
const obcLayoutKey = (uid) => `zedexams:scheme-obc-layout:${uid}`

/** Parse a comma/space-separated list of week numbers within 1..max. */
function parseWeeks(str, max) {
  return Array.from(new Set(
    String(str || '')
      .split(/[,\s]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= max),
  ))
}

export default function SchemeOfWorkGenerator() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const { ensureCanGenerate } = useGenerationGate(currentUser?.uid)
  const urlDefaults = useFormDefaultsFromUrl()
  // Selector seed: a deep-link handoff (?grade=…) wins; otherwise the teacher's
  // saved curriculum defaults. Read once on mount by the selector; recovering a
  // draft re-seeds it and bumps selectorKey to remount on the saved curriculum.
  const [selectorSeed, setSelectorSeed] = useState(() =>
    resolveStudioSeed({
      urlSeed: urlDefaults,
      activeSeed: readActiveAssignmentSeed(currentUser?.uid),
      profileSeed: curriculumSeedFromProfile(userProfile),
    }),
  )
  const [selectorKey, setSelectorKey] = useState(0)
  // Open on the term the teacher is actually in, read from the School Calendar
  // (falls back to Term 1 / current year between terms). A ?term= deep-link and
  // a recovered draft still win (spread below / draft restore).
  const calendarTermYear = useMemo(
    () => resolveSchemeTermYear({
      forecastWeek: getCurrentForecastWeek(),
      calendarYears: CALENDAR_YEARS,
      todayYear: new Date().getFullYear(),
    }),
    [],
  )
  const [form, setForm] = useState(() => ({
    term: calendarTermYear.term,
    year: calendarTermYear.year,
    weeksOverride: '', // '' = use the calendar's teaching-week count
    examWeeks: '', // comma-separated week numbers; '' → defaults to the last week
    revisionWeeks: '',
    manualPeriods: '', // periods/week the teacher types when the framework has none
    language: 'english',
    teacherName: userProfile?.displayName || userProfile?.fullName || '',
    school: userProfile?.school || userProfile?.schoolName || '',
    instructions: '',
    ...urlDefaults,
  }))
  const [curr, setCurr] = useState({})
  // Impact confirmation for the "Use current term" one-click (never changes term
  // silently; keeps + recalculates the teacher's reservations).
  const [confirmUseCurrent, setConfirmUseCurrent] = useState(false)
  const [status, setStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const isMounted = useIsMounted()
  const [scheme, setScheme] = useState(null)
  const [generationId, setGenerationId] = useState(null)
  const [usage, setUsage] = useState(null)
  const [previewInfo, setPreviewInfo] = useState(null)
  const [warning, setWarning] = useState('')
  const [advisories, setAdvisories] = useState([])
  const [curriculumSource, setCurriculumSource] = useState('')
  const [qualityChecks, setQualityChecks] = useState(null)
  const [handedOff, setHandedOff] = useState(false)

  // The class and year of the scheme on screen. One opened from its address
  // arrives while the form still shows the teacher's defaults.
  const [schemeFor, setSchemeFor] = useState(null)
  // The settings fold to one line once there is a scheme to work on.
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmLeaveUnsaved, setConfirmLeaveUnsaved] = useState(false)

  // Edits to the scheme save by themselves, over the same document. The edit
  // note is stamped on what is sent, so a visit leaves one note, not one for
  // every pause in typing.
  const library = useLibraryDocSave({
    doc: scheme && generationId ? scheme : null,
    docId: generationId,
    write: async (id, doc) => {
      await updateGenerationContent(id, { output: stampEditHistory(doc, 'edited in studio') })
      return id
    },
  })

  // Keep the finished result reachable across a refresh: the id rides in the URL
  // (?gen=…) and a page that loads with one shows that generation as done.
  const { openFailed, rememberGeneration, forgetGeneration } = useGenerationInUrl({
    tool: 'scheme_of_work',
    uid: currentUser?.uid,
    onRestore: (output, gen) => {
      library.flush()
      setScheme(output)
      setSchemeFor({ grade: gen.inputs?.grade || '', subject: gen.inputs?.subject || '', year: genYear(gen) })
      setSettingsOpen(false)
      setGenerationId(gen.id)
      library.adopt()
      setStatus('success')
      setHandedOff(true)
    },
  })
  // Per-run token: stops a resolved callable from hijacking the UI if Stop was
  // clicked before the response landed.
  const runRef = useRef(0)

  // Idempotency lock: one logical generation → one provider call + one saved
  // doc + one usage charge, even across a double-click / rapid tap / refresh /
  // a second tab. generateSchemeOfWork.js's server-side reservation enforces
  // this; this is the client-side belt (mints + persists the key). Separate
  // lock keys for the full generate vs a per-section regenerate so they never
  // collide. See CreatePaperModal for the reference wiring.
  const { run: runGenerateLocked } = useAiOperationLock('scheme-studio:generate')
  const { run: runRegenerateLocked } = useAiOperationLock('scheme-studio:regenerate')

  const toast = useToast()
  // Step flow: 'form' (settings) → 'preview' (review & edit term topics) →
  // generated output. planScope decides whether the preview shows one term or
  // all three of the divided syllabus.
  const [step, setStep] = useState('form')
  const [planScope, setPlanScope] = useState('single')
  // The teacher's edits to the term plan. Held here because the review screen
  // unmounts while a term is generated, or when they go back to the settings.
  const [editedPlan, setEditedPlan] = useState(null)
  // The approved overrides (term + topicSelection) for the current generation,
  // kept so "Regenerate" reruns the same approved plan.
  const [genOverrides, setGenOverrides] = useState({})

  // Universal Draft Manager: auto-save the scheme-of-work inputs. Off while a
  // scheme is open and its settings are folded: nobody is filling the form in.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useStudioInputDraft({
    descriptor: schemeInputDescriptor,
    uid: currentUser?.uid,
    form, setForm, curr, setCurr,
    enabled: Boolean(currentUser?.uid && featureFlags?.universalDrafts !== false && !(scheme && status === 'success' && !settingsOpen)),
    onReseedSelector: (c) => { setSelectorSeed(c); setSelectorKey((k) => k + 1) },
  })

  // Teacher's saved Class Timetables — attaching one makes the scheme
  // timetable-aware (periods/week + teaching days for the chosen subject).
  const [timetables, setTimetables] = useState([])
  const [timetableId, setTimetableId] = useState('')

  // "What your school has" — the same saved setting the Lesson Plan Studio
  // reads (schoolProfiles/{uid}.resourceLevel via lessonStudioSeed, gated by AI
  // Memory). Kept beside the form, not in it, so the async read never
  // overwrites a teacher's pick or a recovered draft; a pick in the select
  // (form.resourceLevel) always wins.
  const [savedResourceLevel, setSavedResourceLevel] = useState('')
  const resourceSeededRef = useRef(false)
  useEffect(() => {
    const uid = currentUser?.uid
    if (resourceSeededRef.current || !uid || !userProfile) return undefined
    resourceSeededRef.current = true
    let cancelled = false
    // eslint-disable-next-line promise/catch-or-return -- catch precedes then by design: the default applies even when the profile read fails
    getSchoolProfile(uid)
      .catch(() => null)
      .then((schoolProfile) => {
        if (cancelled) return
        setSavedResourceLevel(lessonStudioSeed(userProfile, schoolProfile).resources || '')
      })
    return () => { cancelled = true }
  }, [currentUser?.uid, userProfile])
  const resourceLevel = form.resourceLevel || savedResourceLevel || DEFAULT_SCHOOL_RESOURCES

  useEffect(() => {
    let cancelled = false
    const uid = currentUser?.uid
    if (!uid) return undefined
    listMyGenerations({ uid, tool: 'class_timetable' })
      .then((rows) => { if (!cancelled) setTimetables(rows || []) })
      .catch(() => { if (!cancelled) setTimetables([]) })
    return () => { cancelled = true }
  }, [currentUser?.uid])

  const timetableOptions = useMemo(() => {
    const opts = [{ value: '', label: 'None — pace by curriculum only' }]
    const sorted = [...timetables].sort((a, b) => {
      const am = a.inputs?.grade === curr.grade ? 0 : 1
      const bm = b.inputs?.grade === curr.grade ? 0 : 1
      return am - bm
    })
    for (const t of sorted) {
      const grade = t.inputs?.grade
      const mismatch = grade && grade !== curr.grade ? ` · ${grade}` : ''
      opts.push({ value: t.id, label: `${titleForGeneration(t)}${mismatch}` })
    }
    return opts
  }, [timetables, curr.grade])

  // ── Curriculum-aware derivation (Syllabus + Framework + Calendar) ──────────
  const curriculum = normalizeCurriculum(curr.curriculum)
  // The look of an OBC scheme: this form's pick, else the teacher's last one.
  const obcLayout = normalizeObcLayout(form.obcLayout || readString(obcLayoutKey(currentUser?.uid)))

  // School Calendar → teaching-week skeleton for the chosen year + term.
  const termPlan = useMemo(
    () => buildTermPlan({ year: form.year, term: form.term }),
    [form.year, form.term],
  )
  const calendarWeeks = termPlan?.weeks.length || 0
  const effectiveWeeks = form.weeksOverride
    ? clampSchemeWeeks(form.weeksOverride)
    : calendarWeeks

  // Teacher-marked exam / revision weeks (calendar reservation). Exam defaults
  // to the last week when nothing is typed (how a term normally closes), and a
  // blank revision field defaults to the standard term shape — 2 revision
  // weeks before the exam, 3 in Term 3 (end-of-year exams revise the whole
  // year). Typing anything (even "none") overrides the default.
  const examWeeksArr = parseWeeks(form.examWeeks, effectiveWeeks)
  const effectiveExamWeeks = examWeeksArr.length
    ? examWeeksArr
    : (effectiveWeeks ? [effectiveWeeks] : [])
  const revisionIsDefault = !String(form.revisionWeeks || '').trim()
  const revisionWeeksArr = revisionIsDefault
    ? defaultRevisionWeeks({ totalWeeks: effectiveWeeks, examWeeks: effectiveExamWeeks, term: form.term })
    : parseWeeks(form.revisionWeeks, effectiveWeeks)
  const reservedPlan = useMemo(() => {
    if (!termPlan) return null
    return reserveWeeks(fitPlanToWeeks(termPlan, effectiveWeeks), { examWeeks: effectiveExamWeeks, revisionWeeks: revisionWeeksArr })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termPlan, form.examWeeks, form.revisionWeeks, form.term, effectiveWeeks])

  // Curriculum Framework 2013/2023 → official periods + time per week. Curriculum
  // aware: a Grade 7 resolves to the OBC Upper-Primary table but stays
  // unallocated under CBC (where Grade 7 has no prescribed allocation).
  const frameworkMatch = useMemo(
    () => (curr.grade && curr.subject ? matchFrameworkSubject(curr.grade, curr.subject, curriculum) : null),
    [curr.grade, curr.subject, curriculum],
  )
  const periodsCount = frameworkMatch?.periodsPerWeek || (Number(form.manualPeriods) || 0)
  const periodsPerWeekStr = frameworkMatch
    ? periodsPerWeekLabel(curr.grade, curr.subject, curriculum)
    : (form.manualPeriods ? `${form.manualPeriods} periods per week` : '')
  const timePerWeekStr = frameworkMatch?.timeAllocation || ''

  const readiness = useMemo(() => evaluateReadiness({
    curriculum: curr.curriculumMode ? curriculum : '',
    grade: curr.grade,
    subject: curr.subject,
    term: form.term,
    teachingWeeks: effectiveWeeks,
    periodsPerWeek: periodsCount,
  }), [curr.curriculumMode, curriculum, curr.grade, curr.subject, form.term, effectiveWeeks, periodsCount])

  // ── Intelligent term division (client preview) ────────────────────────────
  // The full grade+subject syllabus outline, from the SAME data layer the
  // curriculum selector uses. Divided across the three terms so the preview can
  // show this term's slice (and Term 2/3 continue where the prior term ended).
  const { topics: syllabusTopics, loading: topicsLoading } = useSubjectTopics(
    curr.subjectKey, curr.gradeLabel, curr.curriculumMode,
  )
  const hasSyllabusTopics = Array.isArray(syllabusTopics) && syllabusTopics.length > 0

  // Per-term calendar meta (teaching weeks after reserving the exam week) so the
  // division is weighted by each term's real length and the preview can show it.
  const termCalendars = useMemo(() => {
    const out = {}
    for (const t of [1, 2, 3]) {
      const plan = buildTermPlan({ year: form.year, term: t })
      if (!plan) {
        out[t] = { totalWeeks: 0, deliveryWeeks: 0, hasExam: false, hasRevision: false }
        continue
      }
      const total = plan.weeks.length
      const revision = defaultRevisionWeeks({ totalWeeks: total, examWeeks: [total], term: t })
      const reserved = reserveWeeks(plan, { examWeeks: [total], revisionWeeks: revision })
      out[t] = {
        totalWeeks: total,
        deliveryWeeks: deliveryWeekCount(reserved),
        hasExam: true,
        hasRevision: revision.length > 0,
      }
    }
    return out
  }, [form.year])
  const weeksByTerm = useMemo(() => {
    const w = {}
    for (const t of [1, 2, 3]) w[t] = termCalendars[t]?.deliveryWeeks || 0
    return w
  }, [termCalendars])

  function updateField(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function chooseObcLayout(layout) {
    updateField('obcLayout', layout)
    writeString(obcLayoutKey(currentUser?.uid), layout)
  }

  function selectedTimetablePayload() {
    if (!timetableId) return null
    const gen = timetables.find((t) => t.id === timetableId)
    const out = gen?.output
    if (!out || typeof out !== 'object') return null
    return {
      header: out.header || {},
      days: out.days || [],
      subjects: out.subjects || [],
      slots: out.slots || {},
    }
  }

  function buildInputs(overrides = {}) {
    const term = overrides.term || form.term
    // For a term other than the one the form is focused on (all-terms mode),
    // derive that term's own calendar reservation so its weekPlan is correct.
    let weekPlanForTerm = reservedPlan
    let weeksForTerm = effectiveWeeks
    if (term !== form.term) {
      const plan = buildTermPlan({ year: form.year, term })
      if (plan) {
        const total = plan.weeks.length
        weekPlanForTerm = reserveWeeks(plan, {
          examWeeks: [total],
          revisionWeeks: defaultRevisionWeeks({ totalWeeks: total, examWeeks: [total], term }),
        })
        weeksForTerm = total
      }
    }
    return {
      ...form,
      term,
      grade: curr.grade,
      subject: curr.subject,
      curriculum: curr.curriculum,
      framework: curr.framework,
      year: form.year,
      numberOfWeeks: weeksForTerm || 12,
      periodsPerWeek: periodsPerWeekStr,
      timePerWeek: timePerWeekStr,
      weekPlan: weekPlanForTerm ? toWeekPlanPayload(weekPlanForTerm) : [],
      timetable: selectedTimetablePayload(),
      weeksByTerm,
      topicSelection: Array.isArray(overrides.topicSelection) ? overrides.topicSelection : [],
      resourceLevel,
      ...(curriculum === 'obc' ? { obcLayout } : {}),
    }
  }

  async function regenerateSection(sectionId) {
    if (!ensureCanGenerate('scheme_of_work')) return null
    const inputs = buildInputs(genOverrides)
    const lockResult = await runRegenerateLocked({
      // Section-scoped fingerprint so a regenerate mints its own key rather
      // than resuming the full-generate result.
      fingerprint: stableFingerprint({ ...inputs, __regenerateSection: sectionId }),
      action: async (idempotencyKey) => {
        const outcome = await generateSchemeOfWork({ ...inputs, idempotencyKey })
        if (!outcome.ok) {
          const err = new Error(outcome.error || 'Generation failed')
          err.response = outcome
          throw err
        }
        return outcome
      },
    })
    if (lockResult.reason === 'locked') return null
    const res = lockResult.ok ? lockResult.data : (lockResult.error?.response || { ok: false })
    if (res.ok && res.data?.schemeOfWork) {
      const fresh = res.data.schemeOfWork
      setScheme((prev) => (prev ? { ...prev, [sectionId]: fresh[sectionId] } : fresh))
      return fresh
    }
    return null
  }

  function saveToLibrary() {
    if (!generationId) return
    attachLibraryToGeneration(generationId, {
      libraryType: LIBRARY_TYPES.SCHEMES_OF_WORK,
      grade:       curr.grade,
      term:        form.term,
      subject:     curr.subject,
      syllabusHint: curriculum === 'obc' ? 'OBC' : 'CBC',
    }).catch((err) => console.error('[library attach]', err))
  }

  async function onSaveEdits() {
    try {
      await library.save()
      toast.success('Your changes are saved.')
    } catch (err) {
      console.error('[SchemeOfWorkGenerator] save failed', err)
      toast.error(err?.message || 'Could not save your changes. Please try again.')
    }
  }

  // Back to the settings to make another scheme. The one on screen is in My
  // Library; ask first only when its last changes could not be saved.
  function makeAnother({ sure = false } = {}) {
    if (library.state === 'failed' && !sure) { setConfirmLeaveUnsaved(true); return }
    setConfirmLeaveUnsaved(false)
    library.flush()
    setStatus('idle')
  }

  /** Validate the settings, then either open the term preview or generate. */
  function onGenerate(e) {
    e?.preventDefault?.()
    if (!curr.curriculumMode) {
      setErrorMessage('Please choose a curriculum.')
      setStatus('error')
      return
    }
    if (!curr.grade || !curr.subject) {
      setErrorMessage('Please select a class and subject.')
      setStatus('error')
      return
    }
    if (!readiness.ready) {
      setErrorMessage(readiness.messages.find((m) => m.level === 'error')?.text || 'Some details are missing.')
      setStatus('error')
      return
    }
    setErrorMessage('')
    // When we have real syllabus topics, route through the review-and-approve
    // step so the teacher confirms the term's plan. With no syllabus data (the
    // AI-inferred path) there is nothing to preview — generate directly.
    if (hasSyllabusTopics) {
      setStep('preview')
      return
    }
    runGenerate({})
  }

  /** Approve handler from the preview — generate with the edited term plan. */
  function onApproveTermPlan(term, items) {
    runGenerate({ term, topicSelection: toTopicSelectionPayload(items) })
  }

  async function runGenerate(overrides = {}) {
    if (!ensureCanGenerate('scheme_of_work')) return
    const run = ++runRef.current
    setGenOverrides(overrides)
    if (overrides.term) updateField('term', overrides.term)
    setHandedOff(false)
    library.flush()
    setStatus('generating')
    setErrorMessage('')
    setWarning('')
    setAdvisories([])
    setCurriculumSource('')
    setQualityChecks(null)
    setScheme(null)
    forgetGeneration()
    setStep('form')

    const genTerm = overrides.term || form.term
    const inputs = buildInputs(overrides)
    const lockResult = await runGenerateLocked({
      fingerprint: stableFingerprint(inputs),
      action: async (idempotencyKey) => {
        const outcome = await generateSchemeOfWork({ ...inputs, idempotencyKey })
        if (!outcome.ok) {
          // generateSchemeOfWork() resolves rather than throws; a genuine
          // failure must be THROWN so the lock keeps the key reserved for a
          // same-input retry (never re-billed) instead of minting a fresh key.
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
      // A scheme of work the teacher stopped is still being written, so this one was
      // never sent. Say so rather than show "Generating…" with no end.
      setStatus('error')
      setErrorMessage('Your last scheme of work is still being made. It will be in My Library. Wait a minute, then try again.')
      return
    }
    const res = lockResult.ok ? lockResult.data : (lockResult.error?.response || {
      ok: false, error: lockResult.error?.message || 'Generation failed. Please try again.',
    })
    if (res.ok && res.data?.status === 'processing') {
      // The lock hook waits for a request already in flight and normally
      // answers with the finished document; if it hands this back, say so.
      setStatus('error')
      setErrorMessage('This scheme of work is still being made. Please try again in a minute.')
      return
    }
    if (!res.ok) {
      setStatus('error')
      setErrorMessage(res.error)
      return
    }
    setScheme(res.data.schemeOfWork)
    setSchemeFor({ grade: curr.grade, subject: curr.subject, year: form.year })
    setSettingsOpen(false)
    library.adopt()
    noteStudioItemMade('scheme_of_work')
    setGenerationId(res.data.generationId)
    rememberGeneration(res.data.generationId)
    setUsage(res.data.usage)
    // Server-stamped free-preview marker (first N weeks only) — drives the
    // post-generation upgrade prompt in the editor header.
    setPreviewInfo(res.data.preview || null)
    if (res.data.preview) capture('free_preview_generated', { tool: 'scheme_of_work' })
    setWarning(res.data.warning || '')
    setAdvisories(Array.isArray(res.data.advisories) ? res.data.advisories : [])
    setCurriculumSource(res.data.curriculumSource || '')
    setQualityChecks(res.data.qualityChecks || null)
    setStatus('success')
    draft.clear().catch(() => {})

    if (res.data.generationId) {
      attachLibraryToGeneration(res.data.generationId, {
        libraryType: LIBRARY_TYPES.SCHEMES_OF_WORK,
        grade:       curr.grade,
        term:        genTerm,
        subject:     curr.subject,
        syllabusHint: curriculum === 'obc' ? 'OBC' : 'CBC',
      }).catch(() => { /* non-fatal — doc still readable via legacy path */ })
    }
  }

  // The file is named for the scheme on screen, not the form: a scheme brought
  // back by a refresh arrives while the form still shows the teacher's defaults.
  function schemeFileDetails() {
    const header = scheme?.header || {}
    return {
      // "ECE Nursery (3-4)" — the ages would read as "Grade 3" in the name.
      grade: String(header.grade || '').replace(/\s*\([^)]*\)/g, '') || curr.grade,
      subject: header.subject || curr.subjectLabel || curr.subject,
      term: header.term || form.term,
    }
  }

  async function onExportDocx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'scheme_of_work' })) return
    if (!scheme) return
    const name = buildDownloadName({
      docType: 'Scheme of Work',
      ...schemeFileDetails(),
    })
    try {
      // Loaded on the click, not with the page: the Word runtime (docx-vendor,
      // ~240 kB and not in the offline precache) used to be downloaded before
      // the studio could paint at all. The PDF exporter stays a static import
      // on purpose — its print fallback opens a window, which a browser only
      // allows straight from the click, before any await.
      const { downloadSchemeOfWorkDocx } = await import('../../../engines/export-engine/schemeOfWorkToDocx')
      await downloadSchemeOfWorkDocx(scheme, name, { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
    } catch (err) {
      console.error('[SchemeOfWorkGenerator] docx export failed', err)
      toast.error('Could not create the file. Please try again.')
    }
  }

  async function onExportPdf() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'scheme_of_work' })) return
    if (!scheme) return
    const name = buildDownloadName({
      docType: 'Scheme of Work',
      ...schemeFileDetails(),
      ext: 'pdf',
    })
    try {
      await downloadSchemeOfWorkPdf(scheme, name, { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
    } catch (err) {
      console.error('[SchemeOfWorkGenerator] pdf export failed', err)
      toast.error('Could not create the PDF. Please try again.')
    }
  }

  const subjectLabel = curr.subjectLabel || (curr.subject
    ? String(curr.subject).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : '')
  const gradeLabel = curr.grade ? String(curr.grade).replace(/^G/i, 'Grade ') : ''
  const schemeShown = status === 'success' && Boolean(scheme) && step !== 'preview'
  const settingsFolded = schemeShown && !settingsOpen
  const shownDetails = schemeFileDetails()
  const schemeTerm = Number(shownDetails.term) || form.term
  const schemeYear = schemeFor?.year || form.year
  const plainGrade = String(shownDetails.grade || '').replace(/^G(?=\d)/i, 'Grade ')
  const schemeLine = [
    /^\d/.test(plainGrade) ? `Grade ${plainGrade}` : plainGrade,
    shownDetails.subject,
    `Term ${schemeTerm} ${schemeYear || ''}`.trim(),
  ].filter(Boolean).join(', ')

  // The week school is in, when the scheme is for this term; else its first.
  const nowWeek = getCurrentForecastWeek()
  const openWeek = nowWeek && nowWeek.termNumber === schemeTerm && nowWeek.year === Number(schemeYear)
    ? nowWeek.weekNumber
    : 1
  const lessonWeek = scheme?.weeks?.find((w) => Number(w.week) === openWeek && w.topic) ||
    scheme?.weeks?.find((w) => w.topic)
  // The first of the week's sub-topics, which is the first lesson to prepare.
  const [firstLesson] = lessonWeek ? buildForecastDays(lessonWeek, 5) : []

  const holidayWeeks = (reservedPlan?.weeks || []).filter((w) => w.holidays?.length)

  return (
    <div className="studio-page">
      <SeoHelmet title="Scheme of work" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="Scheme of Work"
          title="Plan your whole term"
          subtitle="Plan your term week by week from the syllabus and school calendar."
          icon={CalendarRange}
        />

        <div className="space-y-6">
          {/* On Free only a gift (the whole term) or a bought extra document makes one, and that is short. */}
          {resolveTeacherPlan(userProfile) === 'free' && !giftsLeft(userProfile, 'scheme_of_work') && Number(userProfile?.generationCredits || 0) > 0 && (
            <div className="studio-form rounded-xl border px-4 py-3 text-sm" style={{ background: 'var(--zt-banner-bg)', borderColor: 'var(--zt-banner-border)', color: 'var(--zt-banner-text)', fontWeight: 600 }}>
              Your extra document makes the first {FREE_PREVIEW_LIMITS.schemePreviewWeeks} weeks of a scheme.
              The whole term comes with Pro and Max.
            </div>
          )}
          <StudioAssignmentChangeNotice
            uid={currentUser?.uid}
            currentSeed={{ grade: curr.grade || selectorSeed?.grade || '', subject: curr.subject || selectorSeed?.subject || '', curriculum: curr.curriculum || selectorSeed?.curriculum || '' }}
            onApply={(seed) => { setSelectorSeed(seed); setSelectorKey((k) => k + 1); setCurr({}) }}
          hasUnsavedChanges={draft.status !== 'idle'}
          saveDraft={draft.flush}
          />
          {openFailed && !schemeShown && (
            <div className="studio-form rounded-xl border-2 px-4 py-3 space-y-2" role="alert" style={{ borderColor: 'var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger-fg)' }}>
              <p className="font-bold">We could not open that scheme</p>
              <p className="text-sm">It may have been deleted, or there may be no connection. Look for it in My Library, or make a new one below.</p>
              <Link to="/teacher/library?type=schemes_of_work" className="studio-btn-ghost">Open My Library</Link>
            </div>
          )}
          {!settingsFolded && (
            <div className="studio-form">
              <DraftRecoveryPrompt {...draft} label="scheme of work" />
            </div>
          )}
          {schemeShown && (
            <div className="studio-card px-4 py-3 flex flex-wrap items-center justify-between gap-2 studio-form">
              <p className="text-sm font-bold" style={{ color: 'var(--zt-text)' }}>{schemeLine}</p>
              <button type="button" className="studio-btn-ghost" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
                {settingsOpen ? 'Hide the settings' : 'Change and make a new one'}
              </button>
            </div>
          )}
          <form
            onSubmit={onGenerate}
            hidden={settingsFolded}
            className="studio-card p-5 space-y-4 studio-form"
          >
            <div className="flex justify-end">
              <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />
            </div>
            <StudioCurriculumSelector
              key={selectorKey}
              value={selectorSeed}
              onChange={setCurr}
              showTopicSubtopic={false}
            />
            {curr.curriculumMode && curriculum === 'obc' && (
              <ObcLayoutPicker
                value={obcLayout}
                onChange={chooseObcLayout}
                legend="How should your scheme look?"
                note="We remember your choice for next time. You can change it on the finished scheme too."
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FieldSelect
                label="Term"
                value={String(form.term)}
                options={SCHEME_TERMS.map((t) => ({ value: String(t.value), label: t.label }))}
                onChange={(v) => updateField('term', Number(v))}
              />
              <FieldSelect
                label="Academic year"
                value={String(form.year)}
                options={CALENDAR_YEARS.map((y) => ({ value: String(y), label: String(y) }))}
                onChange={(v) => updateField('year', Number(v))}
              />
            </div>
            {isOffCurrentTerm(calendarTermYear, form) && (
              <div className="text-sm flex flex-wrap items-center gap-2" style={{ color: 'var(--zt-text-muted)' }} role="status">
                <span>📅 The national school calendar shows you're in <b>Term {calendarTermYear.term} {calendarTermYear.year}</b>.</span>
                <button
                  type="button"
                  className="font-bold underline"
                  style={{ color: 'var(--zt-text)' }}
                  title="Switch to the current calendar term, keeping your exam, revision and custom week reservations"
                  onClick={() => setConfirmUseCurrent(true)}
                >
                  Use current term
                </button>
              </div>
            )}

            {/* Calendar-derived teaching weeks + reservation */}
            <div className="rounded-xl border theme-border p-3.5 space-y-3" style={{ background: 'var(--zt-surface)' }}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-sm font-bold" style={{ color: 'var(--zt-text)' }}>
                  📅 Teaching weeks
                </span>
                <span className="text-sm" style={{ color: 'var(--zt-text-muted)' }}>
                  {calendarWeeks
                    ? <>School Calendar: <b>{calendarWeeks} weeks</b> · Term {form.term} {form.year}</>
                    : 'No calendar data for this year/term'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FieldText
                  label={`Weeks (override)`}
                  placeholder={calendarWeeks ? String(calendarWeeks) : '12'}
                  value={form.weeksOverride}
                  onChange={(v) => updateField('weeksOverride', v.replace(/[^0-9]/g, ''))}
                  maxLength={2}
                />
                <FieldText
                  label="Exam week(s)"
                  placeholder={effectiveWeeks ? String(effectiveWeeks) : 'e.g. 13'}
                  value={form.examWeeks}
                  onChange={(v) => updateField('examWeeks', v)}
                  maxLength={20}
                />
                <FieldText
                  label="Revision week(s)"
                  placeholder={revisionIsDefault && revisionWeeksArr.length > 0
                    ? revisionWeeksArr.join(', ')
                    : 'e.g. 11, 12'}
                  value={form.revisionWeeks}
                  onChange={(v) => updateField('revisionWeeks', v)}
                  maxLength={20}
                />
              </div>
              {form.weeksOverride && Number(form.weeksOverride) !== effectiveWeeks && (
                <p className="text-xs" role="status" style={{ color: 'var(--zt-text-muted)' }}>
                  A scheme can have {MIN_SCHEME_WEEKS} to {MAX_SCHEME_WEEKS} weeks, so this one will have {effectiveWeeks}.
                </p>
              )}
              {reservedPlan && (
                <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                  {deliveryWeekCount(reservedPlan)} teaching weeks ·{' '}
                  {reservedWeekCount(reservedPlan)} reserved (exam/revision)
                  {revisionIsDefault && revisionWeeksArr.length > 0 && (
                    <> · revision suggested in week{revisionWeeksArr.length > 1 ? 's' : ''}{' '}
                      {revisionWeeksArr.join(', ')} — type your own weeks (or &ldquo;none&rdquo;) to change</>
                  )}
                  {holidayWeeks.length > 0 && (
                    <> · holidays in week{holidayWeeks.length > 1 ? 's' : ''}{' '}
                      {holidayWeeks.map((w) => w.weekNumber).join(', ')}</>
                  )}
                </p>
              )}
            </div>

            {/* Framework time allocation — auto or manual */}
            <div className="rounded-xl border theme-border p-3.5 space-y-2" style={{ background: 'var(--zt-surface)' }}>
              <span className="text-sm font-bold" style={{ color: 'var(--zt-text)' }}>⏱️ Time allocation</span>
              {frameworkMatch ? (
                <p className="text-sm" style={{ color: 'var(--zt-text-muted)' }}>
                  Curriculum Framework: <b>{frameworkMatch.periodsPerWeek} periods × {frameworkMatch.periodMinutes} min</b>
                  {frameworkMatch.timeAllocation ? <> · {frameworkMatch.timeAllocation}/week</> : null}
                </p>
              ) : (
                <>
                  <p className="text-xs" style={{ color: 'var(--warning-fg)' }}>
                    We do not have the number of periods for this subject. Type how many you teach in a week.
                  </p>
                  <FieldText
                    label="Periods per week"
                    placeholder="e.g. 5"
                    value={form.manualPeriods}
                    onChange={(v) => updateField('manualPeriods', v.replace(/[^0-9]/g, ''))}
                    maxLength={2}
                  />
                </>
              )}
            </div>

            <div>
              <FieldSelect
                label="Class timetable (optional)"
                value={timetableId}
                options={timetableOptions}
                onChange={setTimetableId}
              />
              <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
                {timetables.length
                  ? 'Attach a saved timetable to pace the scheme around your real periods and teaching days.'
                  : 'No saved timetables yet — create one in the Class Timetable Studio to make schemes timetable-aware.'}
              </p>
            </div>
            <div>
              <FieldSelect
                label="What your school has"
                value={resourceLevel}
                options={SCHOOL_RESOURCE_LEVELS.map((l) => ({ value: l.value, label: l.label }))}
                onChange={(v) => updateField('resourceLevel', v)}
              />
              <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
                Activities and T/L aids only use what your school has.
              </p>
            </div>
            <AdvancedOptions label="Document details" hint="Language, school, teacher name">
              <FieldSelect
                label="Language"
                value={form.language}
                options={TEACHER_LANGUAGES}
                onChange={(v) => updateField('language', v)}
              />
              <FieldText
                label="School"
                placeholder="School name"
                value={form.school}
                onChange={(v) => updateField('school', v)}
                maxLength={120}
              />
              <FieldText
                label="Teacher name"
                placeholder="Mr / Mrs ..."
                value={form.teacherName}
                onChange={(v) => updateField('teacherName', v)}
                maxLength={80}
              />
            </AdvancedOptions>
            <FieldTextarea
              label="Extra instructions (optional)"
              placeholder="e.g. Emphasise revision in the last two weeks. Include a mock exam in Week 11."
              value={form.instructions}
              onChange={(v) => updateField('instructions', v)}
              maxLength={500}
            />

            {/* Smart preview card — the studio only lets you generate once valid */}
            {curr.curriculumMode && (
              <SchemePreviewCard
                curriculum={curriculum}
                obcLayout={obcLayout}
                gradeLabel={gradeLabel}
                subjectLabel={subjectLabel}
                term={form.term}
                teachingWeeks={effectiveWeeks}
                weeksSource={calendarWeeks && !form.weeksOverride ? 'from School Calendar' : (form.weeksOverride ? 'manual override' : '')}
                timePerWeek={timePerWeekStr}
                periodsPerWeek={periodsPerWeekStr}
                readiness={readiness}
              />
            )}

            <GenerateButton
              generating={status === 'generating'}
              disabled={!readiness.ready}
            >
              {hasSyllabusTopics ? 'Review term topics' : 'Generate Scheme of Work'}
            </GenerateButton>
            {hasSyllabusTopics && (
              <p className="text-xs text-center" style={{ color: 'var(--zt-text-muted)' }}>
                We'll divide the syllabus across the terms and let you review Term {form.term}'s topics before generating.
              </p>
            )}

            {usage && (
              <div className="text-xs theme-text-secondary text-center">
                {usage.used}/{usage.limit} schemes used{' '}
                {isOnStarter(userProfile)
                  ? <>in your <span className="font-bold">{STARTER_NAME}</span></>
                  : <>on the <span className="font-bold capitalize">{usage.plan}</span> plan this month</>}
              </div>
            )}
          </form>

          {step === 'preview' ? (
            <StudioOutputBoundary onRetry={() => setStep('form')}>
              <SchemeTermPreview
                topics={syllabusTopics}
                focusTerm={form.term}
                scope={planScope}
                onScopeChange={setPlanScope}
                editedPlan={editedPlan}
                onEditedPlanChange={setEditedPlan}
                weeksByTerm={weeksByTerm}
                termMeta={termCalendars}
                gradeLabel={gradeLabel}
                subjectLabel={subjectLabel}
                curriculumLabel={curriculumLabel(curriculum)}
                loading={topicsLoading}
                busy={status === 'generating'}
                onApprove={onApproveTermPlan}
                onBack={() => setStep('form')}
              />
            </StudioOutputBoundary>
          ) : (
          <StudioOutputBoundary onRetry={() => setStatus('idle')}>
          {handedOff && status === 'success' && scheme ? (
          <section className="studio-card p-5 min-h-[400px]">
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="studio-display" style={{ fontSize: 22, margin: '0 0 2px' }}>Edit your Scheme of Work</h2>
                    <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                      {scheme.weeks?.length || 0} weeks. Change anything you like.
                    </p>
                    <LibrarySaveStatus state={library.state} />
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button onClick={onSaveEdits} disabled={!library.dirty || library.state === 'saving' || library.state === 'waiting'} className="studio-btn-primary disabled:opacity-50">
                      {library.state === 'saving' ? 'Saving…' : library.dirty ? '💾 Save changes' : '✓ Saved'}
                    </button>
                    <button onClick={onExportDocx} className="studio-btn-ghost">
                      📄 .docx
                    </button>
                    <button onClick={onExportPdf} className="studio-btn-ghost">
                      📄 .pdf
                    </button>
                    <button onClick={() => makeAnother()} className="studio-btn-ghost">
                      ▶ Make another
                    </button>
                  </div>
                </div>
                {previewInfo && (
                  <FreePreviewUpsell
                    context="scheme-preview"
                    title={`Your first ${previewInfo.weeks} weeks are ready.`}
                    text="Upgrade to generate the complete term, include school holidays and connect your Scheme of Work to Weekly Forecast — this preview stays yours either way."
                  />
                )}
                {/* Connected workflow (§14): the freshly saved scheme flows
                    straight into Weekly Forecast (?schemeId pre-selects it, so
                    grade/subject/term come from the scheme itself). */}
                <StudioNextSteps
                  context="scheme-of-work"
                  actions={[
                    {
                      key: 'weekly-focus',
                      label: 'Create Weekly Forecast from this scheme',
                      to: `/teacher/generate/weekly-forecast${generationId ? `?schemeId=${generationId}` : ''}`,
                    },
                    {
                      key: 'lesson',
                      label: `Prepare Week ${lessonWeek?.week || 1} lessons`,
                      to: lessonPlanLink({
                        grade: schemeFor?.grade || shownDetails.grade,
                        subject: schemeFor?.subject || shownDetails.subject,
                        topic: firstLesson?.topic,
                        subtopic: firstLesson?.subtopic,
                        term: schemeTerm,
                        week: lessonWeek?.week,
                        curriculum: schemeCurriculum(scheme) === 'obc' ? 'previous' : 'cbc',
                      }),
                    },
                    { key: 'later', label: 'Finish for now', to: '/teacher' },
                  ]}
                />
                {warning && (
                  <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 px-4 py-3 text-sm">
                    ⚠️ {warning}
                  </div>
                )}
                <AdvisoryPanel advisories={advisories} curriculumSource={curriculumSource} />
                <QualityChecklist result={qualityChecks} />
                <SchemeEditableTable
                  key={generationId}
                  scheme={scheme}
                  onChange={setScheme}
                  openWeek={openWeek}
                  saveNote="Your changes save by themselves."
                />
                <div className="mt-6">
                  <details open>
                    <summary className="text-xs font-bold cursor-pointer" style={{ color: 'var(--zt-text-muted)' }}>
                      Preview the printed page
                    </summary>
                    <div className="mt-3">
                      <SchemeOfWorkView scheme={scheme} />
                    </div>
                  </details>
                </div>
                {generationId && (
                  <div className="mt-6 text-xs theme-text-secondary">
                    Saved in My Library.{' '}
                    <Link to={`/teacher/library/${encodeURIComponent(generationId)}`} className="font-bold underline">Open it</Link>
                  </div>
                )}
              </>
          </section>
          ) : (
            <LiveGenerationCanvas
              tool="scheme"
              status={status}
              result={scheme}
              docTitle={scheme?.header ? `Scheme of Work — Term ${scheme.header.term || ''}`.trim() : undefined}
              title="Mapping your scheme of work…"
              livePreview={<LiveSchemeReveal scheme={scheme} status={status} />}
              emptyState={<EmptyState />}
              errorMessage={errorMessage}
              choicesSaved
              savedToLibrary={Boolean(generationId)}
              onStop={() => { runRef.current += 1; setStatus('idle') }}
              onRegenerate={() => runGenerate(genOverrides)}
              onRegenerateSection={regenerateSection}
              onSaveToLibrary={saveToLibrary}
              onContinueEditing={() => setHandedOff(true)}
              onRetry={() => setStatus('idle')}
              continueLabel="Continue to editing & export"
            />
          )}
          </StudioOutputBoundary>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmLeaveUnsaved}
        title="Your last changes are not saved"
        message="They could not be sent to My Library. Check your connection and press Save changes, or go on without them."
        confirmLabel="Go on without them"
        cancelLabel="Stay here"
        onConfirm={() => makeAnother({ sure: true })}
        onCancel={() => setConfirmLeaveUnsaved(false)}
      />

      {/* "Use current term" impact confirmation — spells out that reservations
          are kept + recalculated, and never resets the scheme. */}
      <ConfirmDialog
        open={confirmUseCurrent}
        title={`Update to Term ${calendarTermYear.term}, ${calendarTermYear.year}?`}
        message={
          <div className="space-y-2">
            <p>
              This switches the Scheme of Work from <b>Term {form.term} {form.year}</b> to the current calendar term,{' '}
              <b>Term {calendarTermYear.term} {calendarTermYear.year}</b>
              {(() => {
                const w = buildTermPlan({ year: calendarTermYear.year, term: calendarTermYear.term })?.weeks.length || 0
                return w ? <> ({w} teaching weeks)</> : null
              })()}.
            </p>
            <p>Your examination, revision and custom week reservations are kept and recalculated for the new term. Topics and outcomes are not changed.</p>
          </div>
        }
        confirmLabel="Use current term"
        cancelLabel="Cancel"
        variant="primary"
        onConfirm={() => {
          setForm((f) => ({ ...f, term: calendarTermYear.term, year: calendarTermYear.year }))
          setConfirmUseCurrent(false)
        }}
        onCancel={() => setConfirmUseCurrent(false)}
      />
    </div>
  )
}

/* ── Curriculum advisories + provenance ─────────────────────── */

function AdvisoryPanel({ advisories, curriculumSource }) {
  const list = Array.isArray(advisories) ? advisories : []
  const sourceMeta = SOURCE_META[curriculumSource]
  if (list.length === 0 && !sourceMeta) return null

  return (
    <div className="mb-5 space-y-2">
      {sourceMeta && (
        <div
          className="rounded-xl border theme-border studio-tint-panel px-4 py-2.5 text-sm flex items-center gap-2"
          style={{ color: 'var(--zt-text)' }}
        >
          <span>🧭</span>
          <span>
            Curriculum source:{' '}
            <strong style={{ color: sourceMeta.fg }}>{sourceMeta.label}</strong>
            {curriculumSource === 'ai_inferred' &&
              ' — no official outline was found, so general CBC knowledge was used.'}
            {curriculumSource === 'uploaded_module' &&
              ' — grounded on an uploaded module.'}
            {curriculumSource === 'syllabi_studio' &&
              ' — topics pulled from the official Syllabi Studio outline.'}
          </span>
        </div>
      )}
      {list.map((a, i) => {
        const warn = a.level === 'warning'
        return (
          <div
            key={`${a.code || 'adv'}-${i}`}
            className="rounded-xl border px-4 py-2.5 text-sm flex items-start gap-2"
            style={warn
              ? { background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }
              : { background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}
          >
            <span>{warn ? '⚠️' : 'ℹ️'}</span>
            <span>{a.message}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Quality checklist (deterministic, from the server) ─────── */

function QualityChecklist({ result }) {
  const checks = Array.isArray(result?.checks) ? result.checks : []
  if (checks.length === 0) return null
  const failedCount = checks.filter((c) => !c.ok).length
  const allOk = failedCount === 0
  return (
    <details
      className="mb-5 rounded-xl border px-4 py-2.5 text-sm"
      style={allOk
        ? { background: '#f0fdf4', borderColor: '#bbf7d0', color: '#14532d' }
        : { background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}
      open={!allOk}
    >
      <summary className="cursor-pointer font-bold">
        {allOk ? '✅' : '⚠️'} Quality checks — {checks.length - failedCount}/{checks.length} passed
        {!allOk && ' · review the items below (every cell is editable)'}
      </summary>
      <ul className="mt-2 space-y-1">
        {checks.map((c) => (
          <li key={c.code} className="flex items-start gap-2">
            <span aria-hidden="true">{c.ok ? '✓' : '✗'}</span>
            <span>
              {c.label}
              {!c.ok && c.detail ? <span style={{ opacity: 0.85 }}> — {c.detail}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

/* ── States ─────────────────────────────────────────────────── */

function EmptyState() {
  return (
    <StudioEmptyState icon={CalendarRange} tone="#faecb8" title="Plan a whole term at once">
      Pick curriculum, grade, subject and term. You'll get a full week-by-week
      scheme of work, paced to the calendar — ready to edit and print.
    </StudioEmptyState>
  )
}

/* ── Live printed-page preview ──────────────────────────────────────
 * Shows the REAL scheme-of-work document (the exact printed page) inside the
 * generation canvas. While the model is still working it shows a page skeleton;
 * once the scheme lands, the weeks reveal row by row so the teacher watches the
 * document being built — an honest, paced unveiling of the real result (the
 * generator returns the whole scheme at once). Respects reduced-motion. */
function LiveSchemeReveal({ scheme, status }) {
  const total = Array.isArray(scheme?.weeks) ? scheme.weeks.length : 0
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (status !== 'success' || total === 0) {
      setShown(0)
      return undefined
    }
    const reduce = typeof window !== 'undefined' && window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      setShown(total)
      return undefined
    }
    setShown(1)
    let i = 1
    const id = setInterval(() => {
      i += 1
      setShown((s) => Math.min(total, Math.max(s, i)))
      if (i >= total) clearInterval(id)
    }, 180)
    return () => clearInterval(id)
  }, [scheme, status, total])

  if (status === 'generating' || !scheme || total === 0) {
    return <SchemeSkeleton />
  }

  const visible = shown === 0 ? total : shown
  const partial = { ...scheme, weeks: scheme.weeks.slice(0, visible) }
  return (
    <div>
      <SchemeOfWorkView scheme={partial} />
      {/* No pulse on the line below: the week number itself is the progress
          signal, and fading the only line that carries it costs legibility to
          say something the text already says. */}
      {visible < total && (
        <p className="mt-2 text-center text-xs" style={{ color: 'var(--zt-text-muted)' }}>
          Writing week {visible + 1} of {total}…
        </p>
      )}
    </div>
  )
}

function SchemeSkeleton() {
  // The frame is real; only the contents are placeholder. Rows carry `index`
  // so the six weeks read as one wave down the table rather than as eighteen
  // independent flashes.
  return (
    <div className="rounded-xl border theme-border theme-card p-5" aria-hidden="true">
      <Skeleton className="mx-auto" width="66%" height={16} />
      <Skeleton className="mx-auto mt-2" width="50%" height={12} index={1} />
      <div className="mt-5 space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex gap-2">
            <Skeleton width={32} height={12} index={i} />
            <Skeleton className="flex-1" height={12} index={i} />
            <Skeleton width="25%" height={12} index={i} />
          </div>
        ))}
      </div>
    </div>
  )
}
