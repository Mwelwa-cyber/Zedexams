import { noteStudioItemMade } from '../../studioFeedback'
import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import '../../../shared/styles/lessonStudio.css'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  BookOpen,
  ChartNoAxesColumnIncreasing,
  CircleHelp,
  FileCheck,
  FileText,
  House,
  Layers,
  NotebookPen,
} from 'lucide-react'
import app, { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'
import { CurriculumContext } from '../hooks/CurriculumContext'
import { useStudioState } from '../hooks/useStudioState'
import { useLessonSeries } from '../hooks/useLessonSeries'
import { StudioShell } from '../components/StudioShell'
import StudioHeader from '../../../shared/components/StudioHeader.jsx'
import { LessonPlanWizard } from '../components/wizard/LessonPlanWizard.jsx'
import { StudioCanvas } from '../components/StudioCanvas'
import { renderPlanHtml } from '../../../shared/utils/renderPlanHtml'
import { fitStageMinutes, normalizePlanShape, tidyPlanStages } from '../lib/planShape'
import { blankPlan } from '../lib/blankPlan'
import { seriesPartPromptLines } from '../lib/seriesPart'
import { outcomesForRow, planningModeFor, scopeFromForm, scopeFromGeneration } from '../lib/lessonScope'
import { cleanSubjectName } from '../../../shared/utils/subjectName'
import { STUDIO_SYSTEM_PROMPT_CBC, STUDIO_SYSTEM_PROMPT_PREVIOUS } from '../lib/studioSystemPrompt'
import { classExercisePromptLines, resolveClassExercise } from '../lib/classExercise'
import { FOCUS_ACTIVITY_INSTRUCTION, focusActivityPromptLines } from '../lib/activityFocus'
import { ensureRationalePosition, rationalePositionPromptLine } from '../lib/rationale'
import { ensureCompetenceLink } from '../../../utils/lessonPlanCompetences'
import { schoolResourcePromptLines, DEFAULT_SCHOOL_RESOURCES } from '../../../config/schoolResources'
import { lessonStudioSeed, aiPrefsPromptLines } from '../../../utils/teacherDefaults'
import { getSchoolProfile } from '../../../utils/schoolProfileService'
import { useAILessonCount } from '../hooks/useAILessonCount'
import { useTeacherPlanContext } from '../../../shared/hooks/useTeacherPlanContext'
import { useActiveAssignmentContext } from '../hooks/useActiveAssignmentContext'
import { buildPlannedTeachingMeta, filingTermNumber } from '../../../utils/plannedTeachingMeta'
import { isNonTeachingDay, isWeekend, publicHolidayOn, resolveTeachingContext } from '../../../utils/calendarResolver'
import { useCoverageAnalysis } from '../hooks/useCoverageAnalysis'
import { buildAlignmentInstructions } from '../../../shared/utils/teacherPlanContext'
import { buildGeneratorQueryString } from '../../../utils/useFormDefaultsFromUrl'
import {
  WRITING_STYLE_DIRECTIVES,
  layoutForNewPlan,
  resolveLessonFormat,
  toStoredPreferences,
  writingStyleForBudget,
} from '../../../utils/lessonPlanFormat'
import { runLengthGate } from '../lib/lessonPlanCondense'
import { awaitStudioPlan } from '../lib/awaitStudioPlan'
import { blockNotationDirective } from '../../../utils/lessonPlanBlocks'
import { normalizeTeacherPreferences, sharesLessonPlans } from '../../../utils/teacherSettingsCore'
import { downloadLessonPlanDocx } from '../../../engines/export-engine/lessonPlanToDocx'
import { saveLessonPlanGeneration, getGeneration, updateGenerationContent } from '../../../utils/teacherLibraryService'
import { LIBRARY_TYPES } from '../../../config/library'
import { generateDiagram } from '../../../utils/generateDiagram'
import { buildLessonDiagramPrompt } from '../../../utils/lessonDiagramPrompt'
import { useGenerationGate, quotaPaywallFromDetails } from '../../../hooks/useGenerationGate'
import { paywall } from '../../../engines/payment-engine/paywall'
import { beginCriticalWork } from '../../../utils/criticalWork'
import { useLessonMemory } from '../hooks/useLessonMemory'
import {
  saveLessonPlanMemory,
  setLessonTeachingStatus,
  attachGenerationToMemory,
  touchLessonProgress,
} from '../../../utils/lessonMemoryService'
import {
  buildSubtopicKey,
  buildGradeSubjectKey,
  curriculumTypeLabel,
  lessonsForSubtopic,
  resolveExpectedCount,
  generateButtonState,
  findLessonByNumber,
  subtopicProgress,
  lessonPlanDocId,
  extractCode,
  stripCode,
} from '../../../shared/utils/lessonMemory'
import { DuplicateLessonModal } from '../components/modals/DuplicateLessonModal'
import { ChooseLessonModal } from '../components/modals/ChooseLessonModal'
import { WhatNextRow } from '../components/WhatNextRow'
import SharingNotice from '../components/SharingNotice'
import { usePlanLibrarySave } from '../hooks/usePlanLibrarySave'
import { useLessonLink } from '../hooks/useLessonLink'
import { useSchemeOffer } from '../hooks/useSchemeOffer'
import { hasPlanFor, nextSubtopicAfter, seriesTarget, setupCardText, writtenLessonNumbers } from '../lib/nextLesson.js'
import { loadClassCounts } from '../lib/loadClassCounts.js'
import { planFileName } from '../lib/planFileName.js'
import { REVIEW_STEP, TOPIC_STEP } from '../components/wizard/wizardSteps'
import { useAutosavePreference } from '../../../hooks/useAutosavePreference'
import { LESSON_PLAN_STUDIO_PATH } from '../../../shared/utils/lessonPlanLink'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { lessonPlanInputDescriptor } from '../../../hooks/draft/descriptors/index'
import { useAiOperationLock } from '../../../hooks/useAiOperationLock'
import { useActivity } from '../../../services/entitlements/activity'
import { isLostConnection, stableFingerprint } from '../../../hooks/aiOperationLockCore'
import { serverMessage } from '../../../shared/utils/serverMessage'
import useAppReturn from '../../../shared/hooks/useAppReturn'
import { applyLessonPlanRestore } from '../../../hooks/draft/restoreLessonPlan'
import { planWithSavedHeader } from '../../../utils/lessonPlanHeader'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import useStudioAvailability from '../../../hooks/useStudioAvailability'
import DraftRecoveryPrompt from '../../../shared/components/DraftRecoveryPrompt'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import StudioGuide from '../../../shared/components/StudioGuide.jsx'
import { useStudioGuide } from '../../../shared/hooks/useStudioGuide.js'
import {
  getGradesWithSubjects,
  getSubjectsForGrade,
  getTopicsForSubject,
} from '../../../shared/utils/curriculumDataService.js'
import { FormatPreviewModal } from '../components/modals/FormatPreviewModal'
import { resolveLessonExample } from '../lib/lessonExample.js'
import { gradeListFor } from '../lib/studioGrades.js'
import { LESSON_PLAN_GUIDE_ID, LESSON_PLAN_GUIDE_STEPS } from '../lib/studioGuideContent.js'

function todayLocalISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * True while the lesson date may still be replaced by a suggestion: it is
 * blank, or it is still the "today" stand-in the studio filled in itself
 * (`autoDate`) and the teacher has not chosen another.
 */
function isOpenDate(value, autoDate) {
  return !value || (Boolean(autoDate) && value === autoDate)
}

const editPath = (id) => `/teacher/lesson-plans/${id}/edit`

const functions = getFunctions(app, 'us-central1')
const generateCallable = httpsCallable(functions, 'studioGenerateLessonPlan', { timeout: 120_000 })
// Same function, `mode: 'condense'`: a short call, so a short client timeout —
// a slow repair must not hold a finished plan back (runLengthGate keeps the
// plan as generated on any failure).
const condenseCallable = httpsCallable(functions, 'studioGenerateLessonPlan', { timeout: 45_000 })

// Tools offered under a finished plan. `id` drives openKitTool().
// Lucide components, not emoji — the teacher surfaces draw every icon at the
// row's own size and colour rather than the platform's.
// `to` is what the availability filter reads; openKitTool() still resolves
// the real destination (it saves the plan first for some tools), so the two
// must name the same route.
const KIT_TOOLS = [
  { id: 'worksheet',  label: 'Make a worksheet',  Icon: FileText,  to: '/teacher/generate/worksheet' },
  { id: 'homework',   label: 'Make homework',  Icon: House,     to: '/teacher/generate/homework' },
  { id: 'notes',      label: 'Make notes',  Icon: BookOpen,  to: '/teacher/generate/notes' },
  { id: 'flashcards', label: 'Make flashcards', Icon: Layers,    to: '/teacher/generate/flashcards' },
  { id: 'test',       label: 'Make a test on this topic', Icon: FileCheck, to: '/teacher/assessment-papers/new' },
]

// Map a studioGenerateLessonPlan quota rejection to the matching upgrade
// paywall. The server's usage meter (functions/teacherTools/usageMeter.js)
// throws an HttpsError("failed-precondition", …) carrying a structured
// `details.reason` ('monthly-limit' | 'daily-cap' | 'max-only') when a teacher
// is out of lesson-plan quota. Without this, the studio just printed the raw
// error string and offered no way to upgrade — so a capped teacher saw "it
// just brings tables / an error" with no payment path. Returns true when it
// recognised a quota error and opened the paywall (caller then skips the
// generic error panel); false for any non-quota failure.
function showQuotaPaywallForError(err) {
  const code = err && err.code ? String(err.code) : ''
  const details = err && err.details ? err.details : null
  if (code !== 'functions/failed-precondition' && !(details && details.reason)) return false
  const shown = quotaPaywallFromDetails(details, 'lesson plans')
  if (!shown) return false
  paywall.show(shown.reason, { tool: 'lesson_plan', ...shown.ctx })
  return true
}

// Pick the stage an auto/manual illustration should sit under. Prefers the
// lesson-development stage (where worked examples live), falling back to the
// second stage, then the first, then the canonical development-stage label.
// The returned name is matched loosely by renderPlanHtml's stageMatches().
function pickIllustrationStage(planJson, curriculumMode) {
  const stages = Array.isArray(planJson?.stages) ? planJson.stages : []
  const dev = stages.find((s) => /develop/i.test(String(s?.name || '')))
  if (dev?.name) return dev.name
  if (stages.length > 1 && stages[1]?.name) return stages[1].name
  if (stages.length > 0 && stages[0]?.name) return stages[0].name
  return curriculumMode === 'previous' ? 'DEVELOPMENT' : 'LESSON DEVELOPMENT'
}

// Fingerprint of the INPUT slices a generation was started from. Compared
// before the post-save draft.clear(): if the teacher went "Back to form" and
// kept editing while the request was in flight, the current inputs no longer
// match and the newer draft must survive. From lessonSeries only the
// teacher-typed keys are picked — seriesId is minted by the generate handler
// itself mid-run and any future machine-stamped key must not spuriously
// block the clear either.
function draftInputFingerprint(s) {
  const series = s.lessonSeries || {}
  return JSON.stringify({
    curriculumMode: s.curriculumMode,
    lessonDetails: s.lessonDetails,
    topic: s.topicData?.topic ?? '',
    subtopic: s.topicData?.subtopic ?? '',
    competence: s.topicData?.competence ?? '',
    focusActivities: s.topicData?.focusActivities ?? [],
    selectedOutcomes: s.selectedOutcomes,
    learningEnvironments: s.learningEnvironments,
    lessonSeries: {
      planningMode: series.planningMode ?? 'single',
      totalLessons: series.totalLessons ?? 1,
      lessonNumber: series.lessonNumber ?? 1,
      lessonFocus: series.lessonFocus ?? '',
    },
    lessonBreakdown: s.lessonBreakdown,
    formatOptions: s.formatOptions,
  })
}

// ── Validation ────────────────────────────────────────────────────────────────

/**
 * Returns true when all required fields are filled and the Generate button
 * should be enabled.
 *
 * @param {object} studioState - Return value of useStudioState()
 * @returns {boolean}
 */
function computeIsValid(studioState) {
  const {
    curriculumMode,
    lessonDetails,
    topicData,
    selectedOutcomes,
    learningEnvironments,
    lessonBreakdown,
    lessonSeries,
  } = studioState

  if (!curriculumMode) return false

  const { grade, subject } = lessonDetails
  const { topic, subtopic, subtopicRow } = topicData
  if (!grade || !subject || !topic || !subtopic) return false

  if (curriculumMode === 'cbc') {
    if (!subtopicRow?.specificCompetence) return false
    if (!learningEnvironments || learningEnvironments.length === 0) return false
    const planningMode = planningModeFor(curriculumMode, lessonSeries)
    if (planningMode === 'series' && (!lessonBreakdown || lessonBreakdown.length === 0)) return false
  }

  if (curriculumMode === 'previous') {
    if (outcomesForRow(selectedOutcomes, subtopicRow).length === 0) return false
  }

  return true
}

// ── Root component ────────────────────────────────────────────────────────────

/**
 * LessonPlanStudio — root orchestrator for the redesigned studio.
 *
 * Wires together:
 *   - useStudioState() for all form state
 *   - CurriculumContext.Provider
 *   - handleGenerate() — calls studioGenerateLessonPlan Cloud Function
 *   - StudioShell with LessonPlanWizard (three-step flow) + StudioCanvas
 */
/**
 * The generation-prompt lines that carry §3.1's word budgets and §2.2's writing
 * style, plus §4.7's block notation.
 *
 * Kept beside the studio rather than inside the system prompt because the
 * budgets change per plan — the system prompt is prompt-cached and must stay
 * byte-stable across generations for that cache to hit.
 *
 * @param {object} fmt  a resolved lesson format
 * @returns {string[]}
 */
export function lessonFormatPromptLines(fmt) {
  const b = fmt.wordBudgets
  const lines = [
    `- Writing style: ${WRITING_STYLE_DIRECTIVES[fmt.writingStyle]}`,
  ]

  if (fmt.pageTarget != null) {
    lines.push(
      '',
      `- PAGE BUDGET: this plan must print on ${fmt.pageTarget} A4 ${fmt.pageTarget === 1 ? 'side' : 'sides'}. Write in point form as a Zambian teacher writes in a plan book: sentence fragments, imperative voice, no repetition of the stage name or the lesson context, no full sentences. Keep every cell within its word budget.`,
      '',
      '- WORD BUDGETS (hard limits, per cell):',
      `  · Lesson goal: ≤ ${b.lessonGoal} words`,
      `  · Prior knowledge / Pre-requisite: ≤ ${b.priorKnowledge} words`,
      b.rationale > 0 ? `  · Rationale: ≤ ${b.rationale} words` : '  · Rationale: omit it',
      `  · Teacher's Activities per stage: ≤ ${b.teacher} words, at most ${b.maxFragments.teacher} fragments`,
      `  · Learners' Activities per stage: ≤ ${b.pupils} words, at most ${b.maxFragments.pupils} fragments`,
      `  · Assessment / Learning Point per stage: ≤ ${b.assessment} words, at most ${b.maxFragments.assessment} fragment${b.maxFragments.assessment === 1 ? '' : 's'}`,
      b.remedialWork > 0
        ? `  · Remedial work and Extension: ≤ ${b.remedialWork} words each`
        : '  · Remedial work and Extension: omit them',
      b.expectedAnswers
        ? `  · Expected answers in brackets: keep them, ≤ ${b.expectedAnswerWords} words`
        : '  · Expected answers in brackets: omit them',
      '',
      '- Write each cell as separate lines, one action per line. Do not number them and do not add a dash — the template adds the dash.',
    )
  }

  // §2.4 — a section the teacher switched off must not be generated at all.
  // Asking for it and then hiding it spends tokens and, worse, lets the model
  // put content there that then never reaches the teacher.
  const omitted = Object.entries(fmt.sections)
    .filter(([, on]) => !on)
    .map(([key]) => key)
  if (omitted.length) {
    lines.push('', `- OMIT these sections entirely (the teacher switched them off): ${omitted.join(', ')}. Return "" for them.`)
  }

  lines.push('', blockNotationDirective())
  return lines
}

export default function LessonPlanStudio() {
  const studioState = useStudioState()
  const { currentUser, userProfile, updateProfileFields, isAdmin } = useAuth()
  const navigate = useNavigate()
  const { lessonPlanId } = useParams()
  const { search: locationSearch } = useLocation()

  // Keep a ref to the latest studioState so handleGenerate can read current
  // values without studioState appearing in its dependency array (a new
  // object every render would defeat the useCallback memoisation).
  const studioStateRef = useRef(studioState)
  useEffect(() => {
    studioStateRef.current = studioState
  })

  // Same ref pattern for the live profile: handleGenerate is memoised on
  // [uid] only, so reading userProfile from its closure would freeze the
  // teacher's AI preferences at first render.
  const userProfileRef = useRef(userProfile)
  useEffect(() => {
    userProfileRef.current = userProfile
  })

  // Auto-fill Teacher Name + School from the signed-in teacher's profile (the
  // details they gave at signup) the first time the profile loads, so they
  // don't retype them on every plan. Teacher Settings preferences (medium /
  // detail / reflection / school resource level — see utils/teacherDefaults)
  // seed the same way. Only fills fields still at their defaults — never
  // clobbers something the teacher has already set — and every input stays
  // fully editable.
  const prefilledIdentityRef = useRef(false)
  // Unmount-only guard for the async seed below. A `cancelled` flag in the
  // effect closure would also fire when the profile snapshot ticks again
  // (userProfile is a fresh object every onSnapshot), silently dropping the
  // pending seed — the ref only flips on real unmount.
  const unmountedRef = useRef(false)
  useEffect(() => {
    // Reset on setup so React.StrictMode's dev-only mount→cleanup→remount
    // cycle doesn't leave the flag stuck true (which silently discarded the
    // async seed below in `npm run dev`). A real unmount still trips it.
    unmountedRef.current = false
    return () => { unmountedRef.current = true }
  }, [])
  const { setLessonDetails, setFormatOptions } = studioState
  useEffect(() => {
    if (prefilledIdentityRef.current || !userProfile) return
    prefilledIdentityRef.current = true
    // The resource level lives on schoolProfiles/{uid}; the fetch is
    // best-effort (returns null offline) and everything else applies without it.
    // eslint-disable-next-line promise/catch-or-return -- catch precedes then by design: the seed applies even when the profile fetch fails
    getSchoolProfile(currentUser?.uid)
      .catch(() => null)
      .then((schoolProfile) => {
        if (unmountedRef.current) return
        const seed = lessonStudioSeed(userProfile, schoolProfile)
        setLessonDetails((prev) => ({
          ...prev,
          teacherName: prev.teacherName || userProfile.displayName || '',
          school: prev.school || userProfile.school || '',
          medium: prev.medium === 'English' && seed.medium ? seed.medium : prev.medium,
          resources:
            prev.resources === DEFAULT_SCHOOL_RESOURCES && seed.resources
              ? seed.resources
              : prev.resources,
        }))
        // §2.6 — preload the teacher's last-used paper format. A teacher who
        // wants 1-page point-form plans sets it once. Applied as ONE update so
        // the page-budget cascade (which re-applies that budget's margins,
        // density and section defaults) cannot overwrite the rest of it.
        const saved = normalizeTeacherPreferences(userProfile?.teacherPreferences).lessonPlanFormat
        setFormatOptions((prev) => {
          const next = {
            ...prev,
            ...saved,
            sections: { ...prev.sections, ...(saved.sections || {}) },
          }
          // A remembered "Simple" beside a remembered page limit is the pair
          // the form no longer offers: a plan with a page limit is point form.
          return { ...next, writingStyle: writingStyleForBudget(next.pageBudget, next.writingStyle) }
        })
        if (seed.includeLessonEvaluation === false) {
          setFormatOptions((prev) => ({
            ...prev,
            sections: { ...prev.sections, lessonEvaluation: false },
          }))
        }
      })
  }, [userProfile, currentUser, setLessonDetails, setFormatOptions])

  /**
   * §2.6 — remember the teacher's paper format for the next plan.
   *
   * Stores the RAW choices under `teacherPreferences.lessonPlanFormat`, never a
   * resolved format: a stored resolved format would pin this month's typography
   * table into the profile and never pick up a preset change. The write merges
   * into the whole preferences map because `updateProfileFields` replaces a map
   * wholesale — writing a partial one would erase the teacher's AI and
   * curriculum preferences.
   *
   * Fire-and-forget. A failed preference write must never cost a teacher the
   * plan they just generated.
   */
  const persistFormatPreference = useCallback((format) => {
    if (typeof updateProfileFields !== 'function') return
    try {
      const latest = normalizeTeacherPreferences(userProfileRef.current?.teacherPreferences)
      const next = { ...latest, lessonPlanFormat: toStoredPreferences(format) }
      if (JSON.stringify(next.lessonPlanFormat) === JSON.stringify(latest.lessonPlanFormat)) return
      Promise.resolve(updateProfileFields({ teacherPreferences: next })).catch(() => {})
    } catch {
      // Preferences are a convenience; never let one break a generation.
    }
  }, [updateProfileFields])

  // Same ref pattern as userProfileRef: handleGenerate is memoised on [uid], so
  // reading this from its closure would freeze it at first render.
  const persistFormatPreferenceRef = useRef(persistFormatPreference)
  useEffect(() => {
    persistFormatPreferenceRef.current = persistFormatPreference
  })

  // Learning Environment is a CBC-only concept. When the teacher switches to
  // the Previous (Outcomes-Based) curriculum, clear any environments selected
  // while in CBC mode so they are never folded into the generation prompt or a
  // stale value blocks validation. The section is also hidden in that mode.
  const { setLearningEnvironments } = studioState
  const previousLearningEnvironments = studioState.learningEnvironments
  useEffect(() => {
    if (studioState.curriculumMode === 'previous' && previousLearningEnvironments.length > 0) {
      setLearningEnvironments([])
    }
  }, [studioState.curriculumMode, previousLearningEnvironments, setLearningEnvironments])

  // Ephemeral generation state — not persisted to Firestore, lives only
  // for the current session. generationStatus / generatedPlan already live
  // in useStudioState so they can gate the Generate button; generationError
  // is purely UI state for the error panel.
  const [generationError, setGenerationError] = useState(null)
  const [failedRun, setFailedRun] = useState(null) // { args, lost } of the run that failed
  const [lastPlanJson, setLastPlanJson] = useState(null)
  const [lastMeta, setLastMeta] = useState(null)
  // The class, subject, topic and curriculum of the plan ON SCREEN. The form may
  // hold another lesson by now (a reopened plan never touches it), so filing,
  // drawing and exporting the plan read these.
  const [planScope, setPlanScope] = useState(null)
  // Set when Fit to page exhausted every layout lever and the plan still
  // spills. Surfaced to the teacher rather than acted on: the only remaining
  // lever changes the words, and a plan silently rewritten to fit is not the
  // plan the teacher reviewed.
  const [fitNotice, setFitNotice] = useState(null)
  // Render meta built from the form the instant Generate is clicked — passed to
  // the canvas so the live "writing itself" preview can type the document header
  // (school, teacher, class, subject, topic, date, duration) in from the very
  // first frame, before the model has replied.
  const [liveMeta, setLiveMeta] = useState(null)

  // Canvas view mode: 'preview' (formatted document) | 'edit' (manual + AI
  // section editor). Session-only, resets to preview on each new generation.
  const [viewMode, setViewMode] = useState('preview')

  // Which surface fills the page: the five-step creation wizard ('form') or
  // the document canvas ('canvas'). The canvas is never rendered while the
  // teacher is entering information — it takes over when a generation starts
  // and hands back via the shell's "Back to form" control (the generated plan
  // is kept, so the teacher can hop between the two freely).
  const [studioView, setStudioView] = useState('form')
  const studioViewRef = useRef(studioView)
  studioViewRef.current = studioView
  // True for a plan opened from the library: there is no form behind it.
  const [reopened, setReopened] = useState(false)
  // A line about a plan the teacher is no longer watching being written.
  // { text, planId?, show? }
  const [runNotice, setRunNotice] = useState(null)

  // "My lessons" (the saved-lessons + coverage overlay) is opened from the
  // header's utility row and rendered by the wizard, which owns the coverage
  // and lesson-memory props it needs. The state lives here so the page has ONE
  // navigation cluster — the trigger used to float beside the step heading and
  // compete with the stepper.
  const [progressOpen, setProgressOpen] = useState(false)

  // Set while Notes waits for the plan to be saved first.
  const [kitBusy, setKitBusy] = useState(false)
  // "This week's lesson" auto-fill banner dismissal (session-only).
  const [planContextDismissed, setPlanContextDismissed] = useState(false)
  // True once a Teaching-Profile assignment or weekly-forecast suggestion has
  // ACTUALLY written values into the form. The wizard's "Set up for you" card
  // renders only then — and its chips are derived from the LIVE studioState,
  // never from the raw suggestion, so the card can never describe a different
  // lesson than the form holds.
  const [appliedContext, setAppliedContext] = useState(false)

  // Duplicate-lesson guard (requirement #6). Holds { lessonNumber,
  // nextLessonNumber } when the teacher is about to (re)create a lesson that
  // already exists in memory; null when the dialog is closed.
  const [dupModal, setDupModal] = useState(null)
  // Series planning: the lesson the teacher picked to make (null = the first
  // with no plan), and the dialog that asks when every lesson has one.
  const [pickedLesson, setPickedLesson] = useState(null)
  const [chooseLessonOpen, setChooseLessonOpen] = useState(false)

  // Illustration (AI diagram) state. `diagrams` accumulates the generated
  // figures attached to the current plan; illustrationStatus drives the
  // canvas indicator ('idle' | 'generating' | 'error').
  const [diagrams, setDiagrams] = useState([])
  const [illustrationStatus, setIllustrationStatus] = useState('idle')
  const [illustrationError, setIllustrationError] = useState(null)

  // AI lesson-count recommendation (used by LessonProgressionForm). Calls the
  // aiLessonCount Cloud Function (Claude Haiku); grade/subject sharpen the
  // pacing and `enabled` defers the call until the teacher is actually in
  // Lesson Series mode — the only surface that renders the suggestion.
  const subtopicRow = studioState.topicData.subtopicRow
  const aiState = useAILessonCount(
    studioState.topicData.topic,
    studioState.topicData.subtopic,
    subtopicRow?.learningActivities ?? [],
    subtopicRow?.expectedStandard ?? '',
    studioState.curriculumMode,
    {
      grade: studioState.lessonDetails.grade,
      subject: studioState.lessonDetails.subject,
      enabled: planningModeFor(studioState.curriculumMode, studioState.lessonSeries) === 'series',
    },
  )

  // Series progress — live Firestore subscription via useLessonSeries.
  const uid = currentUser?.uid ?? null
  const uidRef = useRef(uid)
  uidRef.current = uid
  // The run whose plan goes on the canvas. A run that is no longer this one
  // ("Stop waiting", or another plan was opened) still finishes and is still
  // saved — its lesson plan was already counted — but takes nothing over.
  const runRef = useRef(0)
  const runCountRef = useRef(0)
  // The plan being written, watched or not: { run, key }. `key` is the lesson
  // it is for, so pressing the button again goes back to watching it instead of
  // asking for a second one.
  const inFlightRef = useRef(null)
  // Counts the plans put on screen. A picture that arrives late compares it and
  // is dropped when its plan has been replaced.
  const planEpochRef = useRef(0)
  // The plan on screen as it is NOW, for work that finishes after an edit.
  const shownPlanRef = useRef(null)
  useEffect(() => {
    shownPlanRef.current = {
      planJson: lastPlanJson,
      meta: lastMeta ?? {},
      diagrams,
      mode: planScope?.curriculumMode ?? studioState.curriculumMode,
    }
  })

  // Idempotency lock: one intentional Generate → one provider call + one saved
  // plan + one usage charge, even across a double-click / rapid tap / refresh /
  // a second tab. studioLessonPlan.js's server-side reservation enforces this
  // (and now REFUSES a keyless call), so the primary generate AND the
  // length-gate repair both carry a key. This is the free tier's entry point,
  // where a double-charge hurts most.
  const { run: runGenerateLocked } = useAiOperationLock('lesson-plan-studio:generate')

  // ── Today's date, filled in ─────────────────────────────────────────────────
  // A new plan opens with today's date instead of an empty required field.
  // `autoDateRef` remembers the value written here, so the two suggestions
  // below (the Teaching Profile seed and "This week's lesson") still win over
  // it: they fill "open" dates, and a date is open while it is blank OR still
  // the untouched stand-in. A restored draft replaces lessonDetails whole, so
  // it wins too.
  const autoDateRef = useRef('')
  useEffect(() => {
    const s = studioStateRef.current
    if (s.lessonDetails.date) return
    const today = todayLocalISO()
    autoDateRef.current = today
    s.setLessonDetail('date', today)
  }, [])

  // ── Active Teaching Profile assignment auto-fill ────────────────────────────
  // Prefill a NEW plan from the teacher's ACTIVE assignment (grade / subject /
  // curriculum / a valid planned teaching date). Runs before the weekly-forecast
  // fill so the profile is the primary source; both are fill-blanks-only, so
  // neither clobbers a typed value or a restored draft. `assignmentContext`
  // (assignment + calendar context) is also read at save time to stamp the
  // planned-teaching metadata.
  const assignmentContext = useActiveAssignmentContext()

  // ── The lesson named in the address ─────────────────────────────────────────
  // "Plan this lesson" on a scheme, a forecast or a note opens the studio with
  // the lesson in the address. It goes in before the two suggestions below,
  // which wait for it, and never over a restored draft or a typed value.
  const link = useLessonLink(lessonPlanId ? '' : locationSearch, {
    todayISO: todayLocalISO(),
    getCurriculumMode: () => studioStateRef.current.curriculumMode,
  })
  const appliedLinkRef = useRef(null)
  // Turns true in the same update that puts the lesson on the form, so the
  // suggestions below read a form that already holds it.
  const [linkDone, setLinkDone] = useState(false)
  useEffect(() => {
    if (link.pending) return
    setLinkDone(true)
    const found = link.found
    if (!found || appliedLinkRef.current === found || restoredDraftRef.current) return
    appliedLinkRef.current = found
    const s = studioStateRef.current
    const d = s.lessonDetails
    if ((d.grade && d.grade !== found.grade) || (d.subject && found.subject && d.subject !== found.subject)) return
    if (s.topicData.topic) return
    if (s.curriculumMode !== found.curriculumMode) s.setCurriculumMode(found.curriculumMode)
    s.setLessonDetails((prev) => ({
      ...prev,
      grade: found.grade,
      subject: found.subject || prev.subject,
      date: found.date || prev.date,
    }))
    if (found.date) autoDateRef.current = ''
    if (found.topic) {
      // The raw setter, as the draft restore uses: the curriculum row loads
      // when the Topic step mounts.
      s.setTopicData({ topic: found.topic, subtopic: found.subtopic, subtopicRow: null })
      s.setWizardStep(TOPIC_STEP)
    }
    setAppliedContext(true)
  }, [link.pending, link.found])
  // Mirror the studioStateRef pattern so handleGenerate (deps: [uid]) reads the
  // freshest assignment/calendar context at save time without a stale closure.
  const assignmentContextRef = useRef(assignmentContext)
  assignmentContextRef.current = assignmentContext
  const appliedAssignmentRef = useRef(false)
  useEffect(() => {
    const s = studioStateRef.current
    const seed = assignmentContext.seed
    if (!seed || appliedAssignmentRef.current || !linkDone) return
    if (restoredDraftRef.current) return // a restored draft always wins
    appliedAssignmentRef.current = true
    // Did this seed ACTUALLY write anything? The "Set up for you" card only
    // renders when a suggestion really filled fields in.
    const d = s.lessonDetails
    // Captured now: the updater below runs later, after the ref is cleared.
    const autoDate = autoDateRef.current
    // The profile's subject belongs to the profile's class.
    const sameClass = !d.grade || d.grade === seed.grade
    const wrote = Boolean(
      (!s.curriculumMode && seed.curriculumMode) ||
      (!d.grade && seed.grade) ||
      (!d.subject && sameClass && seed.subject) ||
      (isOpenDate(d.date, autoDate) && seed.date),
    )
    if (!s.curriculumMode) s.setCurriculumMode(seed.curriculumMode)
    s.setLessonDetails((prev) => {
      const next = { ...prev }
      if (!next.grade && seed.grade) next.grade = seed.grade
      if (!next.subject && seed.subject && next.grade === seed.grade) next.subject = seed.subject
      if (isOpenDate(next.date, autoDate) && seed.date) next.date = seed.date
      return next
    })
    // The profile's teaching date is now the date on the form: it is no
    // longer the "today" stand-in a later suggestion may replace.
    if (seed.date) autoDateRef.current = ''
    if (wrote) setAppliedContext(true)
  }, [assignmentContext.seed, linkDone])

  // ── "This week's lesson" auto-fill ──────────────────────────────────────────
  // Read the teacher's own plan for this week (the Weekly Forecast, else that
  // week's row of the Scheme of Work) and, once, prefill the studio's EMPTY
  // fields with it. Fills only blanks, never clobbers anything the teacher has
  // typed, and only for the class and subject the plan is about: a Grade 5
  // topic must not land beside Grade 7.
  const { suggestion: planContext, schemes = [], week: planWeek = null } = useTeacherPlanContext(uid)
  const appliedPlanContextRef = useRef(false)
  // Mirrored into a ref so restoreDraft (stable identity, no deps) can compare
  // the restored fields against the suggestion without a stale closure.
  const planContextRef = useRef(null)
  planContextRef.current = planContext
  // One update later than it arrives: the Teaching Profile may be filling the
  // form in the same moment, and this has to see what that wrote.
  const [planToFill, setPlanToFill] = useState(null)
  useEffect(() => {
    if (planContext && linkDone) setPlanToFill((first) => first || planContext)
  }, [planContext, linkDone])
  // Its topic, waiting for the form to show the class and subject it is for.
  const [topicToFill, setTopicToFill] = useState(null)
  useEffect(() => {
    if (!planToFill || appliedPlanContextRef.current) return
    const s = studioStateRef.current
    // Evaluated exactly once — the ref is set BEFORE any early return, so a
    // later state change can never re-run the fill against a form the teacher
    // has since edited (the old 'previous' early return left the ref unset).
    appliedPlanContextRef.current = true
    const mode = planToFill.curriculumMode || 'cbc'
    if (s.curriculumMode && s.curriculumMode !== mode) return
    if (s.lessonDetails.grade && s.lessonDetails.grade !== planToFill.grade) return
    if (s.lessonDetails.subject && planToFill.subject && s.lessonDetails.subject !== planToFill.subject) return
    // Blanks-only merge: record whether the suggestion ACTUALLY writes
    // anything, so the "Set up for you" card only appears when it did (the
    // Teaching-Profile seed may have won every field already).
    const d = s.lessonDetails
    // Captured now: the updater below runs later, after the ref is cleared.
    const autoDate = autoDateRef.current
    const wrote = Boolean(
      !s.curriculumMode ||
      (!d.grade && planToFill.grade) ||
      (!d.subject && planToFill.subject) ||
      (isOpenDate(d.date, autoDate) && planToFill.date),
    )
    if (!s.curriculumMode) s.setCurriculumMode(mode)
    s.setLessonDetails((prev) => ({
      ...prev,
      grade: prev.grade || planToFill.grade || prev.grade,
      subject: prev.subject || planToFill.subject || prev.subject,
      date: isOpenDate(prev.date, autoDate) ? (planToFill.date || prev.date) : prev.date,
    }))
    if (planToFill.date) autoDateRef.current = ''
    if (planToFill.topic) setTopicToFill(planToFill)
    if (wrote) setAppliedContext(true)
  }, [planToFill])
  const { grade: formGrade, subject: formSubject } = studioState.lessonDetails
  const formTopic = studioState.topicData.topic
  useEffect(() => {
    if (!topicToFill || !formGrade || !formSubject) return
    setTopicToFill(null) // once: a topic the teacher clears later stays cleared
    if (restoredDraftRef.current || formTopic) return
    if (formGrade !== topicToFill.grade || formSubject !== topicToFill.subject) return
    const s = studioStateRef.current
    // setTopicField('topic') resets subtopic; set topic first, then subtopic.
    s.setTopicField('topic', topicToFill.topic)
    if (topicToFill.subtopic) s.setTopicField('subtopic', topicToFill.subtopic)
    setAppliedContext(true)
  }, [topicToFill, formGrade, formSubject, formTopic])

  // ── Universal Draft Manager restore ─────────────────────────────────────────
  // Runs when the teacher clicks "Continue editing" in <DraftRecoveryPrompt>.
  // The setter ORDER defeats the cascade-reset effects that would otherwise wipe
  // a naive restore (see the reset effects in LessonDetailsForm/useStudioState):
  //   1. curriculumMode first, so a restored grade is valid for the mode's list.
  //   2. lessonDetails whole (raw key preserved so subjects-resolve doesn't clear
  //      it).
  //   3. topicData whole via the raw setter — bypasses setTopicField's cascade so
  //      topic + subtopic + subtopicRow land atomically and outcomes aren't wiped.
  //   4. selectedOutcomes after topicData.
  //   5. learningEnvironments only for CBC (Previous force-clears them).
  //   6/7. lessonSeries / lessonBreakdown / formatOptions whole.
  // A one-shot ref prevents a re-fire from clobbering post-restore edits, and we
  // mark the plan-context auto-fill applied so it can't overwrite the recovery.
  const restoredDraftRef = useRef(false)
  const restoreDraft = useCallback((payload) => {
    if (restoredDraftRef.current || !payload) return
    restoredDraftRef.current = true
    applyLessonPlanRestore(studioStateRef.current, payload)
    // The recovered draft wins over "This week's lesson" auto-fill.
    appliedPlanContextRef.current = true
    // The "Set up for you" card only survives a restore when the restored
    // fields still MATCH the suggestion it advertises — otherwise it would
    // describe a different lesson than the form now holds.
    const pc = planContextRef.current
    const restored = payload?.lessonDetails ?? {}
    const matches = Boolean(
      pc && restored.grade && restored.grade === pc.grade &&
      restored.subject && restored.subject === pc.subject,
    )
    setAppliedContext(matches)
  }, [])

  // ── Persistent lesson memory ────────────────────────────────────────────────
  // Live subscription to every lesson plan the teacher has saved. This is the
  // single source of truth for BOTH the per-subtopic Saved Lessons panel and
  // the Curriculum Coverage panel below — reselecting a subtopic instantly
  // reflects what already exists, surviving reloads and sign-outs.
  const memory = useLessonMemory(uid)

  // ── Curriculum coverage / pacing ────────────────────────────────────────────
  // For the selected grade+subject, how much of the syllabus has the teacher
  // already planned, and what's left? Computed from the SAME lesson memory the
  // Saved Lessons panel uses (matched by subtopic key), so the two never
  // disagree — a freshly generated lesson bumps coverage immediately.
  const coverageState = useCoverageAnalysis(
    uid,
    studioState.lessonDetails.grade,
    studioState.lessonDetails.subject,
    studioState.curriculumMode,
    memory.plans,
    studioState.topicData.topic,
  )

  const seriesId = studioState.lessonSeries?.seriesId ?? null
  const { completedLessons } = useLessonSeries(uid, seriesId)

  // Per-subtopic derived memory (used by the Saved Lessons panel + adaptive
  // Generate button). All the maths lives in pure helpers (utils/lessonMemory).
  const curriculumType = curriculumTypeLabel(studioState.curriculumMode)
  const memGrade = studioState.lessonDetails.grade
  const memSubject = studioState.lessonDetails.subject
  const memTopic = studioState.topicData.topic
  const memSubtopic = studioState.topicData.subtopic
  const subtopicKey = memGrade && memSubject && memTopic && memSubtopic
    ? buildSubtopicKey({ curriculumType, grade: memGrade, subject: memSubject, topic: memTopic, subtopic: memSubtopic })
    : null
  const subtopicLessons = useMemo(
    () => (subtopicKey ? lessonsForSubtopic(memory.plans, subtopicKey) : []),
    [memory.plans, subtopicKey],
  )
  const expectedCount = resolveExpectedCount({
    breakdownLength: planningModeFor(studioState.curriculumMode, studioState.lessonSeries) === 'series'
      ? (studioState.lessonBreakdown?.length || 0)
      : 0,
    aiRecommended: aiState?.recommendation?.count,
    created: subtopicLessons.length,
  })
  const genButton = generateButtonState({ lessons: subtopicLessons, expected: expectedCount })

  // Series planning makes the first lesson with no plan, or the one picked.
  const isSeries = planningModeFor(studioState.curriculumMode, studioState.lessonSeries) === 'series'
  const seriesLessons = isSeries ? (studioState.lessonBreakdown || []) : []
  const seriesWritten = writtenLessonNumbers(seriesLessons, subtopicLessons, completedLessons)
  const target = seriesTarget(seriesLessons, seriesWritten, pickedLesson)
  // A pick is for the sub-topic it was made on.
  useEffect(() => { setPickedLesson(null) }, [subtopicKey])

  // The next lesson of the teacher's own scheme for the class on the form.
  const nextFromScheme = useSchemeOffer({
    schemes,
    week: planWeek,
    plans: memory.plans,
    loading: memory.loading,
    grade: memGrade,
    subject: memSubject,
    curriculumMode: studioState.curriculumMode,
  })
  const handleUseSchemeOffer = useCallback((offer) => {
    const s = studioStateRef.current
    s.setTopicField('topic', offer.topic)
    s.setTopicField('subtopic', offer.subtopic || '')
  }, [])
  const nextRecommendedSubtopic = coverageState?.coverage?.nextSuggestion?.subtopic || null

  // Persist a grade+subject progress rollup (lessonProgress/{id}) whenever the
  // teacher opens a subtopic, so "continue where you left off" survives a
  // reload. Fail-soft inside the service. Throttled by the dependency list.
  useEffect(() => {
    if (!uid || !memGrade || !memSubject) return
    const gsKey = buildGradeSubjectKey({ curriculumType, grade: memGrade, subject: memSubject })
    const completedLessonsCount = memory.plans.filter(
      (p) => p.gradeSubjectKey === gsKey && (p.teachingStatus === 'taught' || p.status === 'taught'),
    ).length
    touchLessonProgress({
      uid,
      schoolId: studioState.lessonDetails.school || '',
      curriculumType,
      grade: memGrade,
      subject: memSubject,
      totals: coverageState?.coverage
        ? {
            totalSubtopics: coverageState.coverage.totalSubtopics,
            plannedSubtopics: coverageState.coverage.coveredCount,
            completedLessons: completedLessonsCount,
          }
        : { completedLessons: completedLessonsCount },
      lastOpenedTopic: memTopic || null,
      lastOpenedSubtopic: memSubtopic || null,
      nextRecommendedSubtopic,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, curriculumType, memGrade, memSubject, memTopic, memSubtopic, coverageState?.coverage?.coveredCount, nextRecommendedSubtopic])

  // Quota pre-flight (payment gate). Every other studio routes through this so a
  // capped teacher sees the upgrade paywall instead of watching a generation
  // start and fail on the server limit. Kept in a ref so handleGenerate can read
  // the latest gate without `ensureCanGenerate` (whose identity changes as the
  // usage meter loads) entering its dependency array.
  const { ensureCanGenerate } = useGenerationGate(uid)
  const gateRef = useRef(ensureCanGenerate)
  useEffect(() => {
    gateRef.current = ensureCanGenerate
  })

  const isValid = computeIsValid(studioState)

  // ── Universal Draft Manager: auto-save the lesson-plan INPUTS ───────────────
  // Only the input slices (never generatedPlan/generationStatus) so a refresh /
  // crash / offline drop never loses a half-built plan.
  const draftState = useMemo(() => ({
    curriculumMode:       studioState.curriculumMode,
    lessonDetails:        studioState.lessonDetails,
    topicData:            studioState.topicData,
    selectedOutcomes:     studioState.selectedOutcomes,
    learningEnvironments: studioState.learningEnvironments,
    lessonSeries:         studioState.lessonSeries,
    lessonBreakdown:      studioState.lessonBreakdown,
    formatOptions:        studioState.formatOptions,
    wizardStep:           studioState.wizardStep,
  }), [
    studioState.curriculumMode,
    studioState.lessonDetails,
    studioState.topicData,
    studioState.selectedOutcomes,
    studioState.learningEnvironments,
    studioState.lessonSeries,
    studioState.lessonBreakdown,
    studioState.formatOptions,
    studioState.wizardStep,
  ])
  const { featureFlags } = usePlatformSettings().settings
  // Teaching Kit hands off into other studios; a withdrawn one must not be
  // offered a doorway from here either.
  const { filterEntries } = useStudioAvailability()
  const draft = useDraftManager({
    studioId: 'lesson_plan',
    uid,
    draftId: 'lesson_plan-current',
    descriptor: lessonPlanInputDescriptor,
    state: draftState,
    enabled: Boolean(uid && featureFlags?.universalDrafts !== false),
    onRestore: restoreDraft,
    // Wizard autosave: settle writes 0.9s after the teacher stops typing so a
    // mid-step exit loses at most a moment of input (was the 2.5s default).
    debounceMs: 900,
  })
  // Ref-mirror so handleGenerate can clear the draft without `draft` (a new
  // object each render) entering its dependency array — same pattern as
  // studioStateRef / gateRef above.
  const draftRef = useRef(draft)
  draftRef.current = draft

  // ── The library copy of the plan on screen ──────────────────────────────────
  // One document per plan: made when the plan is written, and updated in place
  // by every later change (see usePlanLibrarySave).
  const autosave = useAutosavePreference()
  const planOnScreen = useMemo(
    () => (lastPlanJson ? { planJson: lastPlanJson, meta: lastMeta ?? {}, diagrams, scope: planScope } : null),
    [lastPlanJson, lastMeta, diagrams, planScope],
  )
  /** The plan as it is stored, with its pictures, and the page drawn from it. */
  const storedForm = (plan) => {
    const tidyPlan = tidyPlanStages(plan.planJson)
    const planJson = plan.diagrams?.length ? { ...tidyPlan, diagrams: plan.diagrams } : tidyPlan
    const mode = plan.scope?.curriculumMode ?? studioStateRef.current.curriculumMode
    return { planJson, html: renderPlanHtml(planJson, plan.meta, mode) }
  }
  const createPlanDoc = async (plan, { copy = false } = {}) => {
    if (!uid) throw new Error('Not signed in.')
    // The plan's own class and subject, never the form's.
    const scope = plan.scope ?? scopeFromForm(studioStateRef.current, plan.meta?.planned?.termNumber)
    const mode = scope.curriculumMode
    const { planJson, html } = storedForm(plan)
    const id = await saveLessonPlanGeneration({
      uid,
      planJson,
      html,
      meta: plan.meta,
      studioFormat: plan.meta?.format || 'modern',
      inputs: {
        grade: scope.grade || null,
        subject: scope.subject || null,
        topic: scope.topic || null,
        subtopic: scope.subtopic || null,
        // Preserve the term stamped when the plan was written.
        ...(plan.meta?.planned?.termNumber != null ? { term: String(plan.meta.planned.termNumber) } : {}),
      },
      classification: {
        libraryType: LIBRARY_TYPES.LESSON_PLANS,
        // Persist the curriculum so the library files this under CBC vs OBC
        // correctly (see the first save in handleGenerate).
        syllabusHint: mode === 'previous' ? 'OBC' : 'CBC',
        grade: scope.grade,
        subject: scope.subject,
        // This has to carry the same term `inputs` does, or the plan files
        // under Unsorted at the term level — and the same calendar fallback
        // when no term was planned. A reopened plan keeps the term it was
        // filed under.
        term: scope.term ?? filingTermNumber(plan.meta?.planned, assignmentContextRef.current?.context),
      },
    })
    // Point the lesson's record in My lessons at this plan. A copy is a second
    // plan, so the lesson keeps opening the first. Fail-soft.
    if (!copy) {
      try {
        const stKey = buildSubtopicKey({
          curriculumType: curriculumTypeLabel(mode),
          grade: scope.grade,
          subject: scope.subject,
          topic: scope.topic,
          subtopic: scope.subtopic,
        })
        const ln = Number(plan.meta?.lessonNumber) || 1
        attachGenerationToMemory(lessonPlanDocId({ uid, subtopicKey: stKey, lessonNumber: ln }), id)
      } catch {
        /* the library save already succeeded */
      }
    }
    return id
  }
  const updatePlanDoc = async (id, plan) => {
    const { planJson, html } = storedForm(plan)
    await updateGenerationContent(id, { data: planJson, html, meta: plan.meta })
    return id
  }
  const library = usePlanLibrarySave({
    plan: planOnScreen,
    autosave,
    createDoc: createPlanDoc,
    updateDoc: updatePlanDoc,
  })
  const { adoptCreated, adoptSaved, saveNow, saveCopy } = library

  // ── Edit mode: /teacher/lesson-plans/:lessonPlanId/edit ────────────────────
  // Reopens a SAVED plan in the full studio: the aiGenerations doc's plan JSON,
  // meta and pre-rendered HTML hydrate the canvas exactly as they were saved,
  // the Save state starts at "saved", later changes update that same document,
  // and the editor tab is preselected. The form inputs are untouched — the draft manager and
  // auto-fill effects own those — so editing a plan never clobbers a half-built
  // new one. One-shot per id; fail-soft to an error panel line via
  // generationError so a deleted/foreign id never blanks the studio.
  //
  // A plan written here takes this address too, once it is saved, so a refresh
  // opens it again instead of an empty form (showPlanAddress). The two routes
  // draw the same component, so nothing on screen is lost by that.
  const editLoadedRef = useRef(null)
  const keepScrollRef = useRef(null)
  const showPlanAddress = useCallback((id) => {
    if (!id || unmountedRef.current) return
    editLoadedRef.current = id // already on screen: nothing to load
    keepScrollRef.current = { id, y: window.scrollY }
    navigate(editPath(id), { replace: true })
  }, [navigate])
  // A new address opens at the top of the page (ScrollToTop). This one is the
  // same page, so the teacher stays where she was reading.
  useEffect(() => {
    const keep = keepScrollRef.current
    if (!keep || keep.id !== lessonPlanId) return undefined
    keepScrollRef.current = null
    if (!keep.y) return undefined
    const timer = setTimeout(() => window.scrollTo({ top: keep.y, behavior: 'instant' }), 0)
    return () => clearTimeout(timer)
  }, [lessonPlanId])
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    if (!lessonPlanId) {
      // From a saved plan to "new lesson plan": the form, not the old plan.
      if (editLoadedRef.current) {
        editLoadedRef.current = null
        setReopened(false)
        setStudioView('form')
      }
      return undefined
    }
    if (editLoadedRef.current === lessonPlanId) return undefined
    editLoadedRef.current = lessonPlanId
    // A plan still being written is saved when it is ready, but must not take
    // the canvas from the plan being opened.
    runRef.current = 0
    let cancelled = false
    setOpening(true)
    setReopened(true)
    setStudioView('canvas')
    getGeneration(lessonPlanId).then((gen) => {
      if (cancelled) return
      setOpening(false)
      const planData = gen && (gen.data || gen.output)
      if (!gen || gen.tool !== 'lesson_plan' || !planData || typeof planData !== 'object') {
        setGenerationError('We could not open that saved lesson plan. It may have been deleted — pick it from your library instead.')
        studioStateRef.current.setGenerationStatus('error')
        return
      }
      const planJson = normalizePlanShape(planData)
      const meta = gen.meta || {}
      const genDiagrams = Array.isArray(planJson?.diagrams) ? planJson.diagrams : []
      // The library classification remembers which syllabus family the plan
      // was authored against (OBC ↔ the Previous curriculum).
      const scope = scopeFromGeneration(gen)
      const mode = scope.curriculumMode
      const s = studioStateRef.current
      if (!s.curriculumMode) s.setCurriculumMode(mode)
      planEpochRef.current += 1
      // Only the owner can change a saved plan. Anyone else saves their own.
      adoptSaved(
        gen.ownerUid && gen.ownerUid !== uidRef.current ? null : gen.id,
        { planJson, meta, diagrams: genDiagrams },
      )
      setLastPlanJson(planJson)
      setLastMeta(meta)
      setLiveMeta(meta)
      setPlanScope(scope)
      setDiagrams(genDiagrams)
      setIllustrationStatus('idle')
      s.setGeneratedPlan(gen.html || renderPlanHtml(planJson, meta, mode))
      s.setGenerationStatus('done')
      setViewMode('edit')
    }).catch(() => {
      if (cancelled) return
      setOpening(false)
      setGenerationError('We could not open that saved lesson plan. Check your connection and try again from your library.')
      studioStateRef.current.setGenerationStatus('error')
    })
    return () => { cancelled = true }
  }, [lessonPlanId, adoptSaved])

  // ── "How this works" guide ──────────────────────────────────────────────────
  // Opens by itself once per device, on a blank new plan only: a teacher who
  // came to edit a saved plan, or through a link that carries its own context
  // (the Teaching Kit, the weekly forecast), is not looking at an empty form.
  const guide = useStudioGuide(LESSON_PLAN_GUIDE_ID, {
    blocked: Boolean(lessonPlanId) || Boolean(locationSearch),
  })
  const [exampleBusy, setExampleBusy] = useState(false)
  const [exampleError, setExampleError] = useState('')
  // The form as it stood before "Try an example" filled it — what "Clear
  // example" puts back. Null when no example is on screen.
  const [exampleUndo, setExampleUndo] = useState(null)
  const [sampleOpen, setSampleOpen] = useState(false)

  const handleTryExample = useCallback(async () => {
    const s = studioStateRef.current
    setExampleBusy(true)
    setExampleError('')
    let example = null
    try {
      example = await resolveLessonExample(
        {
          curriculumMode: s.curriculumMode,
          grade: s.lessonDetails.grade,
          subject: s.lessonDetails.subject,
          date: s.lessonDetails.date,
          topic: s.topicData.topic,
          subtopic: s.topicData.subtopic,
          learningEnvironments: s.learningEnvironments,
        },
        {
          candidateGrades: (mode) => gradeListFor(mode).map((g) => g.value),
          getGradesWithSubjects,
          getSubjectsForGrade,
          getTopicsForSubject,
          isNonTeachingDay,
          todayISO: todayLocalISO(),
          labelOf: cleanSubjectName,
        },
      )
    } catch {
      example = null
    }
    if (unmountedRef.current) return
    setExampleBusy(false)
    if (!example) {
      setExampleError(
        s.lessonDetails.subject
          ? 'We could not find a topic for your class and subject. Pick another subject, or fill in the form yourself.'
          : 'We could not load an example just now. Check your connection and try again, or fill in the form yourself.',
      )
      return
    }
    // Read the form again: the lookup above was async and the teacher may have
    // typed meanwhile. The snapshot is what "Clear example" restores.
    const now = studioStateRef.current
    setExampleUndo({
      curriculumMode: now.curriculumMode,
      lessonDetails: now.lessonDetails,
      topicData: now.topicData,
      selectedOutcomes: now.selectedOutcomes,
      learningEnvironments: now.learningEnvironments,
      lessonSeries: now.lessonSeries,
      lessonBreakdown: now.lessonBreakdown,
    })
    const topicChanged =
      example.topic !== now.topicData.topic || example.subtopic !== now.topicData.subtopic
    now.setCurriculumMode(example.curriculumMode)
    now.setLessonDetails((prev) => ({
      ...prev,
      grade: example.grade,
      subject: example.subject,
      date: example.date || prev.date,
    }))
    if (topicChanged) {
      // The raw setter, as the draft restore uses: the cascade helpers would
      // clear the subtopic this is setting. The curriculum row loads when the
      // Topic step mounts.
      now.setTopicData({ topic: example.topic, subtopic: example.subtopic, subtopicRow: null })
      now.setSelectedOutcomes([])
      now.resetLessonSeries()
    }
    now.setLearningEnvironments(example.learningEnvironments)
    now.setWizardStep(0)
    setStudioView('form')
    guide.closeGuide()
  }, [guide])

  const handleClearExample = useCallback(() => {
    if (!exampleUndo) return
    const now = studioStateRef.current
    now.setCurriculumMode(exampleUndo.curriculumMode)
    now.setLessonDetails(exampleUndo.lessonDetails)
    now.setTopicData(exampleUndo.topicData)
    now.setSelectedOutcomes(exampleUndo.selectedOutcomes)
    now.setLearningEnvironments(exampleUndo.learningEnvironments)
    now.setLessonSeries(exampleUndo.lessonSeries)
    now.setLessonBreakdown(exampleUndo.lessonBreakdown)
    now.setWizardStep(0)
    setExampleUndo(null)
  }, [exampleUndo])

  /**
   * Put a finished picture on the plan it was drawn for, using that plan as it
   * is NOW: the teacher may have edited it, or replaced it, while the picture
   * was being made.
   */
  const attachIllustration = useCallback(({ planEpoch, url, caption }) => {
    if (planEpoch !== planEpochRef.current) return
    const shown = shownPlanRef.current
    if (!shown?.planJson) return
    const next = [
      ...shown.diagrams,
      { stage: pickIllustrationStage(shown.planJson, shown.mode), url, caption },
    ]
    shownPlanRef.current = { ...shown, diagrams: next }
    setDiagrams(next)
    studioStateRef.current.setGeneratedPlan(
      renderPlanHtml({ ...shown.planJson, diagrams: next }, shown.meta, shown.mode),
    )
    setIllustrationStatus('idle')
  }, [])

  // ── Generate handler ──────────────────────────────────────────────────────

  const handleGenerate = useCallback(async (lessonIndex = 0, opts = {}) => {
    const current = studioStateRef.current
    // The sticky Generate button wires onClick directly, so the first arg can
    // arrive as a DOM event rather than a numeric index — coerce defensively.
    const idx = typeof lessonIndex === 'number' ? lessonIndex : 0
    // Explicit lesson-number override (from the memory panel's "Create Lesson N"
    // / adaptive Generate button / duplicate dialog). Takes precedence over the
    // series-breakdown / single-lesson number below.
    const lessonNumberOverride = Number(opts.lessonNumber) || null

    // Pre-flight quota gate: if the teacher is already out of lesson-plan quota
    // (monthly or daily, with no purchased top-up credit), open the matching
    // upgrade paywall immediately and do NOT flip into the "Generating…" state.
    // The server meter enforces the same cap as a backstop. Admins / an
    // unloaded meter fall through (ensureCanGenerate returns true).
    // Not when asking for a plan the internet lost: that one is already counted,
    // and it may have been the last of the month.
    // Nor for a plan the teacher writes: that uses no AI.
    if (!opts.recheck && !opts.byHand && !gateRef.current('lesson_plan')) return

    // What the teacher's inputs looked like when THIS run started — guards the
    // post-save draft.clear() against wiping edits made during the run.
    const inputsAtStart = draftInputFingerprint(current)
    const runKey = `${lessonNumberOverride ?? idx}|${inputsAtStart}`
    const inFlight = inFlightRef.current
    if (inFlight) {
      if (inFlight.run === runRef.current) {
        // Already being written and watched: show it.
        setStudioView('canvas')
      } else if (inFlight.key === runKey) {
        // The same lesson after "Stop waiting": go back to watching it.
        runRef.current = inFlight.run
        setRunNotice(null)
        setLiveMeta(inFlight.meta)
        current.setGenerationStatus('loading')
        setStudioView('canvas')
      } else {
        setRunNotice({ text: 'Your last lesson plan is still being written. Try this one again in a minute.' })
      }
      return
    }

    const run = ++runCountRef.current
    runRef.current = run
    inFlightRef.current = { run, key: runKey, meta: null }
    const onScreen = () => run === runRef.current
    setRunNotice(null)
    setFailedRun(null)
    // Hand the page over to the canvas so the teacher watches the plan being
    // written; "Back to form" returns to the wizard at any time.
    setStudioView('canvas')
    // By hand there is nothing to watch: the page changes once it is ready.
    if (!opts.byHand) {
      current.setGenerationStatus('loading')
      setGenerationError(null)
      setViewMode('preview')
    }

    const {
      lessonDetails,
      topicData,
      learningEnvironments,
      formatOptions,
      lessonSeries,
      lessonBreakdown,
      curriculumMode,
    } = current
    const selectedOutcomes = outcomesForRow(current.selectedOutcomes, topicData.subtopicRow)

    const planningMode = planningModeFor(curriculumMode, lessonSeries)

    // Assign a seriesId on the first generation in series mode.
    // We capture the effective ID in a local variable so Firestore writes
    // in this same call use the new ID even before the state update settles.
    let effectiveSeriesId = lessonSeries?.seriesId ?? null
    if (planningMode === 'series' && !effectiveSeriesId) {
      effectiveSeriesId = `series-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      current.setLessonSeriesField('seriesId', effectiveSeriesId)
    }
    // By number when one is named, so Lesson 3 gets Lesson 3's focus.
    const seriesItems = planningMode === 'series' && Array.isArray(lessonBreakdown) ? lessonBreakdown : []
    const lessonItem = (lessonNumberOverride
      ? seriesItems.find((item) => Number(item?.lessonNumber) === lessonNumberOverride)
      : seriesItems[idx]) ?? null

    const lessonNumber = lessonNumberOverride ?? lessonItem?.lessonNumber ?? lessonDetails.lessonNumber ?? 1
    const totalLessons = planningMode === 'series' ? (lessonBreakdown?.length ?? 1) : 1

    // Build the user prompt from React state.
    const openingLine = curriculumMode === 'previous'
      ? 'Generate a Zambian lesson plan (Previous Curriculum / Outcomes-Based) for the following lesson:'
      : 'Generate a Zambian CBC lesson plan for the following lesson:'

    // The clean subject name for everything the teacher reads (plan, prompt,
    // header, filename); lessonDetails.subject keeps the raw syllabi key used
    // for the data lookups already resolved into topicData/subtopicRow.
    const subjectName = cleanSubjectName(lessonDetails.subject)

    const userPromptLines = [
      openingLine,
      '',
      `- Grade / Class: ${lessonDetails.grade}`,
      `- Subject: ${subjectName}`,
      `- Topic: ${topicData.topic}`,
      topicData.subtopic ? `- Sub-topic: ${topicData.subtopic}` : '',
      totalLessons > 1
        ? `- This is Lesson ${lessonNumber} of ${totalLessons} for this sub-topic.`
        : '',
      learningEnvironments?.length
        ? `- Learning environment: ${learningEnvironments.join(', ')}`
        : '',
      // What the school actually has — constrains every activity/material so a
      // rural teacher never gets a plan needing equipment they don't have.
      ...schoolResourcePromptLines(lessonDetails.resources || DEFAULT_SCHOOL_RESOURCES),
      `- Lesson duration: ${lessonDetails.duration || 40} minutes`,
      `- Medium of instruction: ${lessonDetails.medium || 'English'}`,
    ]

    if (curriculumMode === 'cbc' && topicData.subtopicRow) {
      const row = topicData.subtopicRow
      userPromptLines.push('')
      userPromptLines.push('<cbc_context>')
      if (row.specificCompetence)
        userPromptLines.push(`Specific Competence: ${row.specificCompetence}`)
      if (row.learningActivities?.length)
        userPromptLines.push(`Learning Activities (from syllabus): ${row.learningActivities.join(' | ')}`)
      const focusLines = focusActivityPromptLines(row, topicData.focusActivities)
      userPromptLines.push(...focusLines)
      if (row.expectedStandard)
        userPromptLines.push(`Expected Standard: ${row.expectedStandard}`)
      userPromptLines.push('</cbc_context>')
      userPromptLines.push('')
      userPromptLines.push('Ground the entire plan in this context. The specificCompetence drives every stage.')
      if (focusLines.length) userPromptLines.push(FOCUS_ACTIVITY_INSTRUCTION)
    }

    const classExercise = resolveClassExercise(formatOptions)

    if (curriculumMode === 'previous' && selectedOutcomes?.length) {
      userPromptLines.push('')
      userPromptLines.push('<previous_context>')
      userPromptLines.push('Specific Outcome(s) for this lesson:')
      selectedOutcomes.forEach((o, i) => userPromptLines.push(`${i + 1}. ${o}`))
      userPromptLines.push('</previous_context>')
      userPromptLines.push('')
      userPromptLines.push(
        classExercise.include
          ? 'Ground the lesson in achieving these specific outcomes. The lesson structure follows: Introduction → Development → Class Exercise → Conclusion → Homework.'
          : 'Ground the lesson in achieving these specific outcomes. The lesson structure follows: Introduction → Development → Conclusion → Homework.',
      )
    }

    if (planningMode === 'series' && lessonItem?.coveredContent?.length) {
      userPromptLines.push(`Previously covered in this series (DO NOT repeat): ${lessonItem.coveredContent.join(' | ')}`)
    }
    // Lesson focus: the series breakdown item's focus, OR the single-lesson
    // "Lesson Focus" input. The latter was previously never read — typing a
    // focus in single mode did nothing.
    // Both belong to the CBC-only controls, which Previous never shows.
    const lessonFocus = curriculumMode === 'previous'
      ? ''
      : lessonItem?.focus || (lessonSeries?.lessonFocus || '').trim()
    if (lessonFocus) {
      userPromptLines.push(`Focus for THIS lesson: ${lessonFocus}`)
    }
    userPromptLines.push(...seriesPartPromptLines({
      lessonNumber,
      totalLessons,
      activities: curriculumMode === 'cbc' && !topicData.focusActivities?.length ? topicData.subtopicRow?.learningActivities : [],
      focus: lessonFocus,
    }))
    userPromptLines.push(...classExercisePromptLines(curriculumMode, classExercise))

    // Format preferences (§3.1). The word budgets are the whole point: the old
    // Detail Level knob changed TONE, so "Simplified" produced the same 80-120
    // word cells as "Detailed" and the plan still ran to four pages. Explicit
    // per-cell limits are what makes the page budget a request the model can
    // actually satisfy — and §3.2's length gate is what makes it a promise.
    const lessonFormat = resolveLessonFormat({
      ...formatOptions,
      // A page-limited plan is point form whatever an older draft carries, so
      // the style line and the page-budget line never contradict each other.
      writingStyle: writingStyleForBudget(formatOptions?.pageBudget, formatOptions?.writingStyle),
    })
    userPromptLines.push('', ...lessonFormatPromptLines(lessonFormat))
    // The rationale's fourth part is the lesson's position, which the studio
    // knows; say it outright rather than leaving the model to infer it.
    if (lessonFormat.sections?.rationale !== false) {
      userPromptLines.push(rationalePositionPromptLine(lessonNumber, totalLessons))
    }

    // Teacher Settings → My AI: English variant + include/exclude switches
    // (pure derivation, order-stable — see utils/teacherDefaults).
    userPromptLines.push(...aiPrefsPromptLines(userProfileRef.current))

    // "Write in Local Language" toggle — only meaningful when the medium of
    // instruction is a Zambian local language (the form disables it otherwise).
    // Previously this toggle was never read, so it did nothing.
    if (formatOptions.advanced?.localLanguage && lessonDetails.medium && lessonDetails.medium !== 'English') {
      userPromptLines.push(
        '',
        `- IMPORTANT: Write the lesson plan content (rationale, activities, explanations, examples and questions) in ${lessonDetails.medium}, the local language of instruction — NOT in English. Keep the structural field labels and stage names in English so the document structure stays standard.`,
      )
    }

    userPromptLines.push('', 'Return ONLY the JSON object. No markdown fences. No commentary.')

    const userPrompt = userPromptLines.filter(Boolean).join('\n')

    const systemPrompt = curriculumMode === 'previous'
      ? STUDIO_SYSTEM_PROMPT_PREVIOUS
      : STUDIO_SYSTEM_PROMPT_CBC

    // Build the render meta from the form NOW (every field is already known) so
    // the live canvas can start typing the document header the instant we flip
    // into the loading state — before the model replies. The same object is
    // reused to render the finished plan, so the header the teacher watches fill
    // in is byte-for-byte the header of the final document.
    // Planned-teaching metadata from the active assignment + School Calendar,
    // stamped onto NEW plans. Nested under `meta` (an allowlisted map in the
    // aiGenerations rules), so it needs no rules change. Reused by
    // persistPlanToLibrary via lastMeta, so a manual re-save keeps it.
    const ac = assignmentContextRef.current
    // Resolve the calendar for the LESSON'S date, not for today.
    //
    // `tp.context` is derived at read time for today (see useTeachingProfile),
    // and the date field lets a teacher plan any teaching day — so a Term 2
    // lesson written during Term 1 used to be stamped Term 1, week-of-Term-1.
    // Everything downstream inherits that: the library folder, the Record of
    // Work's week join (whose own contract is that meta.planned.schoolWeek
    // attributes a plan to a week, never createdAt), plan inheritance, and the
    // dashboard's term filter. resolveTeachingContext takes `referenceDate` for
    // exactly this case — its doc names a Lesson Plan's planned date as the
    // example — and every field of plannedMeta then describes one date instead
    // of two.
    //
    // Only re-resolved when the profile's own context is 'ok': a blank
    // calendarId falls back to the NATIONAL calendar, so re-resolving an
    // unavailable/invalid context would convert an honest "we don't know" into
    // a confident answer from a calendar the teacher never chose.
    const plannedDate = lessonDetails.date
    const plannedContext = plannedDate && ac.context?.status === 'ok'
      ? resolveTeachingContext({ calendarId: ac.context.calendarId, referenceDate: plannedDate })
      : ac.context
    const plannedMeta = buildPlannedTeachingMeta({
      assignment: ac.assignment,
      context: plannedContext,
      plannedDate,
      plan: { grade: lessonDetails.grade, subject: subjectName, curriculum: curriculumMode },
    })
    const formMeta = {
      // New plans only draw a layout the picker still offers (see
      // layoutForNewPlan) — an older draft may carry a hidden one.
      format: layoutForNewPlan(formatOptions.format),
      // The resolved paper format travels WITH the plan, so the preview, the
      // print window, the PDF and the Word export all draw the document the
      // teacher chose — and reopening a saved plan reproduces it rather than
      // re-deriving it from whatever the defaults happen to be that month.
      lessonFormat,
      // §2.3 — which environment categories actually print. Without this the
      // renderer can only guess from which descriptions are non-empty, and a
      // generator that wrote "Not applicable" for all three looks like a
      // teacher who selected all three.
      learningEnvironments: [...(learningEnvironments || [])],
      showEnrolment: formatOptions.advanced?.includeEnrolment ?? false,
      showAttendance: formatOptions.advanced?.includeAttendance ?? false,
      compactMeta: formatOptions.advanced?.compactMetadata ?? false,
      teacherName: lessonDetails.teacherName || '',
      school: lessonDetails.school || '',
      date: lessonDetails.date || '',
      time: lessonDetails.time || '',
      grade: lessonDetails.grade || '',
      subject: subjectName || '',
      topic: topicData.topic || '',
      subtopic: topicData.subtopic || '',
      duration: lessonDetails.duration || 40,
      medium: lessonDetails.medium || 'English',
      lessonNumber,
      totalLessons,
      ...(plannedMeta ? { planned: plannedMeta } : {}),
    }
    setLiveMeta(formMeta)
    inFlightRef.current = { run, key: runKey, meta: formMeta }
    // Boys and girls for the header, looked up while the plan is written.
    const countsLookup = uid ? loadClassCounts({ uid, grade: lessonDetails.grade }) : Promise.resolve(null)

    // Mark the generation as critical work so a service-worker update that
    // lands mid-stream (registerType 'autoUpdate') defers its reload instead of
    // wiping the in-progress plan, and a stray unload is guarded. Released in
    // the finally below — exactly once — whichever way the handler exits.
    const releaseCriticalWork = beginCriticalWork()
    try {
      // Lesson coordinates so the server can ground the plan on the CBC
      // knowledge base (resolveCbcContext: stored curriculum modules, topic
      // KB, prior-coverage dedup) AND on the teacher's OWN saved Scheme of
      // Work / Weekly Forecast (resolveTeacherPlanContext). framework tells
      // the KB which syllabus family the studio is planning against.
      const genContext = {
        grade: lessonDetails.grade || '',
        subject: subjectName || '',
        // From the lesson's own date. The server needs both: week 3 alone
        // would match week 3 of another term's scheme.
        term: lessonDetails.term || (plannedContext?.status === 'ok' && plannedContext.termNumber) || '',
        week: lessonDetails.week || (plannedContext?.status === 'ok' && plannedContext.weekNumber) || '',
        topic: topicData.topic || '',
        subtopic: topicData.subtopic || '',
        lessonNumber,
        totalLessons,
        framework: curriculumMode === 'previous' ? '2013' : '2023',
      }
      let planJson
      if (opts.byHand) {
        planJson = blankPlan({
          curriculumMode,
          subtopicRow: topicData.subtopicRow,
          outcomes: selectedOutcomes,
          classExercise: classExercise.include,
          duration: lessonDetails.duration || 40,
        })
      } else {
        // The primary generate goes through the idempotency lock. A concurrent
        // duplicate is refused here (reason 'locked'); a genuine failure is
        // re-thrown so the existing catch below keeps mapping quota rejections.
        const lockResult = await runGenerateLocked({
          fingerprint: stableFingerprint({ systemPrompt, userPrompt, context: genContext }),
          action: (idempotencyKey) => generateCallable({
            systemPrompt, userPrompt, context: genContext, idempotencyKey,
          }),
        })
        if (lockResult.reason === 'locked') {
          // Another plan is still being written, so this one was never sent. Say
          // so; the canvas is already on "loading".
          if (onScreen()) {
            setGenerationError('Your last lesson plan is still being written. Wait a minute, then try again.')
            current.setGenerationStatus('error')
          }
          return
        }
        if (!lockResult.ok) throw (lockResult.error || new Error('The lesson plan could not be written.'))
        const planKey = lockResult.idempotencyKey

        // The server already has this exact request in flight (a retried call
        // after Safari dropped the first, or another tab). Ask again with the
        // same key until the plan is ready — see awaitStudioPlan.
        const followed = await awaitStudioPlan({
          first: lockResult.data,
          ask: () => generateCallable({
            systemPrompt, userPrompt, context: genContext, idempotencyKey: planKey,
          }),
          // "Stop waiting" stops the watching, not the plan.
          isCancelled: () => false,
        })
        const result = followed.result

        const raw = String(result.data?.text || '')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/, '')
          .replace(/\s*```$/, '')
          .trim()

        // Normalise the stage field-name families up front (teacher/pupils ↔
        // teacherActivities/learnerActivities) so the preview, the Word export and
        // the editor all read consistent data — see utils/planShape.js.
        const rawPlanJson = normalizePlanShape(JSON.parse(raw))

        // §3.2 — the post-generation length gate. Word budgets in a prompt are a
        // request; measuring the result and repairing the cells that overshot is
        // what turns the page budget into a promise. It is ONE targeted call on
        // the offending cells, not a regeneration — the parts that came back
        // right are not re-rolled. Any failure leaves the plan exactly as
        // generated (see runLengthGate), so this can cost a page but never a plan.
        // The condense call names the plan it shortens (`parentIdempotencyKey`):
        // the server allows one per plan, charges no second lesson plan and skips
        // the curriculum lookups, so it is a short call rather than a second plan.
        const gate = await runLengthGate(rawPlanJson, lessonFormat, async (condensePrompt) => {
          if (!planKey) throw new Error('no plan key to condense against')
          const repair = await condenseCallable({
            mode: 'condense',
            parentIdempotencyKey: planKey,
            userPrompt: condensePrompt,
          })
          return String(repair.data?.text || '')
        })
        if (gate.error) console.warn('[zedexams] lesson-plan length gate failed', gate.error)
        // A rationale that came back (or was condensed) without its position
        // sentence gets it appended, so the fourth part is never missing. Before
        // that, any listed general competence the goal and rationale never show
        // is named in the rationale (CBC; a Previous-Curriculum plan lists none),
        // so the competences always correspond to the rest of the plan.
        const localLanguage = Boolean(formatOptions.advanced?.localLanguage && lessonDetails.medium && lessonDetails.medium !== 'English')
        planJson = ensureRationalePosition(
          ensureCompetenceLink(
            fitStageMinutes(gate.repaired ? normalizePlanShape(gate.plan) : rawPlanJson, lessonDetails.duration || 40),
            { localLanguage },
          ),
          { lessonNumber, totalLessons, localLanguage },
        )
      }

      const counts = await countsLookup
      // `formMeta` was built from the form before the call (and already drove
      // the live header animation); the finished document adds the class numbers.
      const meta = counts ? { ...formMeta, boys: counts.boys, girls: counts.girls } : formMeta
      const html = renderPlanHtml(planJson, meta, curriculumMode)
      const scope = scopeFromForm(current, plannedMeta?.termNumber)
      const newPlan = { planJson, meta, diagrams: [], scope }
      noteStudioItemMade('lesson_plan')

      /** Put the plan on the canvas. Returns its epoch. */
      const putOnScreen = () => {
        planEpochRef.current += 1
        shownPlanRef.current = { planJson, meta, diagrams: [], mode: scope.curriculumMode }
        current.setGeneratedPlan(html)
        current.setGenerationStatus('done')
        setGenerationError(null)
        if (opts.byHand) setViewMode('edit')
        setReopened(false)
        setLastPlanJson(planJson)
        setLastMeta(meta)
        setPlanScope(scope)
        setDiagrams([])
        setIllustrationError(null)
        setIllustrationStatus('idle')
        return planEpochRef.current
      }
      // From here `watched` decides: what happens to a watched plan happens on
      // the canvas, and to any other quietly, with a line saying where it is.
      const watched = onScreen() && !unmountedRef.current
      if (inFlightRef.current?.run === run) inFlightRef.current = null

      // Auto-save the freshly generated plan straight to the teacher's library
      // so it appears under Library → Lesson Plans without a manual click (and
      // so the Template Bank trigger, which only fires on saved `lesson_plan`
      // docs, can pick it up). Fail-soft: a save miss offers the Save button for
      // another try but never hides the plan that's already on screen. Edits and
      // a picture that lands later update this same document.
      // §2.6 — remember the paper format for next time. Fire-and-forget: a
      // teacher whose preference write fails still has their plan, and the
      // next generation simply starts from the defaults again.
      persistFormatPreferenceRef.current(lessonFormat)

      const firstSave = uid ? saveLessonPlanGeneration({
          uid,
          planJson,
          html,
          meta,
          studioFormat: meta.format || 'modern',
          inputs: {
            grade: lessonDetails.grade || null,
            subject: lessonDetails.subject || null,
            topic: topicData.topic || null,
            subtopic: topicData.subtopic || null,
            // Stamp the term so the dashboard attributes the plan to the right
            // term (genTerm reads inputs.term); read back via meta.planned too.
            ...(plannedMeta?.termNumber != null ? { term: String(plannedMeta.termNumber) } : {}),
          },
          classification: {
            libraryType: LIBRARY_TYPES.LESSON_PLANS,
            // The teacher's chosen curriculum decides the library folder —
            // without it every plan defaults to CBC, so an OBC plan lands in
            // the wrong (CBC) folder.
            syllabusHint: curriculumMode === 'previous' ? 'OBC' : 'CBC',
            grade: lessonDetails.grade,
            subject: lessonDetails.subject,
            // The SAME term that goes into `inputs` above. Omitting it here
            // filed every lesson plan — not just the ones missing a grade —
            // under Unsorted at the term level, because classifyForLibrary
            // reads this object and never looks at `inputs`.
            //
            // With no planned term (no teaching assignment, no lesson date)
            // the folder falls back to the calendar's current term — see
            // filingTermNumber. `inputs.term` above deliberately does not.
            term: filingTermNumber(plannedMeta, ac.context),
          },
      }) : null
      let planEpoch = null
      if (watched) {
        // Before the canvas changes: it sends off the last edits of the plan
        // being replaced.
        if (!firstSave) adoptSaved(null, newPlan)
        planEpoch = putOnScreen()
      }
      const saving = firstSave && watched ? adoptCreated(newPlan, firstSave) : firstSave

      let savedId = null
      if (saving) {
        try {
          savedId = await saving
          // Plan is now persisted to the library — drop the input draft so it
          // doesn't resurface as a stale recovery prompt. (Only on the success
          // branch: a save failure keeps the draft for a retry.) Skipped when
          // the inputs changed while this run was in flight — the teacher went
          // "Back to form" and kept editing, and that newer draft must survive.
          if (onScreen() && draftInputFingerprint(studioStateRef.current) === inputsAtStart) {
            draftRef.current.clear().catch(() => {})
          }
          // Still the plan being looked at: its own address, so a refresh
          // opens it again.
          if (watched && planEpoch === planEpochRef.current && studioViewRef.current === 'canvas') {
            showPlanAddress(savedId)
          }
          if (!watched) {
            setRunNotice({ text: 'The plan was finished and is in My Library.', planId: savedId })
          }
        } catch (saveErr) {
          console.warn('[zedexams] lesson-plan auto-save failed', saveErr)
          // Never lose it: it can still be put on the canvas and saved there.
          if (!watched) {
            setRunNotice({
              text: 'The plan is written but not saved yet.',
              show: () => {
                adoptCreated(newPlan, Promise.reject(saveErr)).catch(() => {})
                putOnScreen()
                setStudioView('canvas')
              },
            })
          }
        }
      }

      // Auto-illustration: when the teacher chose "Automatic" (or the advanced
      // Auto-add toggle), generate one relevant illustration in the BACKGROUND
      // and inject it once ready — the plan is already on screen, so the image
      // never blocks reading. 'none' / 'manual' skip this. Fail-soft: any
      // diagram error surfaces in the canvas indicator but leaves the plan.
      const autoIllustrate = !opts.byHand && (
        formatOptions.illustrations === 'automatic' ||
        formatOptions.advanced?.autoIllustrations === true)
      const diagramPrompt = autoIllustrate
        ? buildLessonDiagramPrompt({
            topic: topicData.topic,
            subtopic: topicData.subtopic,
            subject: lessonDetails.subject,
            grade: lessonDetails.grade,
          })
        : ''
      if (diagramPrompt && watched && planEpoch === planEpochRef.current) {
        setIllustrationStatus('generating')
        generateDiagram({ prompt: diagramPrompt, provider: 'recraft' })
          .then(({ url }) => attachIllustration({
            planEpoch, url, caption: topicData.subtopic || topicData.topic || '',
          }))
          .catch((err) => {
            if (planEpoch !== planEpochRef.current) return
            setIllustrationError(err instanceof Error ? err.message : String(err))
            setIllustrationStatus('error')
          })
      }
      // ── Persistent lesson memory ────────────────────────────────────────
      // Record this lesson against its curriculum coordinates so the studio
      // remembers it after the teacher leaves and returns. Keyed by
      // curriculum+grade+subject+topic+subtopic+lessonNumber (deterministic doc
      // id), so re-generating the same lesson updates one record instead of
      // piling up duplicates. Fail-soft: the plan is already rendered + 'done',
      // so a memory-write miss must never throw out of this handler.
      saveLessonPlanMemory({
        uid,
        schoolId: lessonDetails.school || '',
        curriculumType: curriculumTypeLabel(curriculumMode),
        grade: lessonDetails.grade || '',
        // Raw subject key (not the cleaned display name) so the memory key
        // matches the one the sidebar panel builds from studioState.
        subject: lessonDetails.subject || '',
        topic: topicData.topic || '',
        subtopic: topicData.subtopic || '',
        topicName: stripCode(topicData.topic || ''),
        topicCode: extractCode(topicData.topic || ''),
        subtopicName: stripCode(topicData.subtopic || ''),
        subtopicCode: extractCode(topicData.subtopic || ''),
        competence: curriculumMode === 'previous'
          ? (selectedOutcomes || []).join(' | ')
          : (topicData.subtopicRow?.specificCompetence || ''),
        lessonNumber,
        title: planJson?.lessonTitle || planJson?.title || topicData.subtopic || topicData.topic || '',
        // The saved copy, so My lessons reopens THIS plan instead of writing it
        // again. Null (the save failed) clears a link to an older plan.
        generationId: savedId,
        focus: lessonFocus || '',
        status: 'draft',
        teachingStatus: 'planned',
      }).catch(() => {})

      // Persist series progress to Firestore when in series mode.
      // Schema: lessonSeries/{uid}/{seriesId}/{lessonNumber}
      // Fail-soft: the plan is already rendered and marked 'done' above, so a
      // progress-tracking write failure (e.g. transient PERMISSION_DENIED)
      // must never throw out of this handler and flip the canvas to the error
      // state — that would hide a plan the teacher can already see and use.
      if (planningMode === 'series' && uid && effectiveSeriesId) {
        try {
          const lessonRef = doc(db, 'lessonSeries', uid, effectiveSeriesId, String(lessonNumber))
          await setDoc(lessonRef, {
            lessonNumber,
            status: 'completed',
            generatedAt: serverTimestamp(),
          })
        } catch (persistErr) {
          // Non-fatal: keep the rendered plan; just log the progress-write miss.
          console.warn('[zedexams] lesson-series progress write failed', persistErr)
        }
      }
    } catch (err) {
      // Not being watched: one line, and nothing else on screen changes.
      if (!onScreen()) {
        console.warn('[zedexams] lesson plan failed after the teacher stopped waiting', err)
        setRunNotice({ text: 'The plan you stopped waiting for could not be written. Go to the last step to try again.' })
        return
      }
      // A server-side quota block (the meter throws 'failed-precondition' with a
      // structured reason) becomes the upgrade paywall, not a raw error string —
      // this covers the race where the client meter was stale and let the call
      // through. Any other failure shows the normal error panel.
      if (showQuotaPaywallForError(err)) {
        current.setGenerationStatus('idle')
        return
      }
      setGenerationError(serverMessage(err) || null)
      setFailedRun({ args: [lessonIndex, opts], lost: isLostConnection(err) })
      current.setGenerationStatus('error')
    } finally {
      if (inFlightRef.current?.run === run) inFlightRef.current = null
      releaseCriticalWork()
    }
  }, [uid, runGenerateLocked, attachIllustration, adoptCreated, adoptSaved, showPlanAddress]) // uid for Firestore writes; the rest are stable useCallbacks

  // The same choices give the same request key, so this fetches a plan the
  // server has finished and never pays for a second one.
  const retryRun = useCallback((automatic = false) => {
    if (!failedRun) return
    const [lessonIndex, opts] = failedRun.args
    handleGenerate(lessonIndex, { ...opts, recheck: failedRun.lost, automatic: automatic === true })
  }, [failedRun, handleGenerate])
  // The AI is paused until the 1st: an empty plan of the same lesson, opened for
  // the teacher to fill in, and saved like any other.
  const writeByHand = useCallback(() => {
    if (!failedRun) return
    const [lessonIndex, opts] = failedRun.args
    handleGenerate(lessonIndex, { ...opts, byHand: true })
  }, [failedRun, handleGenerate])
  // After a lost connection the studio asks again by itself: once straight away
  // when there is internet, then each time it, or the teacher, comes back.
  // Only while the plan's page is showing: in the form the choices may change.
  const checksItself = Boolean(failedRun?.lost) && studioView === 'canvas'
  useAppReturn(checksItself, () => retryRun(true))
  useEffect(() => {
    if (!checksItself) return undefined
    const again = () => retryRun(true)
    window.addEventListener('online', again)
    const soon = navigator.onLine === false || failedRun.args[1].automatic ? null : setTimeout(again, 2000)
    return () => { window.removeEventListener('online', again); clearTimeout(soon) }
  }, [checksItself, failedRun, retryRun])

  // "Stop waiting": back to the form. The plan carries on being written and is
  // saved when it is ready — it was already counted, so it must not be lost.
  const handleStopWaiting = useCallback(() => {
    runRef.current = 0
    const s = studioStateRef.current
    s.setGenerationStatus(shownPlanRef.current?.planJson ? 'done' : 'idle')
    setStudioView('form')
    setRunNotice({
      text: 'We’ll keep writing it. Keep ZedExams open, and the plan will be in My Library when it is ready.',
    })
  }, [])

  // Manually add an illustration: the teacher types a description in the
  // canvas, we generate it and inject it under the lesson-development stage.
  // Each new illustration accumulates onto the current plan and re-renders.
  const handleAddIllustration = useCallback(async (description) => {
    const text = String(description || '').trim()
    if (!text || !shownPlanRef.current?.planJson) return
    const planEpoch = planEpochRef.current
    setIllustrationError(null)
    setIllustrationStatus('generating')
    try {
      const { url } = await generateDiagram({ prompt: text, provider: 'recraft' })
      attachIllustration({ planEpoch, url, caption: text })
    } catch (err) {
      if (planEpoch !== planEpochRef.current) return
      setIllustrationError(err instanceof Error ? err.message : String(err))
      setIllustrationStatus('error')
    }
  }, [attachIllustration])

  // Manual / AI edits from the LessonPlanEditor. Update the source-of-truth
  // plan JSON and re-render the preview HTML so Print and the on-screen preview
  // always reflect the latest edits. The Word/PDF exporters read lastPlanJson
  // directly, so they pick up edits automatically. renderPlanHtml is a pure
  // string build, cheap enough to run per edit (the preview DOM is not mounted
  // while editing).
  const handlePlanChange = useCallback((nextJson) => {
    if (!nextJson) return
    setLastPlanJson(nextJson)
    const mode = planScope?.curriculumMode ?? studioStateRef.current.curriculumMode
    const withDiagrams = diagrams.length ? { ...nextJson, diagrams } : nextJson
    studioStateRef.current.setGeneratedPlan(
      renderPlanHtml(withDiagrams, lastMeta ?? {}, mode),
    )
  }, [diagrams, lastMeta, planScope])

  // The printed details (teacher, school, class, date…), edited in the editor.
  const handleDetailsChange = useCallback((patch) => {
    const shown = shownPlanRef.current
    if (!shown?.planJson) return
    const meta = { ...shown.meta, ...patch }
    // The Record of Work finds a plan by its planned week, so that follows the
    // date. Only with the calendar the plan was made with, never a guessed one.
    const planned = shown.meta.planned
    if (patch.date && planned?.schoolCalendarId) {
      meta.planned = buildPlannedTeachingMeta({
        assignment: { ...planned, id: planned.assignmentId },
        context: resolveTeachingContext({ calendarId: planned.schoolCalendarId, referenceDate: patch.date }),
        plannedDate: patch.date,
      })
    }
    shownPlanRef.current = { ...shown, meta }
    setLastMeta(meta)
    studioStateRef.current.setGeneratedPlan(renderPlanHtml(
      shown.diagrams.length ? { ...shown.planJson, diagrams: shown.diagrams } : shown.planJson,
      meta,
      shown.mode,
    ))
  }, [])

  const handleSaveToLibrary = useCallback(async () => {
    try {
      const id = await saveNow()
      if (id && studioViewRef.current === 'canvas') showPlanAddress(id)
    } catch {
      /* shown beside the button */
    }
  }, [saveNow, showPlanAddress])

  const handleSaveCopy = useCallback(async () => {
    try {
      const id = await saveCopy()
      if (!id) return
      if (studioViewRef.current === 'canvas') showPlanAddress(id)
      setRunNotice({ text: 'Copy saved. You are now working on the copy.' })
    } catch {
      /* shown beside the button */
    }
  }, [saveCopy, showPlanAddress])

  // ── What next? ───────────────────────────────────────────────────────────
  // Turn the finished plan into aligned companion materials in one click. Notes
  // grounds on the saved plan via `lessonPlanId` (true full-plan grounding, see
  // functions/teacherTools/generateNotes.js); worksheet / homework / test paper
  // receive the plan's CBC anchors through the generators' existing
  // `instructions` field so their output stays on the same lesson + competency.
  // `kit` is the plan on screen, so a plan opened from the library has one too.
  const kit = useMemo(() => (planScope ? {
    grade: planScope.grade,
    subject: planScope.subject,
    topic: planScope.topic,
    subtopic: planScope.subtopic,
    lessonNumber: lastMeta?.lessonNumber ?? 1,
    totalLessons: lastMeta?.totalLessons ?? 1,
  } : null), [planScope, lastMeta?.lessonNumber, lastMeta?.totalLessons])
  const openKitTool = useCallback(async (tool) => {
    if (!kit) return
    const alignInstructions = buildAlignmentInstructions(lastPlanJson)
    const withAlign = alignInstructions ? { ...kit, instructions: alignInstructions } : kit
    if (tool === 'notes') {
      setKitBusy(true)
      try {
        const id = await saveNow()
        navigate('/teacher/generate/notes' + buildGeneratorQueryString(id ? { ...kit, lessonPlanId: id } : kit))
      } catch {
        // Saving failed (offline / quota) — still open Notes prefilled by topic.
        navigate('/teacher/generate/notes' + buildGeneratorQueryString(kit))
      } finally {
        setKitBusy(false)
      }
      return
    }
    const path = tool === 'homework'
      ? '/teacher/generate/homework'
      : tool === 'flashcards'
        ? '/teacher/generate/flashcards'
        : tool === 'test'
          ? '/teacher/assessment-papers/new'
          : '/teacher/generate/worksheet'
    navigate(path + buildGeneratorQueryString(withAlign))
  }, [kit, lastPlanJson, saveNow, navigate])

  // "Plan the next lesson": back to the form with the next lesson filled in —
  // the next one of the series, else the next in the teacher's scheme, else the
  // next sub-topic of the syllabus. Nothing is written until the button there.
  const [planNextBusy, setPlanNextBusy] = useState(false)
  const handlePlanNext = async () => {
    const s = studioStateRef.current
    const scope = planScope
    if (!scope) return
    const toForm = () => {
      setRunNotice(null)
      setStudioView('form')
      if (lessonPlanId) navigate(LESSON_PLAN_STUDIO_PATH)
    }
    const d = s.lessonDetails
    const sameLesson = d.grade === scope.grade && d.subject === scope.subject &&
      s.topicData.topic === scope.topic && s.topicData.subtopic === scope.subtopic
    // Another lesson is already half filled in: go back to it, change nothing.
    if (s.topicData.topic && !sameLesson) { toForm(); return }
    if (sameLesson && isSeries && !target.allWritten) {
      s.setWizardStep(REVIEW_STEP)
      toForm()
      return
    }
    const mode = scope.curriculumMode
    const isPlanned = (row) => hasPlanFor(memory.plans, {
      curriculumMode: mode, grade: scope.grade, subject: scope.subject, ...row,
    })
    // The scheme's offer is for the class on the form, so only when that is this one.
    const sameClass = d.grade === scope.grade && d.subject === scope.subject && (s.curriculumMode ?? mode) === mode
    let next = sameClass && nextFromScheme?.topic ? nextFromScheme : null
    if (!next) {
      setPlanNextBusy(true)
      const topics = await getTopicsForSubject(scope.subject, scope.grade, mode).catch(() => [])
      if (unmountedRef.current) return
      setPlanNextBusy(false)
      next = nextSubtopicAfter(topics, scope, isPlanned)
    }
    s.setCurriculumMode(mode)
    s.setLessonDetails((prev) => ({ ...prev, grade: scope.grade, subject: scope.subject }))
    s.setTopicData({ topic: next?.topic || '', subtopic: next?.subtopic || '', subtopicRow: null })
    s.setSelectedOutcomes([])
    s.resetLessonSeries()
    s.setWizardStep(TOPIC_STEP)
    toForm()
  }

  // Word and PDF (print) downloads are for Free starter, Pro and Max teachers
  // (engines/payment-engine/teacherDownloads.js).
  const allowDownload = useCallback(
    () => requireTeacherDownload({ userProfile, isAdmin, tool: 'lesson_plan' }),
    [userProfile, isAdmin],
  )

  const handleExportWord = useCallback(async () => {
    if (!allowDownload()) return
    if (!lastPlanJson) return
    const m = lastMeta ?? {}
    const mode = planScope?.curriculumMode ?? studioStateRef.current.curriculumMode
    const filename = `${planFileName(m)}.docx`

    // The generated plan JSON has no complete `header` — its identity/coordinate
    // fields live in `meta`. The Word builder reads `plan.header.*`, so without
    // this mapping the .docx came out with no teacher / date / class / subject /
    // topic (the "Word export not working" report). The library's download
    // uses the same helper, so the two cannot drift apart.
    const { header } = planWithSavedHeader(lastPlanJson, m)

    // Carry the on-screen illustration into the Word file. The preview attaches
    // figures as plan.diagrams[]; the docx embeds the single plan.lessonDiagram.
    const firstDiagram = diagrams.length ? diagrams[0] : null
    const lessonDiagram = lastPlanJson.lessonDiagram
      || (firstDiagram?.url ? { url: firstDiagram.url, prompt: firstDiagram.caption || '' } : undefined)

    const exportJson = {
      ...tidyPlanStages(lastPlanJson),
      header,
      ...(diagrams.length ? { diagrams } : {}),
      ...(lessonDiagram ? { lessonDiagram } : {}),
    }
    await downloadLessonPlanDocx(exportJson, filename, { ...m, curriculumMode: mode })
  }, [lastPlanJson, lastMeta, diagrams, planScope, allowDownload])

  /**
   * Fit to page changed the paper format (§2.5). Apply it to BOTH the form
   * (so the next generation keeps it) and the meta the current plan renders
   * with, then re-render the plan and remember the choice.
   */
  const handleLessonFormatChange = useCallback((format) => {
    const fmt = resolveLessonFormat(format)
    studioStateRef.current.setFormatOptions((prev) => ({
      ...prev,
      pageBudget: fmt.pageBudget,
      writingStyle: fmt.writingStyle,
      density: fmt.density,
      marginMm: fmt.marginMm,
      environmentDisplay: fmt.environmentDisplay,
      headerStyle: fmt.headerStyle,
      ministryLine: fmt.ministryLine,
      sections: { ...fmt.sections },
    }))
    setLastMeta((prev) => {
      const next = { ...(prev ?? {}), lessonFormat: fmt }
      if (lastPlanJson) {
        studioStateRef.current.setGeneratedPlan(
          renderPlanHtml(
            diagrams.length ? { ...lastPlanJson, diagrams } : lastPlanJson,
            next,
            planScope?.curriculumMode ?? studioStateRef.current.curriculumMode,
          ),
        )
      }
      return next
    })
    persistFormatPreferenceRef.current(fmt)
  }, [lastPlanJson, diagrams, planScope])

  /**
   * The Fit-to-page ladder ran out of layout levers. The only one left changes
   * the WORDS, so it is offered rather than applied — a plan silently rewritten
   * to fit is not the plan the teacher reviewed.
   */
  const handleCondenseToFit = useCallback((result) => {
    setFitNotice({
      pages: result.pages,
      target: resolveLessonFormat(result.format).pageTarget,
    })
  }, [])

  // Navigate to the teacher's saved lesson library.
  const handleViewLibrary = useCallback(() => {
    navigate('/teacher/library')
  }, [navigate])

  // ── Persistent-memory actions (Saved Lessons panel + adaptive Generate) ─────

  // Open an existing saved lesson to continue editing. If it was saved to the
  // library (has a generationId), reopen it in the studio's edit mode (client-
  // side routed, inside the dashboard shell); otherwise it was generated but
  // never saved — regenerate that lesson number.
  const handleOpenLesson = useCallback((lesson) => {
    if (lesson?.generationId) {
      navigate(`/teacher/lesson-plans/${lesson.generationId}/edit`)
      return
    }
    handleGenerate(0, { lessonNumber: Number(lesson?.lessonNumber) || 1 })
  }, [navigate, handleGenerate])

  // "Create Lesson N" from the Saved Lessons panel. Guards against duplicating
  // an existing lesson number (requirement #6).
  const handleCreateLesson = useCallback((lessonNumber) => {
    const existing = findLessonByNumber(subtopicLessons, lessonNumber)
    if (existing) {
      const prog = subtopicProgress(subtopicLessons, expectedCount)
      setDupModal({ lessonNumber, nextLessonNumber: isSeries ? target.number : prog.nextToCreate })
      return
    }
    setProgressOpen(false)
    handleGenerate(0, { lessonNumber })
  }, [subtopicLessons, expectedCount, isSeries, target.number, handleGenerate])

  // Persist a teaching-status change (Not started / Planned / Taught / Needs
  // revision). The live subscription re-renders the panel; no local state.
  const handleSetTeachingStatus = useCallback((lessonId, status) => {
    setLessonTeachingStatus(lessonId, status)
  }, [])

  // The Generate button. genButton decides what the click does for a single
  // lesson (the Check step says so in words) and guards against duplicates. A
  // series makes the lesson named on the button, or asks which one to make
  // again when every lesson has a plan.
  const handlePrimaryGenerate = useCallback(() => {
    const { curriculumMode: mode, lessonSeries: series } = studioStateRef.current
    const planningMode = planningModeFor(mode, series)
    if (planningMode === 'series') {
      if (target.number == null) {
        setChooseLessonOpen(true)
        return
      }
      setPickedLesson(null)
      handleGenerate(0, { lessonNumber: target.number })
      return
    }
    if (!subtopicKey) {
      handleGenerate(0)
      return
    }
    // Every lesson in this subtopic is already saved ('continue' / 'review').
    // The Generate step must never leave the studio on its own: it used to
    // open the saved plan's editor (or the library), so a teacher who had one
    // saved Lesson 1 for the subtopic — always the case in single-lesson mode,
    // where the expected count is just what exists — could never generate
    // again. Ask instead: create the next lesson, duplicate, or open the saved one.
    if (genButton.action === 'continue' || genButton.action === 'review') {
      const prog = subtopicProgress(subtopicLessons, expectedCount)
      const last = subtopicLessons[subtopicLessons.length - 1]
      const lessonNumber = genButton.nextLessonNumber || Number(last?.lessonNumber) || 1
      setDupModal({ lessonNumber, nextLessonNumber: prog.nextToCreate })
      return
    }
    const targetNum = genButton.nextLessonNumber || 1
    const existing = findLessonByNumber(subtopicLessons, targetNum)
    if (existing) {
      const prog = subtopicProgress(subtopicLessons, expectedCount)
      setDupModal({ lessonNumber: targetNum, nextLessonNumber: prog.nextToCreate })
      return
    }
    handleGenerate(0, { lessonNumber: targetNum })
  }, [subtopicKey, genButton, subtopicLessons, expectedCount, target.number, handleGenerate])

  // Duplicate-dialog resolutions (requirement #6).
  const handleDupContinue = useCallback(() => {
    const num = dupModal?.lessonNumber
    setDupModal(null)
    const lesson = findLessonByNumber(subtopicLessons, num)
    if (lesson) handleOpenLesson(lesson)
  }, [dupModal, subtopicLessons, handleOpenLesson])

  const handleDupDuplicate = useCallback(() => {
    const num = dupModal?.lessonNumber
    setDupModal(null)
    if (num) handleGenerate(0, { lessonNumber: num })
  }, [dupModal, handleGenerate])

  const handleDupCreateNext = useCallback(() => {
    const next = dupModal?.nextLessonNumber
    setDupModal(null)
    if (next) handleGenerate(0, { lessonNumber: next })
  }, [dupModal, handleGenerate])

  // ── Teaching Profile context surfacing (read-only) ──────────────────────────
  // Non-blocking notices so an unsupported assignment or an unresolved/invalid
  // teaching date is never a silent empty field. (The old "Teaching: …" label
  // is folded into the wizard's "Set up for you" card, whose chips derive from
  // the live form state.)
  const mappingNotice =
    assignmentContext.mappingNotice && (!studioState.lessonDetails.grade || !studioState.lessonDetails.subject)
      ? assignmentContext.mappingNotice
      : ''
  const activeLessonDate = studioState.lessonDetails.date
  let dateWarning = ''
  if (activeLessonDate && isNonTeachingDay(activeLessonDate)) {
    const hol = publicHolidayOn(activeLessonDate)
    const why = isWeekend(activeLessonDate)
      ? 'Weekends are currently treated as non-teaching days.'
      : hol ? `${hol.name} is a public holiday.`
      : 'It falls outside the current term.'
    dateWarning = `This date is not a normal teaching day. ${why} Choose another date or confirm that your school teaches on this day.`
  }
  const dateHint = (!activeLessonDate && assignmentContext.seed && !assignmentContext.seed.date)
    ? (assignmentContext.calendarUnavailable
        ? 'We could not suggest a teaching date from the School Calendar. Choose a valid date to continue.'
        : 'Select the date you plan to teach this lesson.')
    : (activeLessonDate && activeLessonDate === autoDateRef.current)
      ? 'Filled in with today. Change it if the lesson is on another day.'
      : ''

  // What the canvas describes: the lesson being written, or the plan on screen.
  const isWriting = studioState.generationStatus === 'loading'
  // No pop-up opens over a plan that is still being written.
  useActivity('ai_generating', isWriting)
  const canvasScope = (!isWriting && planScope) || scopeFromForm(studioState)

  const cardText = setupCardText({
    suggestion: planContext,
    week: planWeek,
    form: { ...studioState.lessonDetails, topic: memTopic },
  })
  const closeChooseLesson = useCallback(() => setChooseLessonOpen(false), [])
  const openPlan = () => {
    setStudioView('canvas')
    if (studioState.generationStatus === 'done') showPlanAddress(library.savedId)
  }
  const backToForm = () => {
    setFailedRun(null) // the choices may change in the form
    setStudioView('form')
    if (lessonPlanId) {
      editLoadedRef.current = null
      navigate(LESSON_PLAN_STUDIO_PATH, { replace: true })
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <CurriculumContext.Provider
      value={{
        curriculumMode: studioState.curriculumMode,
        setCurriculumMode: studioState.setCurriculumMode,
      }}
    >
      <div className="w-full max-w-3xl mx-auto px-4 pt-3">
        {/* About the form, so never over a plan that is already written. */}
        {studioView === 'form' && <DraftRecoveryPrompt {...draft} label="lesson plan" />}
        {runNotice && (
          <div
            role="status"
            data-testid="run-notice"
            className="lps-game mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border-2 border-card-border bg-card px-3 py-2 text-[14px] font-semibold text-ink"
          >
            <span className="min-w-0 flex-1 basis-[220px]">{runNotice.text}</span>
            <span className="flex items-center gap-1">
              {runNotice.planId && (
                <button
                  type="button"
                  onClick={() => { setRunNotice(null); navigate(editPath(runNotice.planId)) }}
                  className="min-h-[44px] px-2 text-[14px] font-bold underline"
                >
                  Open it
                </button>
              )}
              {runNotice.show && (
                <button
                  type="button"
                  onClick={() => { setRunNotice(null); runNotice.show() }}
                  className="min-h-[44px] px-2 text-[14px] font-bold underline"
                >
                  Show the plan
                </button>
              )}
              <button
                type="button"
                onClick={() => setRunNotice(null)}
                className="min-h-[44px] px-2 text-[14px] font-bold underline"
              >
                Close
              </button>
            </span>
          </div>
        )}
        {exampleUndo && studioView === 'form' && (
          <div
            role="status"
            data-testid="example-notice"
            className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border-2 border-card-border bg-card px-3 py-2 text-[13px] font-semibold text-ink"
          >
            <span>Example filled in. Change anything you like, then press Next to carry on.</span>
            <span className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClearExample}
                className="min-h-[44px] px-2 text-[13px] font-bold underline"
              >
                Clear example
              </button>
              <button
                type="button"
                onClick={() => setExampleUndo(null)}
                className="min-h-[44px] px-2 text-[13px] font-bold underline"
              >
                Keep it
              </button>
            </span>
          </div>
        )}
      </div>
      <StudioShell
        view={studioView}
        onBackToForm={reopened ? undefined : backToForm}
        header={
          <StudioHeader
            eyebrow="Planning"
            title="Lesson Plan Studio"
            description="Three short steps to a lesson plan you can print."
            icon={NotebookPen}
            backTo="/teacher/lesson-plans"
            backLabel="Back to Lesson Plans"
            // The form's draft. A plan on screen says its own state beside Save.
            status={studioView === 'form' ? (
              <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />
            ) : null}
            // The wizard's secondary navigation joins the back link in the one
            // utility row rather than floating beside the step heading. Only in
            // the form view — the canvas has its own "Back to form" bar and
            // neither target exists there.
            actions={studioView === 'form' ? (
              <>
                {(studioState.generatedPlan || studioState.generationStatus !== 'idle') && (
                  <button
                    type="button"
                    onClick={openPlan}
                    className="lps-btn-ghost min-h-[36px] px-3 py-1.5 text-[12px]"
                  >
                    {studioState.generationStatus === 'loading'
                      ? 'See your plan being written'
                      : 'Open the plan you made'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProgressOpen(true)}
                  className="lps-btn-ghost min-h-[36px] px-3 py-1.5 text-[12px]"
                >
                  <ChartNoAxesColumnIncreasing size={15} aria-hidden="true" />
                  My lessons
                </button>
                <button
                  type="button"
                  onClick={guide.openGuide}
                  className="lps-btn-ghost min-h-[36px] px-3 py-1.5 text-[12px]"
                >
                  <CircleHelp size={15} aria-hidden="true" />
                  How this works
                </button>
              </>
            ) : null}
          />
        }
        sidebar={
          <LessonPlanWizard
            studioState={studioState}
            aiState={aiState}
            onGenerate={handlePrimaryGenerate}
            isValid={isValid}
            generateLabel={!target.total
              ? undefined
              : target.number == null
                ? 'Choose a lesson to make'
                : `Make Lesson ${target.number} of ${target.total}`}
            series={isSeries ? { ...target, lessons: seriesLessons, written: seriesWritten } : null}
            onPickSeriesLesson={setPickedLesson}
            schemeOffer={nextFromScheme}
            onUseSchemeOffer={handleUseSchemeOffer}
            generateState={genButton}
            appliedContext={appliedContext && !planContextDismissed}
            setupCard={cardText}
            onDismissPlanContext={() => setPlanContextDismissed(true)}
            mappingNotice={mappingNotice}
            dateHint={dateHint}
            dateWarning={dateWarning}
            coverageState={coverageState}
            onSaveExit={async () => {
              // Flush the pending input draft (don't wait out the debounce —
              // unmount would cancel it) BEFORE navigating, so "Save & exit"
              // never discards an edit made in the last second. Fail-soft:
              // a flush error still exits; the on-device copy is best-effort.
              try {
                await draftRef.current.flush?.()
              } catch (err) {
                // Exit anyway — the debounced on-device copy is the recovery
                // path — but leave a trace so failing flushes are visible.
                console.warn('[zedexams] draft flush failed on exit', err)
              }
              navigate('/teacher/lesson-plans')
            }}
            // Also true while a plan is being written or failed, so the
            // canvas (progress view / Stop waiting / the error) stays reachable
            // after "Back to form" — not only once a plan exists.
            hasPlan={Boolean(studioState.generatedPlan) || studioState.generationStatus !== 'idle'}
            onViewPlan={openPlan}
            // "My lessons" is controlled from the header's utility row.
            progressOpen={progressOpen}
            onCloseProgress={() => setProgressOpen(false)}
            lessonMemory={{
              subtopicName: stripCode(memSubtopic || ''),
              subtopicCode: extractCode(memSubtopic || ''),
              lessons: subtopicLessons,
              expectedCount,
              loading: memory.loading,
              nextRecommendedSubtopic,
              onSetTeachingStatus: handleSetTeachingStatus,
              onCreateLesson: handleCreateLesson,
              onOpenLesson: handleOpenLesson,
            }}
          />
        }
        canvas={
          <div className="flex min-h-0 flex-1 flex-col">
          {/* Fit to page ran out of layout levers (§2.5). The remaining one
              rewrites the plan's words, so it is offered, never applied. */}
          {fitNotice && (
            <div
              role="status"
              data-testid="fit-notice"
              className="flex items-start gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-[12.5px] text-amber-900"
            >
              <span className="flex-1">
                Tightened as far as the printer allows — the plan still runs to{' '}
                <strong>{fitNotice.pages}</strong>{' '}
                {fitNotice.pages === 1 ? 'page' : 'pages'} against a{' '}
                {fitNotice.target}-page budget. Shorten a few cells in Edit mode, switch some
                sections off, or raise the page budget.
              </span>
              <button
                type="button"
                onClick={() => setFitNotice(null)}
                className="flex-shrink-0 font-bold underline hover:no-underline"
              >
                Dismiss
              </button>
            </div>
          )}
          {opening && (
            <p role="status" className="border-b border-[#e5ddd0] bg-surface px-4 py-3 text-[14px] font-semibold text-[#0F1B2D]">
              Opening your lesson plan…
            </p>
          )}
          <StudioCanvas
            generatedPlan={studioState.generatedPlan}
            generationStatus={studioState.generationStatus}
            generationError={generationError}
            planMayBeReady={Boolean(failedRun?.lost)}
            onRetry={failedRun ? retryRun : undefined}
            onWriteByHand={failedRun ? writeByHand : undefined}
            onStop={handleStopWaiting}
            onExportWord={handleExportWord}
            onBeforePrint={allowDownload}
            illustrationMode={studioState.formatOptions.illustrations}
            illustrationStatus={illustrationStatus}
            illustrationError={illustrationError}
            onAddIllustration={handleAddIllustration}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            planJson={lastPlanJson}
            // While a plan is being written the header is the NEW lesson's.
            liveMeta={isWriting ? liveMeta : (lastMeta || liveMeta)}
            curriculumMode={canvasScope.curriculumMode}
            lessonContext={{
              grade: canvasScope.grade,
              subject: canvasScope.subject,
              topic: canvasScope.topic,
              subtopic: canvasScope.subtopic,
            }}
            onPlanChange={handlePlanChange}
            // The paper format the plan on screen was rendered with. Read from
            // the SAVED meta first: reopening a plan must reproduce the sheet it
            // was generated as, not re-derive it from today's form state.
            lessonFormat={(isWriting ? liveMeta : lastMeta)?.lessonFormat ?? studioState.formatOptions}
            onLessonFormatChange={handleLessonFormatChange}
            onCondenseToFit={handleCondenseToFit}
            onSaveToLibrary={handleSaveToLibrary}
            onSaveCopy={handleSaveCopy}
            saveStatus={library.status}
            saveError={library.error}
            saveDirty={library.dirty}
            hasSavedCopy={Boolean(library.savedId)}
            onViewLibrary={handleViewLibrary}
            // A plan made from a template is not shared again.
            saveNote={uid && userProfile && sharesLessonPlans(userProfile) && !lastMeta?.fromTemplateId
              ? <SharingNotice uid={uid} /> : null}
            planDetails={lastMeta}
            onDetailsChange={handleDetailsChange}
            documentName={planFileName(lastMeta ?? {})}
            footer={(
              <WhatNextRow
                tools={filterEntries(KIT_TOOLS)}
                busyId={kitBusy ? 'notes' : null}
                onOpen={openKitTool}
                onPlanNext={handlePlanNext}
                planNextBusy={planNextBusy}
              />
            )}
          />
          </div>
        }
      />
      <StudioGuide
        open={guide.open}
        onClose={guide.closeGuide}
        title="How the Lesson Plan Studio works"
        steps={LESSON_PLAN_GUIDE_STEPS}
        primary={{
          label: 'Try an example',
          busyLabel: 'Finding an example…',
          busy: exampleBusy,
          note: 'Fills in a class, subject and topic for you. You can change or clear them.',
          onClick: handleTryExample,
        }}
        secondary={{
          label: 'See a finished lesson plan',
          note: 'A ready-made sample. It does not count towards your lesson plans.',
          // One overlay at a time: both listen for Escape (and the Android
          // back button), so stacked they would close together.
          onClick: () => { guide.closeGuide(); setSampleOpen(true) },
        }}
        error={exampleError}
      />
      <FormatPreviewModal
        format={sampleOpen ? layoutForNewPlan(studioState.formatOptions.format) : null}
        curriculumMode={studioState.curriculumMode ?? 'cbc'}
        advanced={studioState.formatOptions.advanced}
        formatOptions={studioState.formatOptions}
        onClose={() => setSampleOpen(false)}
      />

      <DuplicateLessonModal
        open={!!dupModal}
        lessonNumber={dupModal?.lessonNumber}
        nextLessonNumber={dupModal?.nextLessonNumber}
        subtopicName={stripCode(memSubtopic || '')}
        onContinue={handleDupContinue}
        onDuplicate={handleDupDuplicate}
        onCreateNext={handleDupCreateNext}
        onCancel={() => setDupModal(null)}
      />
      <ChooseLessonModal
        open={chooseLessonOpen}
        lessons={seriesLessons}
        onChoose={(n) => { setChooseLessonOpen(false); handleGenerate(0, { lessonNumber: n }) }}
        onCancel={closeChooseLesson}
      />
    </CurriculumContext.Provider>
  )
}
