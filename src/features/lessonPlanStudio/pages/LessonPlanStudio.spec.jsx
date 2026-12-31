import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import LessonPlanStudio from './LessonPlanStudio'
import { LIBRARY_TYPES } from '../../../config/library'
import { useTeacherPlanContext } from '../../../shared/hooks/useTeacherPlanContext'
import { studioGuideKey, STUDIO_GUIDE_SEEN } from '../../../shared/utils/studioGuideCore.js'
import { LESSON_PLAN_GUIDE_ID } from '../lib/studioGuideContent.js'
import * as curriculumData from '../../../shared/utils/curriculumDataService.js'

// ── Firebase mocks ────────────────────────────────────────────────────────────
// vi.hoisted() runs before vi.mock() hoisting so innerCallable is defined
// when the factory closure captures it. The component calls httpsCallable()
// at module scope; returning this stable spy means tests can configure its
// behaviour with innerCallable.mockResolvedValue(…) etc.
const { innerCallable, mockUseStudioState, mockSetDoc } = vi.hoisted(() => ({
  innerCallable: vi.fn(),
  mockUseStudioState: vi.fn(),
  mockSetDoc: vi.fn(() => Promise.resolve()),
}))

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(() => ({})),
  httpsCallable: vi.fn(() => innerCallable),
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  setDoc: mockSetDoc,
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: vi.fn(() => vi.fn()),
  // New-plan route by default; the edit-mode tests override this.
  useParams: vi.fn(() => ({})),
  // No query string: a plain visit to the new-plan route.
  useLocation: vi.fn(() => ({ search: '' })),
  Link: ({ to, children, ...rest }) => <a href={to} {...rest}>{children}</a>,
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ currentUser: { uid: 'test-uid-123' } })),
}))

vi.mock('../hooks/useLessonSeries', () => ({
  useLessonSeries: vi.fn(() => ({
    completedCount: 0,
    completedLessons: [],
    seriesLoading: false,
    seriesError: null,
  })),
}))

// "This week's lesson" weekly-forecast suggestion. Defaults to none (matching
// the real hook's fail-closed behaviour in tests); the applied-context tests
// below override it per test.
vi.mock('../../../shared/hooks/useTeacherPlanContext', () => ({
  useTeacherPlanContext: vi.fn(() => ({ loading: false, suggestion: null })),
}))

// The Teaching Profile's lesson: the real hook unless a test gives it a seed.
const { profileSeed } = vi.hoisted(() => ({ profileSeed: { seed: null, assignment: null } }))
vi.mock('../hooks/useActiveAssignmentContext', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useActiveAssignmentContext: (...args) => {
      const real = actual.useActiveAssignmentContext(...args)
      return {
        ...real,
        ...(profileSeed.seed ? { seed: profileSeed.seed } : {}),
        ...(profileSeed.assignment ? { assignment: profileSeed.assignment } : {}),
      }
    },
  }
})

vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))

// The AI idempotency lock is mocked to a deterministic passthrough: it runs the
// action with a fixed key and returns {ok, data} (or {ok:false, error} on a
// throw), exactly the pre-lock behaviour these studio tests were written
// against. The REAL hook holds a module-level lock per lockKey that persists
// across tests in this file — a test that leaves the callable pending (the
// 'loading'/'error' cases) would never release it, and every later generate
// would come back 'locked' and hang at 'loading'. The lock's own behaviour is
// covered by useAiOperationLock.spec.jsx + the SBA/Homework/Notes studio specs;
// here we test the studio's handling of the generate result.
const { aiLock } = vi.hoisted(() => ({ aiLock: { held: false } }))
vi.mock('../../../hooks/useAiOperationLock', () => ({
  useAiOperationLock: () => ({
    run: async ({ action }) => {
      if (aiLock.held) return { ok: false, reason: 'locked' }
      try {
        const idempotencyKey = '11111111-1111-4111-8111-111111111111'
        return { ok: true, data: await action(idempotencyKey), idempotencyKey }
      } catch (error) {
        return { ok: false, reason: 'error', error }
      }
    },
    isRunning: false,
    otherTabRunning: false,
    clear: () => {},
  }),
}))

// The quota pre-flight gate (which internally subscribes to the usage meter via
// Firestore onSnapshot). Mocked to "allowed" so generation tests aren't blocked
// and the firebase/firestore mock stays minimal. A dedicated test below
// overrides this to assert the paywall path.
vi.mock('../../../hooks/useGenerationGate', () => ({
  useGenerationGate: vi.fn(() => ({ ensureCanGenerate: vi.fn(() => true), usage: null })),
  quotaPaywallFromDetails: vi.fn(() => null),
}))

// Persistent lesson memory — mocked so its Firestore writes don't flow through
// the shared `mockSetDoc` (the series-write tests assert exact setDoc counts)
// and the live subscription stays inert. Dedicated tests for the memory layer
// live in scripts/test-lesson-memory.mjs + SubtopicLessonsPanel.spec.jsx.
vi.mock('../../../utils/lessonMemoryService', () => ({
  saveLessonPlanMemory: vi.fn(() => Promise.resolve('mem-id')),
  setLessonTeachingStatus: vi.fn(() => Promise.resolve(true)),
  attachGenerationToMemory: vi.fn(() => Promise.resolve(true)),
  touchLessonProgress: vi.fn(() => Promise.resolve('prog-id')),
}))
vi.mock('../hooks/useLessonMemory', () => ({
  useLessonMemory: vi.fn(() => ({ plans: [], loading: false, error: null })),
}))

// The syllabus lookups "Try an example" resolves through. Empty by default —
// what they returned before this mock existed, since jsdom has no syllabus
// files to fetch; the guide tests give them data.
vi.mock('../../../shared/utils/curriculumDataService.js', () => ({
  getGradesWithSubjects: vi.fn(async () => []),
  getSubjectsForGrade: vi.fn(async () => []),
  getTopicsForSubject: vi.fn(async () => []),
}))

// ── Child component mocks ─────────────────────────────────────────────────────

vi.mock('../components/StudioShell', () => ({
  StudioShell: ({ sidebar, canvas }) => (
    <div data-testid="studio-shell">
      <div data-testid="shell-sidebar">{sidebar}</div>
      <div data-testid="shell-canvas">{canvas}</div>
    </div>
  ),
}))

vi.mock('../components/wizard/LessonPlanWizard', () => ({
  LessonPlanWizard: ({ studioState, isValid, onGenerate, aiState, appliedContext, setupCard, dateHint, generateLabel, generateState, series, onPickSeriesLesson, schemeOffer, onUseSchemeOffer, onViewPlan }) => (
    <div data-testid="studio-sidebar">
      <span data-testid="date-hint">{dateHint ?? ''}</span>
      <span data-testid="generate-label">{generateLabel ?? ''}</span>
      <span data-testid="generate-action">{generateState?.action ?? ''}</span>
      <span data-testid="is-valid">{String(isValid)}</span>
      <span data-testid="curriculum-mode">{studioState.curriculumMode ?? 'null'}</span>
      <span data-testid="generation-status">{studioState.generationStatus}</span>
      <span data-testid="ai-loading">{String(aiState.loading)}</span>
      <span data-testid="applied-context">{String(appliedContext)}</span>
      <span data-testid="applied-week">{String(setupCard?.weekNumber ?? '')}</span>
      <span data-testid="setup-title">{setupCard?.title ?? ''}</span>
      <span data-testid="series-number">{String(series?.number ?? '')}</span>
      <span data-testid="scheme-offer">{schemeOffer ? `Week ${schemeOffer.week}: ${schemeOffer.subtopic}` : ''}</span>
      <button data-testid="trigger-generate" onClick={() => onGenerate(0)}>
        Generate
      </button>
      <button data-testid="pick-lesson-1" onClick={() => onPickSeriesLesson?.(1)}>Pick 1</button>
      <button data-testid="use-offer" onClick={() => onUseSchemeOffer?.(schemeOffer)}>Use offer</button>
      <button data-testid="open-plan" onClick={onViewPlan}>Open plan</button>
    </div>
  ),
}))

vi.mock('../components/StudioCanvas', () => ({
  StudioCanvas: ({ generatedPlan, generationStatus, generationError, planMayBeReady, onRetry, onWriteByHand, viewMode, lessonContext, onSaveToLibrary, onSaveCopy, onStop, onViewLibrary, saveStatus, saveDirty, hasSavedCopy, planJson, onPlanChange, planDetails, onDetailsChange, documentName, footer, saveNote }) => (
    <div data-testid="studio-canvas">
      {saveNote}
      <span data-testid="canvas-status">{generationStatus}</span>
      <span data-testid="canvas-plan">{generatedPlan ?? ''}</span>
      <span data-testid="canvas-error">{planMayBeReady ? 'may be ready' : generationError ?? ''}</span>
      {onRetry && <button data-testid="canvas-retry" onClick={onRetry}>Retry</button>}
      {onWriteByHand && <button data-testid="canvas-by-hand" onClick={onWriteByHand}>By hand</button>}
      <span data-testid="canvas-view">{viewMode}</span>
      <span data-testid="canvas-stages">{planJson?.stages?.length ?? ''}</span>
      <span data-testid="canvas-subject">{lessonContext?.subject}</span>
      <span data-testid="canvas-save-status">{saveStatus}{saveDirty ? ' dirty' : ''}{hasSavedCopy ? ' kept' : ''}</span>
      <span data-testid="canvas-name">{documentName}</span>
      <span data-testid="canvas-class">{planDetails?.klass ?? ''}|{planDetails?.boys ?? ''}|{planDetails?.girls ?? ''}</span>
      <button data-testid="canvas-save" onClick={onSaveToLibrary}>Save</button>
      <button data-testid="canvas-copy" onClick={onSaveCopy}>Copy</button>
      <button data-testid="canvas-stop" onClick={onStop}>Stop</button>
      <button data-testid="canvas-library" onClick={onViewLibrary}>Library</button>
      <button data-testid="canvas-details" onClick={() => onDetailsChange({ klass: 'Grade 5A' })}>Details</button>
      {footer}
      <button data-testid="canvas-edit" onClick={() => onPlanChange({ ...planJson, lessonGoal: 'EDITED' })}>Edit</button>
    </div>
  ),
}))

vi.mock('../hooks/useAILessonCount', () => ({
  useAILessonCount: vi.fn(() => ({
    recommendation: null,
    loading: false,
    error: null,
    fetchRecommendation: vi.fn(),
  })),
}))

// The real default format options, so the stub cannot drift from the studio's
// own shape — a hand-written literal here is how these specs kept passing while
// the studio read fields the stub never had.
const { initialFormatOptions } = await import('../../../utils/lessonPlanFormat.js')

// Default stub for useStudioState — individual tests override via mockUseStudioState.mockReturnValueOnce()
vi.mock('../hooks/useStudioState', () => ({
  useStudioState: () => mockUseStudioState(),
}))

vi.mock('../../../shared/utils/renderPlanHtml', () => ({
  renderPlanHtml: vi.fn(() => '<p>rendered plan</p>'),
}))

// Auto-illustration: the default studioState below has illustrations:
// 'automatic', so handleGenerate calls generateDiagram in the background.
// Mock it to resolve a stable URL so the generate-flow tests stay deterministic.
const { mockGenerateDiagram } = vi.hoisted(() => ({
  mockGenerateDiagram: vi.fn(() => Promise.resolve({ url: 'https://img.test/x.png' })),
}))
vi.mock('../../../utils/generateDiagram', () => ({
  generateDiagram: mockGenerateDiagram,
}))

// Auto-save: a successful generation persists the plan to the library via
// saveLessonPlanGeneration. Mock it so the studio's auto-save resolves (and so
// we can assert it ran) instead of hitting the real Firestore writer.
const { mockSaveLessonPlanGeneration, mockGetGeneration, mockUpdateContent } = vi.hoisted(() => ({
  mockUpdateContent: vi.fn(() => Promise.resolve()),
  mockSaveLessonPlanGeneration: vi.fn(() => Promise.resolve('gen-id-123')),
  // Edit mode (/teacher/lesson-plans/:id/edit) fetches the saved generation;
  // resolves null by default (no edit id → never called).
  mockGetGeneration: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('../../../utils/teacherLibraryService', () => ({
  saveLessonPlanGeneration: mockSaveLessonPlanGeneration,
  getGeneration: mockGetGeneration,
  updateGenerationContent: mockUpdateContent,
}))

// The Class List lookup behind "No of pupils": no class by default.
vi.mock('../lib/loadClassCounts.js', () => ({ loadClassCounts: vi.fn(async () => null) }))

// The length gate runs for real by default; one test below makes it ask for a
// repair so the condense call's shape can be asserted.
vi.mock('../lib/lessonPlanCondense', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, runLengthGate: vi.fn(actual.runLengthGate) }
})

vi.mock('../lib/studioSystemPrompt', () => ({
  STUDIO_SYSTEM_PROMPT_CBC: 'MOCK_CBC_PROMPT',
  STUDIO_SYSTEM_PROMPT_PREVIOUS: 'MOCK_PREVIOUS_PROMPT',
  STUDIO_SYSTEM_PROMPT: 'MOCK_CBC_PROMPT',
}))

// School profile (resource level for the Teacher Settings seed) — resolves
// null by default so the identity prefill behaves as before; the settings-
// seeding tests override the resolved value.
vi.mock('../../../utils/schoolProfileService', () => ({
  getSchoolProfile: vi.fn(() => Promise.resolve(null)),
}))

// ── Default studioState stub ──────────────────────────────────────────────────
// Returns the static (non-reactive) parts of studioState. The generation-
// status fields need real React state so handleGenerate's setGenerationStatus /
// setGeneratedPlan calls actually trigger re-renders. Use makeStudioState() for
// tests that don't exercise the generate flow, and renderStudioWithGeneration()
// for tests that do.

function makeStudioState(overrides = {}) {
  return {
    curriculumMode: null,
    setCurriculumMode: vi.fn(),
    lessonDetails: {
      grade: '', subject: '', duration: '40', medium: 'English',
      term: '', week: '', date: '', time: '', teacherName: '', school: '',
    },
    setLessonDetails: vi.fn(),
    updateLessonDetail: vi.fn(),
    setLessonDetail: vi.fn(),
    resetTopicData: vi.fn(),
    topicData: { topic: '', subtopic: '', subtopicRow: null },
    updateTopic: vi.fn(),
    updateSubtopic: vi.fn(),
    setTopicField: vi.fn(),
    selectedOutcomes: [],
    setSelectedOutcomes: vi.fn(),
    toggleSelectedOutcome: vi.fn(),
    learningEnvironments: [],
    toggleLearningEnvironment: vi.fn(),
    lessonSeries: {
      seriesId: null, planningMode: 'single', totalLessons: 1,
      lessonNumber: 1, lessonFocus: '', aiSuggestedReason: '',
    },
    setLessonSeries: vi.fn(),
    setLessonSeriesField: vi.fn(),
    resetLessonSeries: vi.fn(),
    lessonBreakdown: [],
    setLessonBreakdown: vi.fn(),
    formatOptions: { ...initialFormatOptions('2'), illustrations: 'automatic' },
    updateFormatOption: vi.fn(),
    setFormatOption: vi.fn(),
    setAdvancedOption: vi.fn(),
    setSectionOption: vi.fn(),
    setFormatOptions: vi.fn(),
    // Static generation state — tests that exercise the generate flow must use
    // renderStudioWithGeneration() so these fields are backed by real useState.
    generationStatus: 'idle',
    setGenerationStatus: vi.fn(),
    generatedPlan: null,
    setGeneratedPlan: vi.fn(),
    wizardStep: 0,
    setWizardStep: vi.fn(),
    ...overrides,
  }
}

// Wrapper that gives handleGenerate real React state for generationStatus /
// generatedPlan so its setters actually trigger re-renders.
function StudioStateWrapper({ stateOverrides = {} }) {
  const [generationStatus, setGenerationStatus] = useState('idle')
  const [generatedPlan, setGeneratedPlan] = useState(null)

  mockUseStudioState.mockReturnValue(
    makeStudioState({
      ...stateOverrides,
      generationStatus,
      setGenerationStatus,
      generatedPlan,
      setGeneratedPlan,
    }),
  )
  return <LessonPlanStudio />
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderStudio(stateOverrides = {}) {
  mockUseStudioState.mockReturnValue(makeStudioState(stateOverrides))
  return render(<LessonPlanStudio />)
}

function renderStudioWithGeneration(stateOverrides = {}) {
  return render(<StudioStateWrapper stateOverrides={stateOverrides} />)
}

// The "How this works" guide opens by itself on a device's first visit. Every
// suite below is about something else and several assert on THE dialog on
// screen, so the device has already seen the guide unless a test says otherwise.
const GUIDE_KEY = studioGuideKey(LESSON_PLAN_GUIDE_ID)
beforeEach(() => {
  window.localStorage.setItem(GUIDE_KEY, STUDIO_GUIDE_SEEN)
})

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('LessonPlanStudio — rendering', () => {
  it('renders the StudioShell', () => {
    renderStudio()
    expect(screen.getByTestId('studio-shell')).toBeInTheDocument()
  })

  it('renders StudioSidebar inside the shell', () => {
    renderStudio()
    expect(screen.getByTestId('studio-sidebar')).toBeInTheDocument()
  })

  it('renders StudioCanvas inside the shell', () => {
    renderStudio()
    expect(screen.getByTestId('studio-canvas')).toBeInTheDocument()
  })

  it('passes generationStatus "idle" to canvas on mount', () => {
    renderStudio()
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('idle')
  })

  it('passes null generationError to canvas on mount', () => {
    renderStudio()
    expect(screen.getByTestId('canvas-error')).toBeEmptyDOMElement()
  })
})

describe('LessonPlanStudio — "Set up for you" applied-context flag', () => {
  const SUGGESTION = {
    grade: 'Grade 4',
    subject: 'Grade4 Math',
    subjectLabel: 'Grade4 Math',
    topic: '',
    subtopic: '',
    date: '2026-08-04',
    weekNumber: 11,
  }

  afterEach(() => {
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: null }))
  })

  const WEEK = { inTerm: true, weekNumber: 11, termNumber: 2, beginning: '2026-08-03', ending: '2026-08-07' }
  const SEEDED = {
    lessonDetails: {
      grade: 'Grade 4', subject: 'Grade4 Math', duration: '40', medium: 'English',
      term: '', week: '', date: '2026-08-04', time: '', teacherName: '', school: '',
    },
    topicData: { topic: '4.1 Sets', subtopic: '', subtopicRow: null },
  }

  it('flags appliedContext (with the week) once the suggestion actually seeds fields', async () => {
    useTeacherPlanContext.mockImplementation(() => ({
      loading: false, week: WEEK, suggestion: { ...SUGGESTION, topic: '4.1 Sets' },
    }))
    renderStudio(SEEDED)
    await waitFor(() => expect(screen.getByTestId('applied-context')).toHaveTextContent('true'))
    expect(screen.getByTestId('applied-week')).toHaveTextContent('11')
    expect(screen.getByTestId('setup-title')).toHaveTextContent('this week’s lesson')
  })

  it('does not call another topic this week’s lesson', async () => {
    useTeacherPlanContext.mockImplementation(() => ({
      loading: false, week: WEEK, suggestion: { ...SUGGESTION, topic: '4.2 Fractions' },
    }))
    renderStudio(SEEDED)
    await waitFor(() => expect(screen.getByTestId('applied-context')).toHaveTextContent('true'))
    expect(screen.getByTestId('applied-week')).toHaveTextContent('')
    expect(screen.getByTestId('setup-title').textContent).toBe('Set up for you')
  })

  // The profile and the scheme can arrive in the same moment: the scheme's
  // Mathematics topic once landed beside the profile's Science.
  function LiveForm({ setTopicField }) {
    const [curriculumMode, setCurriculumMode] = useState(null)
    const [lessonDetails, setLessonDetails] = useState(makeStudioState().lessonDetails)
    mockUseStudioState.mockReturnValue(makeStudioState({
      curriculumMode, setCurriculumMode, lessonDetails, setLessonDetails, setTopicField,
    }))
    return <LessonPlanStudio />
  }

  it.each([['Science', false], ['Grade4 Math', true]])(
    'puts the plan’s topic on the form only for its own subject (profile: %s)',
    async (subject, filled) => {
      profileSeed.seed = { curriculumMode: 'cbc', grade: 'Grade 4', subject, date: '2026-08-04' }
      useTeacherPlanContext.mockImplementation(() => PLAN)
      const PLAN = { loading: false, week: WEEK, suggestion: { ...SUGGESTION, topic: '4.1 Sets', subtopic: '4.1.1 Union' } }
      const setTopicField = vi.fn()
      try {
        render(<LiveForm setTopicField={setTopicField} />)
        await waitFor(() => expect(screen.getByTestId('applied-context')).toHaveTextContent('true'))
        await act(async () => { await new Promise((done) => setTimeout(done, 10)) })
        expect(setTopicField.mock.calls).toEqual(filled ? [['topic', '4.1 Sets'], ['subtopic', '4.1.1 Union']] : [])
      } finally {
        profileSeed.seed = null
      }
    },
  )

  it('stays false without a suggestion', () => {
    renderStudio()
    expect(screen.getByTestId('applied-context')).toHaveTextContent('false')
    expect(screen.getByTestId('applied-week')).toHaveTextContent('')
  })

  it('stays false for a Previous-curriculum teacher (the suggestion is refused, not deferred)', () => {
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: SUGGESTION }))
    renderStudio({ curriculumMode: 'previous' })
    expect(screen.getByTestId('applied-context')).toHaveTextContent('false')
    expect(screen.getByTestId('applied-week')).toHaveTextContent('')
  })

  it('stays false when every field is already filled — nothing was actually seeded', () => {
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: SUGGESTION }))
    renderStudio({
      curriculumMode: 'cbc',
      lessonDetails: {
        grade: 'Grade 3', subject: 'Grade3 Math', duration: '40', medium: 'English',
        term: '', week: '', date: '2026-08-03', time: '', teacherName: '', school: '',
      },
      topicData: { topic: '3.1 Shapes', subtopic: '3.1.1 Circles', subtopicRow: null },
    })
    expect(screen.getByTestId('applied-context')).toHaveTextContent('false')
  })
})

describe('LessonPlanStudio — mount stability (render-loop regression)', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('mounts without throwing "Maximum update depth exceeded"', () => {
    // The production crash surfaced as a render loop on mount. A clean mount is
    // the regression assertion — a loop throws here.
    expect(() => renderStudio()).not.toThrow()
    expect(screen.getByTestId('studio-shell')).toBeInTheDocument()
  })

  it('mounts cleanly under React.StrictMode (double-invoked effects)', async () => {
    mockUseStudioState.mockReturnValue(makeStudioState())
    let renderResult
    expect(() => {
      renderResult = render(
        <StrictMode>
          <LessonPlanStudio />
        </StrictMode>,
      )
    }).not.toThrow()
    // Let effects/microtasks settle; a self-perpetuating effect would blow up here.
    await act(async () => { await Promise.resolve() })
    expect(renderResult.getByTestId('studio-shell')).toBeInTheDocument()
  })
})

describe('LessonPlanStudio — isValid', () => {
  it('passes isValid=false when no fields are filled', () => {
    renderStudio()
    expect(screen.getByTestId('is-valid')).toHaveTextContent('false')
  })

  it('passes curriculumMode null on mount', () => {
    renderStudio()
    expect(screen.getByTestId('curriculum-mode')).toHaveTextContent('null')
  })
})

describe('LessonPlanStudio — aiState', () => {
  it('passes aiState.loading=false from useAILessonCount on mount', () => {
    renderStudio()
    expect(screen.getByTestId('ai-loading')).toHaveTextContent('false')
  })
})

describe('LessonPlanStudio — generate flow (error path)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets generationStatus to "error" and shows the error message when the callable throws', async () => {
    innerCallable.mockRejectedValue(new Error('Network timeout'))

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('error')
    })
    expect(screen.getByTestId('canvas-error')).toHaveTextContent('Network timeout')
  })

  const lost = () => Object.assign(new Error('internal'), { code: 'functions/internal' })
  const answer = { data: { text: '{"topic":"Test","stages":[]}' } }

  it('after a lost connection, asks again by itself when the internet is back', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      innerCallable.mockRejectedValueOnce(lost()).mockResolvedValue(answer)
      renderStudioWithGeneration()
      const listen = vi.spyOn(window, 'addEventListener')
      fireEvent.click(screen.getByTestId('trigger-generate'))
      await waitFor(() => expect(screen.getByTestId('canvas-error')).toHaveTextContent('may be ready'))
      expect(innerCallable).toHaveBeenCalledTimes(1)
      // The message is on the page a moment before the effect that listens runs.
      await waitFor(() => expect(listen).toHaveBeenCalledWith('online', expect.any(Function)))
      listen.mockRestore()
      act(() => { window.dispatchEvent(new Event('online')) })
      await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('done'))
      expect(innerCallable).toHaveBeenCalledTimes(2)
    } finally { onLine.mockRestore() }
  })

  it('while the AI is paused, opens an empty plan to write, saves it, and asks no AI', async () => {
    innerCallable.mockRejectedValueOnce(Object.assign(new Error('The AI is resting until 1 January.'), {
      code: 'functions/resource-exhausted', details: { reason: 'monthly_budget_exhausted' },
    }))
    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(screen.getByTestId('canvas-error')).toHaveTextContent('resting until'))
    fireEvent.click(screen.getByTestId('canvas-by-hand'))
    await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('done'))
    expect(screen.getByTestId('canvas-view')).toHaveTextContent('edit')
    expect(Number(screen.getByTestId('canvas-stages').textContent)).toBeGreaterThan(2)
    expect(screen.getByTestId('canvas-error')).toBeEmptyDOMElement()
    expect(innerCallable).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1))
  })

  it('checks a lost plan even when the month is used up: it was already counted', async () => {
    const { useGenerationGate } = await import('../../../hooks/useGenerationGate')
    innerCallable.mockRejectedValueOnce(lost()).mockResolvedValue(answer)
    const ensureCanGenerate = vi.fn(() => true)
    vi.mocked(useGenerationGate).mockReturnValue({ ensureCanGenerate, usage: null })
    try {
      renderStudioWithGeneration()
      fireEvent.click(screen.getByTestId('trigger-generate'))
      await waitFor(() => expect(screen.getByTestId('canvas-error')).toHaveTextContent('may be ready'))
      ensureCanGenerate.mockReturnValue(false)
      fireEvent.click(screen.getByTestId('canvas-retry'))
      await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('done'))
      expect(innerCallable).toHaveBeenCalledTimes(2)
    } finally { vi.mocked(useGenerationGate).mockReturnValue({ ensureCanGenerate: vi.fn(() => true), usage: null }) }
  })
})

describe('LessonPlanStudio — quota gate (payment)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Restore the "allowed" gate so the false-gate override never leaks into
  // other tests (vi.clearAllMocks keeps mockReturnValue overrides).
  afterEach(async () => {
    const { useGenerationGate } = await import('../../../hooks/useGenerationGate')
    vi.mocked(useGenerationGate).mockReturnValue({ ensureCanGenerate: vi.fn(() => true), usage: null })
  })

  it('does not start generation or call the backend when the quota gate blocks', async () => {
    const { useGenerationGate } = await import('../../../hooks/useGenerationGate')
    // Out of quota: ensureCanGenerate returns false (and would have opened the
    // upgrade paywall). The studio must stay idle and never hit the callable.
    vi.mocked(useGenerationGate).mockReturnValue({
      ensureCanGenerate: vi.fn(() => false),
      usage: null,
    })

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    expect(screen.getByTestId('canvas-status')).toHaveTextContent('idle')
    expect(innerCallable).not.toHaveBeenCalled()
  })
})

describe('LessonPlanStudio — generate flow (success path)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sets generationStatus to "done" and passes rendered HTML to canvas', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')

    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderPlanHtml.mockReturnValue('<p>rendered plan</p>')

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })
    expect(screen.getByTestId('canvas-plan')).toHaveTextContent('rendered plan')
  })

  it('auto-saves the generated plan to the library (no manual Save needed)', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    mockSaveLessonPlanGeneration.mockClear()
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderPlanHtml.mockReturnValue('<p>rendered plan</p>')

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    // A successful generation persists to the library on its own — this is what
    // makes the plan show up under Library → Lesson Plans (and feeds the
    // Template Bank trigger, which only fires on saved `lesson_plan` docs).
    await waitFor(() => {
      expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1)
    })
    const arg = mockSaveLessonPlanGeneration.mock.calls[0][0]
    expect(arg.uid).toBe('test-uid-123')
    expect(arg.planJson).toBeTruthy()
    expect(arg.classification.libraryType).toBe(LIBRARY_TYPES.LESSON_PLANS)
  })

  it('links the saved copy to the lesson memory, and clears the link when the save failed', async () => {
    const { saveLessonPlanMemory } = await import('../../../utils/lessonMemoryService')
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"Test","stages":[]}' } })
    const first = renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(saveLessonPlanMemory).toHaveBeenCalledTimes(1))
    expect(saveLessonPlanMemory.mock.calls[0][0].generationId).toBe('gen-id-123')
    first.unmount()

    mockSaveLessonPlanGeneration.mockRejectedValueOnce(new Error('offline'))
    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(saveLessonPlanMemory).toHaveBeenCalledTimes(2))
    expect(saveLessonPlanMemory.mock.calls[1][0].generationId).toBeNull()
  })

  it('says why nothing is happening when a stopped plan is still being written', async () => {
    aiLock.held = true
    try {
      renderStudioWithGeneration()
      fireEvent.click(screen.getByTestId('trigger-generate'))
      await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('error'))
      expect(screen.getByTestId('canvas-error')).toHaveTextContent(/still being written/i)
    } finally {
      aiLock.held = false
    }
  })

  it('keeps an edit made while the picture was being drawn', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    let finish
    mockGenerateDiagram.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderStudioWithGeneration({
      formatOptions: { ...initialFormatOptions(), illustrations: 'automatic' },
      topicData: { topic: 'Plants', subtopic: 'Leaves', subtopicRow: null },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(mockGenerateDiagram).toHaveBeenCalled())
    fireEvent.click(screen.getByTestId('canvas-edit'))
    await act(async () => { finish({ url: 'https://img.test/late.png' }) })
    const drawn = renderPlanHtml.mock.calls.at(-1)[0]
    expect(drawn.lessonGoal).toBe('EDITED')
    expect(drawn.diagrams.map((d) => d.url)).toEqual(['https://img.test/late.png'])
  })

  it('sets generationStatus to "loading" immediately after clicking generate', async () => {
    // Never resolves so we can observe the transient loading state
    innerCallable.mockReturnValue(new Promise(() => {}))

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('loading')
    })
  })
})

describe('LessonPlanStudio — length gate condense call', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shortens the plan with a light condense call tied to the plan it just made', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    const { runLengthGate } = await import('../lib/lessonPlanCondense')
    runLengthGate.mockImplementationOnce(async (plan, _format, callModel) => {
      await callModel('CONDENSE PROMPT')
      return { plan, repaired: false, measured: { over: [] }, error: null }
    })
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderPlanHtml.mockReturnValue('<p>rendered plan</p>')

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })
    // Regression: the repair used to re-send a full plan request (its own
    // system prompt and a fresh key), which the server charged as a second
    // lesson plan and grounded all over again.
    expect(innerCallable).toHaveBeenCalledTimes(2)
    const repairArg = innerCallable.mock.calls[1][0]
    expect(repairArg).toEqual({
      mode: 'condense',
      parentIdempotencyKey: '11111111-1111-4111-8111-111111111111',
      userPrompt: 'CONDENSE PROMPT',
    })
    expect(repairArg.systemPrompt).toBeUndefined()
  })
})

describe('LessonPlanStudio — plan already being written (Safari retry)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps asking with the same key until the plan arrives, instead of a stuck spinner', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    innerCallable
      .mockResolvedValueOnce({ data: { status: 'processing', operationId: 'k' } })
      .mockResolvedValue({ data: { text: '{"topic":"Test","stages":[]}', resumed: true } })
    renderPlanHtml.mockReturnValue('<p>rendered plan</p>')

    renderStudioWithGeneration()
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await vi.advanceTimersByTimeAsync(10_000)
    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })
    expect(innerCallable.mock.calls[1][0].idempotencyKey).toBe('11111111-1111-4111-8111-111111111111')
  })
})

describe('LessonPlanStudio — auto-illustration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls generateDiagram after a successful generation when illustrations are automatic', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Photosynthesis","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      topicData: { topic: 'Photosynthesis', subtopic: 'Light reactions', subtopicRow: null },
      lessonDetails: {
        grade: 'G5', subject: 'Science', duration: '40', medium: 'English',
        term: '', week: '', date: '', time: '', teacherName: '', school: '',
      },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })
    await waitFor(() => {
      expect(mockGenerateDiagram).toHaveBeenCalledTimes(1)
    })
    // The diagram prompt is derived from the lesson topic/subtopic.
    expect(mockGenerateDiagram.mock.calls[0][0].prompt).toMatch(/Photosynthesis/)
  })

  it('does NOT call generateDiagram when illustrations is "none"', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      topicData: { topic: 'Test', subtopic: 'Sub', subtopicRow: null },
      formatOptions: { ...initialFormatOptions('2'), illustrations: 'none' },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })
    expect(mockGenerateDiagram).not.toHaveBeenCalled()
  })
})

describe('LessonPlanStudio — CurriculumContext', () => {
  it('renders without crashing (context provider is mounted)', () => {
    expect(() => renderStudio()).not.toThrow()
  })
})

// ── Curriculum-aware system prompt selection ──────────────────────────────────

describe('LessonPlanStudio — system prompt selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('passes STUDIO_SYSTEM_PROMPT_CBC when curriculumMode is "cbc"', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({ curriculumMode: 'cbc' })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const callArg = innerCallable.mock.calls[0][0]
    expect(callArg.systemPrompt).toBe('MOCK_CBC_PROMPT')
  })

  it('passes STUDIO_SYSTEM_PROMPT_PREVIOUS when curriculumMode is "previous"', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'previous',
      selectedOutcomes: ['Identify parts of a plant.'],
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const callArg = innerCallable.mock.calls[0][0]
    expect(callArg.systemPrompt).toBe('MOCK_PREVIOUS_PROMPT')
  })

  it('defaults to STUDIO_SYSTEM_PROMPT_CBC when curriculumMode is null', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({ curriculumMode: null })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const callArg = innerCallable.mock.calls[0][0]
    expect(callArg.systemPrompt).toBe('MOCK_CBC_PROMPT')
  })
})

// ── CBC user prompt includes <cbc_context> ────────────────────────────────────

describe('LessonPlanStudio — CBC user prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('includes <cbc_context> block in the user prompt when subtopicRow has data', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      topicData: {
        topic: 'The Environment',
        subtopic: 'Environmental Management',
        subtopicRow: {
          specificCompetence: '4.3.1.1 Manage natural resources',
          learningActivities: ['Sort litter', 'Observe a pond'],
          expectedStandard: 'Natural resources managed correctly.',
        },
      },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toContain('<cbc_context>')
    expect(userPrompt).toContain('4.3.1.1 Manage natural resources')
    expect(userPrompt).toContain('Sort litter | Observe a pond')
    expect(userPrompt).toContain('Natural resources managed correctly.')
    expect(userPrompt).toContain('</cbc_context>')
  })

  it('does not include <previous_context> in CBC mode', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      topicData: {
        topic: 'The Environment',
        subtopic: 'Environmental Management',
        subtopicRow: {
          specificCompetence: '4.3.1.1 Manage natural resources',
          learningActivities: [],
          expectedStandard: '',
        },
      },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).not.toContain('<previous_context>')
  })
})

// ── Writing style sent with a page limit ──────────────────────────────────────
// A plan with a page limit is point form. A draft or a remembered preference
// from before the form stopped offering other styles there can still carry
// "Simple" beside "2 pages"; the prompt must not send both instructions.

describe('LessonPlanStudio — writing style in user prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"Test","stages":[]}' } })
  })

  async function generate(formatOptions) {
    renderStudioWithGeneration({ curriculumMode: 'cbc', formatOptions })
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => { expect(innerCallable).toHaveBeenCalled() })
    return innerCallable.mock.calls[0][0].userPrompt
  }

  it('sends point form for a page-limited plan whatever style an older draft carries', async () => {
    const userPrompt = await generate({ ...initialFormatOptions('2'), writingStyle: 'simple' })
    expect(userPrompt).toContain('- Writing style: Point form')
    expect(userPrompt).not.toContain('- Writing style: Simple')
    expect(userPrompt).toContain('PAGE BUDGET')
  })

  it('keeps the teacher\'s own style when there is no page limit', async () => {
    const userPrompt = await generate({ ...initialFormatOptions('none'), writingStyle: 'professional' })
    expect(userPrompt).toContain('- Writing style: Professional')
    expect(userPrompt).not.toContain('PAGE BUDGET')
  })
})

// ── Class exercise flows into the user prompt ─────────────────────────────────

describe('LessonPlanStudio — class exercise in user prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"Test","stages":[]}' } })
  })

  async function generate(stateOverrides) {
    renderStudioWithGeneration(stateOverrides)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => { expect(innerCallable).toHaveBeenCalled() })
    return innerCallable.mock.calls[0][0].userPrompt
  }

  const withExercise = (classExercise) => ({
    formatOptions: { ...initialFormatOptions('2'), illustrations: 'automatic', classExercise },
  })

  it('OBC: asks for an extra CLASS EXERCISE stage and fences the teacher\'s own questions', async () => {
    const userPrompt = await generate({
      curriculumMode: 'previous',
      selectedOutcomes: ['11.5.1.3 Distinguish gender roles from sex roles.'],
      ...withExercise({ include: true, details: '1. Define gender roles.\n2. Give two examples.' }),
    })
    expect(userPrompt).toContain('"CLASS EXERCISE"')
    expect(userPrompt).toContain('between DEVELOPMENT and CONCLUSION')
    expect(userPrompt).toContain('<class_exercise>\n1. Define gender roles.\n2. Give two examples.\n</class_exercise>')
    expect(userPrompt).toContain('Introduction → Development → Class Exercise → Conclusion → Homework')
  })

  it('OBC: leaves the prompt exactly as before when no exercise is requested', async () => {
    const userPrompt = await generate({
      curriculumMode: 'previous',
      selectedOutcomes: ['11.5.1.3 Distinguish gender roles from sex roles.'],
    })
    expect(userPrompt).not.toContain('CLASS EXERCISE')
    expect(userPrompt).not.toContain('<class_exercise>')
    expect(userPrompt).toContain('Introduction → Development → Conclusion → Homework')
  })

  it('CBC: points at the existing EXERCISE / ASSESSMENT stage, never a new one', async () => {
    const userPrompt = await generate({
      curriculumMode: 'cbc',
      ...withExercise({ include: true, details: '' }),
    })
    expect(userPrompt).toContain('EXERCISE / ASSESSMENT stage')
    expect(userPrompt).not.toContain('"CLASS EXERCISE"')
    expect(userPrompt).toContain('about 5 questions')
  })

  it('an unticked box ignores whatever details are left in the draft', async () => {
    const userPrompt = await generate({
      curriculumMode: 'previous',
      ...withExercise({ include: false, details: 'leftover from an earlier edit' }),
    })
    expect(userPrompt).not.toContain('leftover from an earlier edit')
  })
})

// ── School resources flow into the user prompt ────────────────────────────────

describe('LessonPlanStudio — school resources in user prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('defaults to the BASIC resources line when lessonDetails has no resources', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({ curriculumMode: 'cbc' })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toContain('School resources: BASIC')
    expect(userPrompt).not.toContain('LOW-RESOURCE RURAL SCHOOL')
  })

  it('adds the hard low-resource constraint when the rural level is selected', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      lessonDetails: {
        grade: 'Grade 4', subject: 'Science', duration: '40', medium: 'English',
        term: '', week: '', date: '', time: '', teacherName: '', school: '',
        resources: 'low',
      },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toContain('LOW-RESOURCE RURAL SCHOOL')
    expect(userPrompt).toContain('HARD CONSTRAINT')
    expect(userPrompt).toContain('Do NOT include any activity that needs printing')
  })
})

// ── Previous Curriculum user prompt includes <previous_context> ───────────────

describe('LessonPlanStudio — Previous Curriculum user prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('includes <previous_context> block with numbered outcomes', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'previous',
      selectedOutcomes: ['Name three types of soil.', 'Describe how soil is formed.'],
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toContain('<previous_context>')
    expect(userPrompt).toContain('1. Name three types of soil.')
    expect(userPrompt).toContain('2. Describe how soil is formed.')
    expect(userPrompt).toContain('</previous_context>')
  })

  it('does not include <cbc_context> in previous mode', async () => {
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      curriculumMode: 'previous',
      selectedOutcomes: ['Name three types of soil.'],
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(innerCallable).toHaveBeenCalled()
    })
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).not.toContain('<cbc_context>')
  })
})

// ── Task 15: useLessonSeries wiring ──────────────────────────────────────────

describe('LessonPlanStudio — useLessonSeries wiring', () => {
  it('calls useLessonSeries with uid from useAuth and seriesId from studioState', async () => {
    const { useLessonSeries } = await import('../hooks/useLessonSeries')
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: { uid: 'user-abc' } })

    renderStudio({
      lessonSeries: { seriesId: 'series-xyz', planningMode: 'single', totalLessons: 1 },
    })

    expect(useLessonSeries).toHaveBeenCalledWith('user-abc', 'series-xyz')
  })

  it('calls useLessonSeries with null uid when not signed in', async () => {
    const { useLessonSeries } = await import('../hooks/useLessonSeries')
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: null })

    renderStudio()

    expect(useLessonSeries).toHaveBeenCalledWith(null, null)
  })
})

// ── Task 15: Firestore series writes on successful generation ─────────────────

describe('LessonPlanStudio: the class a plan is filed under', () => {
  it('is the class on the form, not the teacher’s usual class', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    renderPlanHtml.mockReset()
    renderPlanHtml.mockReturnValue('<p>plan</p>')
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"Test","stages":[]}' } })
    profileSeed.assignment = {
      id: 'a-4a', grade: 'G4', subject: 'mathematics', className: '4A', curriculumType: 'cbc', isActive: true,
    }
    try {
      renderStudioWithGeneration({
        curriculumMode: 'previous',
        lessonSeries: { seriesId: null, planningMode: 'single', totalLessons: 1 },
        lessonDetails: { grade: 'Grade 7', subject: 'Integrated Science Syllabus (Grades 1-7)', duration: '40', medium: 'English', term: '', week: '', date: '2026-05-20', time: '', teacherName: '', school: '' },
        topicData: { topic: 'Environment', subtopic: 'Resources', subtopicRow: null },
      })
      fireEvent.click(screen.getByTestId('trigger-generate'))
      await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('done'))
      const planned = renderPlanHtml.mock.calls.map(([, meta]) => meta?.planned).find(Boolean)
      expect(planned).toMatchObject({
        grade: 'G7', subject: 'integrated_science', curriculumType: 'previous',
        className: '', assignmentId: '', plannedDate: '2026-05-20',
      })
    } finally {
      profileSeed.assignment = null
    }
  })
})

describe('LessonPlanStudio — Firestore series writes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSetDoc.mockResolvedValue(undefined)
  })

  it('writes series root doc and lesson doc to Firestore after successful series generation', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: { uid: 'uid-writer' } })

    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderPlanHtml.mockReturnValue('<p>plan</p>')

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      lessonSeries: { seriesId: 'series-001', planningMode: 'series', totalLessons: 3 },
      lessonBreakdown: [
        { lessonNumber: 1, focus: 'Intro', coveredContent: [] },
        { lessonNumber: 2, focus: 'Dev', coveredContent: [] },
      ],
      lessonDetails: { grade: 'Grade 4', subject: 'Science', duration: '40', medium: 'English', term: '', week: '', date: '', time: '', teacherName: '', school: '' },
      topicData: { topic: 'Environment', subtopic: 'Resources', subtopicRow: null },
    })

    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(mockSetDoc).toHaveBeenCalledTimes(1)
    })

    // Only call: lesson progress doc at lessonSeries/{uid}/{seriesId}/{lessonNumber}
    const [, lessonData] = mockSetDoc.mock.calls[0]
    expect(lessonData).toMatchObject({ lessonNumber: 1, status: 'completed' })
  })

  it('keeps the generated plan (status "done") when the series progress write is denied', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: { uid: 'uid-writer' } })

    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })
    renderPlanHtml.mockReturnValue('<p>plan</p>')
    // Simulate a Firestore PERMISSION_DENIED on the progress write.
    mockSetDoc.mockRejectedValueOnce(new Error('Missing or insufficient permissions.'))

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      lessonSeries: { seriesId: 'series-001', planningMode: 'series', totalLessons: 3 },
      lessonBreakdown: [{ lessonNumber: 1, focus: 'Intro', coveredContent: [] }],
      lessonDetails: { grade: 'Grade 4', subject: 'Science', duration: '40', medium: 'English', term: '', week: '', date: '', time: '', teacherName: '', school: '' },
      topicData: { topic: 'Environment', subtopic: 'Resources', subtopicRow: null },
    })

    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(mockSetDoc).toHaveBeenCalledTimes(1)
    })
    // The write failed, but the canvas must stay on the rendered plan, not flip
    // to the error state and hide it.
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    expect(screen.getByTestId('canvas-error')).toBeEmptyDOMElement()
  })

  it('does NOT write to Firestore when planningMode is "single"', async () => {
    const { renderPlanHtml } = await import('../../../shared/utils/renderPlanHtml')
    renderPlanHtml.mockReturnValue('<p>plan</p>')
    innerCallable.mockResolvedValue({
      data: { text: '{"topic":"Test","stages":[]}' },
    })

    renderStudioWithGeneration({
      lessonSeries: { seriesId: null, planningMode: 'single', totalLessons: 1 },
    })

    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => {
      expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    })

    expect(mockSetDoc).not.toHaveBeenCalled()
  })
})

// ── Series: the button makes the first lesson with no plan ────────────────────

describe('LessonPlanStudio — which lesson of a series is made', () => {
  const SERIES = {
    curriculumMode: 'cbc',
    lessonSeries: { seriesId: 'series-abc', planningMode: 'series', totalLessons: 3 },
    lessonDetails: {
      grade: 'Grade 5', subject: 'Science', duration: '40', medium: 'English',
      term: '', week: '', date: '', time: '', teacherName: '', school: '',
    },
    topicData: { topic: 'Plants', subtopic: 'Roots', subtopicRow: null },
    lessonBreakdown: [
      { lessonNumber: 1, focus: 'FOCUS-ONE', coveredContent: [] },
      { lessonNumber: 2, focus: 'FOCUS-TWO', coveredContent: [] },
      { lessonNumber: 3, focus: 'FOCUS-THREE', coveredContent: [] },
    ],
  }
  let useLessonSeries
  const completed = (completedLessons) => useLessonSeries.mockReturnValue({
    completedCount: completedLessons.length, completedLessons, seriesLoading: false, seriesError: null,
  })
  beforeEach(async () => {
    vi.clearAllMocks()
    ;({ useLessonSeries } = await import('../hooks/useLessonSeries'))
    innerCallable.mockReturnValue(new Promise(() => {})) // stays "being written"
  })
  afterEach(() => completed([]))

  it('says the lesson on the button and sends that lesson’s own focus', async () => {
    completed(['1'])
    renderStudioWithGeneration(SERIES)
    expect(screen.getByTestId('generate-label')).toHaveTextContent('Make Lesson 2 of 3')
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    const sent = JSON.stringify(innerCallable.mock.calls[0][0])
    expect(sent).toContain('FOCUS-TWO')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('makes the lesson the teacher picked', async () => {
    completed(['1'])
    renderStudioWithGeneration(SERIES)
    fireEvent.click(screen.getByTestId('pick-lesson-1'))
    expect(screen.getByTestId('generate-label')).toHaveTextContent('Make Lesson 1 of 3')
  })

  it('asks which one to make again when every lesson has a plan', async () => {
    completed(['1', '2', '3'])
    renderStudioWithGeneration(SERIES)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    expect(innerCallable).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /lesson 3/i }))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    expect(JSON.stringify(innerCallable.mock.calls[0][0])).toContain('FOCUS-THREE')
  })
})

// ── The lesson named in the address ───────────────────────────────────────────

describe('LessonPlanStudio — opened with a lesson in the address', () => {
  const TOPICS = [{ label: '5.2 FRACTIONS', subtopics: ['5.2.1 Equivalent Fractions'] }]
  let useLocation
  beforeEach(async () => {
    vi.clearAllMocks()
    ;({ useLocation } = await import('react-router-dom'))
    vi.mocked(useLocation).mockReturnValue({
      search: '?grade=5&subject=mathematics&topic=Fractions&subtopic=Equivalent%20Fractions&curriculum=cbc',
    })
    curriculumData.getSubjectsForGrade.mockResolvedValue(['Mathematics'])
    curriculumData.getTopicsForSubject.mockResolvedValue(TOPICS)
  })
  afterEach(() => {
    vi.mocked(useLocation).mockReturnValue({ search: '' })
    curriculumData.getSubjectsForGrade.mockResolvedValue([])
    curriculumData.getTopicsForSubject.mockResolvedValue([])
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: null }))
  })

  it('fills the form with it and opens the Topic step', async () => {
    const setLessonDetails = vi.fn()
    const setTopicData = vi.fn()
    const setWizardStep = vi.fn()
    renderStudio({ setLessonDetails, setTopicData, setWizardStep })
    await waitFor(() => expect(setTopicData).toHaveBeenCalledWith({
      topic: '5.2 FRACTIONS', subtopic: '5.2.1 Equivalent Fractions', subtopicRow: null,
    }))
    const details = setLessonDetails.mock.calls.map(([fn]) => (typeof fn === 'function' ? fn({}) : fn))
    expect(details).toContainEqual(expect.objectContaining({ grade: 'Grade 5', subject: 'Mathematics' }))
    expect(setWizardStep).toHaveBeenCalledWith(1)
  })

  it('leaves a lesson that is already on the form alone', async () => {
    const setTopicData = vi.fn()
    renderStudio({ setTopicData, topicData: { topic: 'Typed', subtopic: '', subtopicRow: null } })
    await act(async () => { await new Promise((done) => setTimeout(done, 20)) })
    expect(setTopicData).not.toHaveBeenCalled()
  })
})

// ── The next lesson of the scheme ─────────────────────────────────────────────

describe('LessonPlanStudio — next in the scheme', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    curriculumData.getTopicsForSubject.mockResolvedValue([{ label: 'Plants', subtopics: ['Roots', 'Leaves'] }])
    useTeacherPlanContext.mockImplementation(() => ({
      loading: false,
      suggestion: null,
      week: { inTerm: true, weekNumber: 3, termNumber: 1, beginning: '2027-01-25', ending: '2027-01-29' },
      schemes: [{
        id: 's', grade: 'G5', subject: 'Science', curriculumMode: 'cbc',
        weeks: [{ week: 3, topic: 'Plants', subtopic: 'Leaves' }],
      }],
    }))
  })
  afterEach(() => {
    curriculumData.getTopicsForSubject.mockResolvedValue([])
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: null }))
  })

  it('offers it, and puts it on the form only when asked', async () => {
    const setTopicField = vi.fn()
    renderStudio({
      curriculumMode: 'cbc',
      setTopicField,
      lessonDetails: {
        grade: 'Grade 5', subject: 'Science', duration: '40', medium: 'English',
        term: '', week: '', date: '2027-01-26', time: '', teacherName: '', school: '',
      },
    })
    await waitFor(() => expect(screen.getByTestId('scheme-offer')).toHaveTextContent('Week 3: Leaves'))
    expect(setTopicField).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('use-offer'))
    expect(setTopicField).toHaveBeenCalledWith('topic', 'Plants')
    expect(setTopicField).toHaveBeenCalledWith('subtopic', 'Leaves')
  })
})

// ── After the plan is written ─────────────────────────────────────────────────

describe('LessonPlanStudio — the plan after it is written', () => {
  const FORM = {
    curriculumMode: 'cbc',
    lessonDetails: {
      grade: 'Grade 5', subject: 'Science', duration: '40', medium: 'English',
      term: '', week: '', date: '2027-01-26', time: '', teacherName: '', school: '',
    },
    topicData: { topic: 'Plants', subtopic: 'Roots', subtopicRow: null },
  }
  const REPLY = { data: { text: '{"topic":"Test","stages":[]}' } }
  let navigate
  beforeEach(async () => {
    vi.clearAllMocks()
    mockSaveLessonPlanGeneration.mockResolvedValue('gen-id-123')
    navigate = vi.fn()
    vi.mocked((await import('react-router-dom')).useNavigate).mockReturnValue(navigate)
  })

  it('gives the saved plan its own address, so a refresh opens it again', async () => {
    innerCallable.mockResolvedValue(REPLY)
    renderStudioWithGeneration(FORM)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/teacher/lesson-plans/gen-id-123/edit', { replace: true }))
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    expect(screen.getByTestId('canvas-name')).toHaveTextContent('Grade 5 Science Lesson Plan - Roots 26 Jan 2027')
  })

  it('"Stop waiting" keeps the plan: it is saved, and the canvas is left alone', async () => {
    let answer
    innerCallable.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    renderStudioWithGeneration(FORM)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('loading'))
    fireEvent.click(screen.getByTestId('canvas-stop'))
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('idle')
    expect(screen.getByTestId('run-notice')).toHaveTextContent('We’ll keep writing it')

    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    await act(async () => { answer(REPLY) })
    await waitFor(() => expect(screen.getByTestId('run-notice')).toHaveTextContent('The plan was finished and is in My Library'))
    expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('idle')
    expect(navigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    expect(navigate).toHaveBeenCalledWith('/teacher/lesson-plans/gen-id-123/edit')
  })

  it('pressing the button again after "Stop waiting" goes back to the same plan, with no second request', async () => {
    let answer
    innerCallable.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    renderStudioWithGeneration(FORM)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByTestId('canvas-stop'))
    fireEvent.click(screen.getByTestId('trigger-generate'))
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('loading')
    await act(async () => { answer(REPLY) })
    await waitFor(() => expect(screen.getByTestId('canvas-status')).toHaveTextContent('done'))
    expect(innerCallable).toHaveBeenCalledTimes(1)
    expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1)
  })

  it('a stopped plan whose save failed can still be shown', async () => {
    let answer
    innerCallable.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    mockSaveLessonPlanGeneration.mockRejectedValueOnce(new Error('offline'))
    renderStudioWithGeneration(FORM)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByTestId('canvas-stop'))
    await act(async () => { answer(REPLY) })
    fireEvent.click(await screen.findByRole('button', { name: 'Show the plan' }))
    expect(screen.getByTestId('canvas-status')).toHaveTextContent('done')
    await waitFor(() => expect(screen.getByTestId('canvas-save-status')).toHaveTextContent('error'))
  })

  it('puts the class’s boys and girls on the plan', async () => {
    const { loadClassCounts } = await import('../lib/loadClassCounts.js')
    vi.mocked(loadClassCounts).mockResolvedValueOnce({ boys: 21, girls: 19 })
    innerCallable.mockResolvedValue(REPLY)
    renderStudioWithGeneration(FORM)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1))
    expect(mockSaveLessonPlanGeneration.mock.calls[0][0].meta).toMatchObject({ boys: 21, girls: 19 })
  })

  it('an edit, and a changed detail, go into the same saved plan', async () => {
    innerCallable.mockResolvedValue(REPLY)
    renderStudioWithGeneration({ ...FORM, formatOptions: { ...initialFormatOptions(), illustrations: 'none' } })
    fireEvent.click(screen.getByTestId('trigger-generate'))
    await waitFor(() => expect(screen.getByTestId('canvas-save-status').textContent).toBe('saved kept'))
    fireEvent.click(screen.getByTestId('canvas-edit'))
    fireEvent.click(screen.getByTestId('canvas-details'))
    expect(screen.getByTestId('canvas-save-status')).toHaveTextContent('dirty')
    fireEvent.click(screen.getByTestId('canvas-save'))
    await waitFor(() => expect(mockUpdateContent).toHaveBeenCalledTimes(1))
    const [id, content] = mockUpdateContent.mock.calls[0]
    expect(id).toBe('gen-id-123')
    expect(content.data.lessonGoal).toBe('EDITED')
    expect(content.meta.klass).toBe('Grade 5A')
    expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1)
  })
})

// ── Control wiring audit: single lesson focus, local language ─────────────────

describe('LessonPlanStudio — single-lesson focus wiring', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('includes the single-lesson Lesson Focus in the user prompt', async () => {
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })

    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      topicData: { topic: 'Water', subtopic: 'Rivers', subtopicRow: null },
      lessonSeries: {
        seriesId: null, planningMode: 'single', totalLessons: 1,
        lessonNumber: 1, lessonFocus: 'Identifying local rivers', aiSuggestedReason: '',
      },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => expect(innerCallable).toHaveBeenCalled())
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toContain('Focus for THIS lesson: Identifying local rivers')
  })
})

describe('LessonPlanStudio — local language wiring', () => {
  beforeEach(() => { vi.clearAllMocks() })

  function withLocalLanguage(medium, localLanguage) {
    return {
      curriculumMode: 'cbc',
      topicData: { topic: 'Water', subtopic: 'Rivers', subtopicRow: null },
      lessonDetails: {
        grade: 'G5', subject: 'Science', duration: '40', medium,
        term: '', week: '', date: '', time: '', teacherName: '', school: '',
      },
      formatOptions: {
        ...initialFormatOptions('2'),
        illustrations: 'none',
        advanced: { ...initialFormatOptions('2').advanced, localLanguage },
      },
    }
  }

  it('adds a local-language directive when the toggle is on and medium is a local language', async () => {
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })
    renderStudioWithGeneration(withLocalLanguage('Bemba', true))
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => expect(innerCallable).toHaveBeenCalled())
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toMatch(/Write the lesson plan content .* in Bemba/)
  })

  it('does NOT add the directive when the toggle is off', async () => {
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })
    renderStudioWithGeneration(withLocalLanguage('Bemba', false))
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => expect(innerCallable).toHaveBeenCalled())
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).not.toMatch(/Write the lesson plan content .* in Bemba/)
  })

  it('does NOT add the directive when medium is English even if toggle is on', async () => {
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })
    renderStudioWithGeneration(withLocalLanguage('English', true))
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => expect(innerCallable).toHaveBeenCalled())
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).not.toMatch(/local language of instruction/)
  })
})

// ── Today's date is filled in on a new plan ───────────────────────────────────
// The date is required, and used to start empty on every plan. It now starts
// on today, as a stand-in the two suggestions (Teaching Profile, weekly
// forecast) may still replace — they know the timetable; today is the fallback.

describe('LessonPlanStudio — today\'s date filled in', () => {
  beforeEach(() => { vi.clearAllMocks() })
  afterEach(() => {
    useTeacherPlanContext.mockImplementation(() => ({ loading: false, suggestion: null }))
  })

  function todayIso() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  const BLANK_DETAILS = {
    grade: '', subject: '', duration: '40', medium: 'English',
    term: '', week: '', date: '', time: '', teacherName: '', school: '',
  }

  // lessonDetails needs real React state here, so the filled-in date comes
  // back round to the studio the way it does in the app.
  function DateStateWrapper({ initialDate = '' }) {
    const [lessonDetails, setDetails] = useState({ ...BLANK_DETAILS, date: initialDate })
    mockUseStudioState.mockReturnValue(
      makeStudioState({
        lessonDetails,
        setLessonDetail: (field, value) => setDetails((prev) => ({ ...prev, [field]: value })),
        setLessonDetails: (next) => setDetails(next),
      }),
    )
    return (
      <>
        <span data-testid="state-date">{lessonDetails.date}</span>
        <LessonPlanStudio />
      </>
    )
  }

  it('fills today in on a blank plan and says so under the field', async () => {
    render(<DateStateWrapper />)
    await waitFor(() => expect(screen.getByTestId('state-date')).toHaveTextContent(todayIso()))
    expect(screen.getByTestId('date-hint')).toHaveTextContent(
      'Filled in with today. Change it if the lesson is on another day.',
    )
  })

  it('leaves a date that is already on the form alone, and claims nothing about it', async () => {
    const setLessonDetail = vi.fn()
    renderStudio({ lessonDetails: { ...BLANK_DETAILS, date: '2026-08-03' }, setLessonDetail })
    await new Promise((r) => setTimeout(r, 0))
    expect(setLessonDetail).not.toHaveBeenCalled()
    expect(screen.getByTestId('date-hint')).toHaveTextContent('')
  })

  it('drops the "filled in with today" line once the teacher picks another day', async () => {
    let pick
    function Picker() {
      const [lessonDetails, setDetails] = useState({ ...BLANK_DETAILS })
      pick = (date) => setDetails((prev) => ({ ...prev, date }))
      mockUseStudioState.mockReturnValue(
        makeStudioState({
          lessonDetails,
          setLessonDetail: (field, value) => setDetails((prev) => ({ ...prev, [field]: value })),
        }),
      )
      return <LessonPlanStudio />
    }
    render(<Picker />)
    await waitFor(() => expect(screen.getByTestId('date-hint')).not.toHaveTextContent(/^$/))
    act(() => pick('2031-03-04'))
    expect(screen.getByTestId('date-hint')).toHaveTextContent('')
  })

  it('lets this week\'s forecast date replace the stand-in, but never a date the teacher chose', async () => {
    useTeacherPlanContext.mockImplementation(() => ({
      loading: false,
      suggestion: { grade: 'Grade 4', subject: 'Grade4 Math', topic: '', subtopic: '', date: '2026-08-04', weekNumber: 11 },
    }))
    const setLessonDetails = vi.fn()
    renderStudio({ setLessonDetails })
    await waitFor(() => expect(setLessonDetails).toHaveBeenCalled())
    const updater = setLessonDetails.mock.calls
      .map(([arg]) => arg)
      .find((arg) => typeof arg === 'function' && arg({ ...BLANK_DETAILS }).grade === 'Grade 4')
    expect(updater).toBeTruthy()
    // Still the untouched "today" stand-in → the forecast's teaching day wins.
    expect(updater({ ...BLANK_DETAILS, date: todayIso() }).date).toBe('2026-08-04')
    // Blank (e.g. the stand-in never landed) → same.
    expect(updater({ ...BLANK_DETAILS }).date).toBe('2026-08-04')
    // A day the teacher picked themselves is theirs.
    expect(updater({ ...BLANK_DETAILS, date: '2031-03-04' }).date).toBe('2031-03-04')
  })
})

// ── The Generate button's label is fixed ──────────────────────────────────────

describe('LessonPlanStudio — Generate label', () => {
  it('does not hand the wizard a changing label; it hands over what the click will do', () => {
    renderStudio()
    // No label prop → the wizard's own fixed "Generate lesson plan".
    expect(screen.getByTestId('generate-label')).toHaveTextContent('')
    expect(screen.getByTestId('generate-action')).toHaveTextContent('generate')
  })
})

// ── Auto-fill Teacher Name + School from the signed-in profile ────────────────
// The prefill now resolves the school profile first (Teacher Settings resource
// level), so the setLessonDetails call is asynchronous — hence the waitFor.

describe('LessonPlanStudio — teacher identity auto-fill', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('prefills teacherName + school from the profile, leaving prior typed values intact', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({
      currentUser: { uid: 'uid-teach' },
      userProfile: { displayName: 'Mrs. Banda', school: 'Lusaka Primary' },
    })

    const setLessonDetails = vi.fn()
    renderStudio({ setLessonDetails })

    await waitFor(() => expect(setLessonDetails).toHaveBeenCalledTimes(1))
    // The updater fills empty fields from the profile…
    const updater = setLessonDetails.mock.calls[0][0]
    const empty = { teacherName: '', school: '' }
    expect(updater(empty)).toMatchObject({
      teacherName: 'Mrs. Banda',
      school: 'Lusaka Primary',
    })
    // …but never clobbers a value the teacher already typed.
    const typed = { teacherName: 'Custom Name', school: 'Custom School' }
    expect(updater(typed)).toMatchObject({
      teacherName: 'Custom Name',
      school: 'Custom School',
    })
  })

  it('does not call setLessonDetails when the profile has not loaded yet', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: { uid: 'uid-teach' }, userProfile: null })

    const setLessonDetails = vi.fn()
    renderStudio({ setLessonDetails })

    // Give any pending microtasks a chance to flush before asserting silence.
    await new Promise((r) => setTimeout(r, 0))
    expect(setLessonDetails).not.toHaveBeenCalled()
  })
})

// ── Teacher Settings preferences seed the studio once, fill-only-blank ────────

describe('LessonPlanStudio — Teacher Settings seeding', () => {
  beforeEach(() => { vi.clearAllMocks() })

  const PREFS_PROFILE = {
    displayName: 'Mrs. Banda',
    school: 'Lusaka Primary',
    teacherPreferences: {
      ai: {
        planDetail: 'detailed',
        teachingLanguage: 'bemba',
        rememberLastUsed: true,
        include: { reflection: false },
      },
      // §2.6 — the teacher's last-used paper format. A teacher who wants
      // 1-page point-form plans sets it once.
      lessonPlanFormat: {
        pageBudget: '1',
        writingStyle: 'point',
        marginMm: 10,
        headerStyle: 'ministry',
        environmentDisplay: 'detailed',
      },
    },
  }

  it('seeds medium, resources and the saved paper format from preferences', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    const { getSchoolProfile } = await import('../../../utils/schoolProfileService')
    useAuth.mockReturnValue({ currentUser: { uid: 'uid-teach' }, userProfile: PREFS_PROFILE })
    getSchoolProfile.mockResolvedValueOnce({ resourceLevel: 'low' })

    const setLessonDetails = vi.fn()
    const setFormatOptions = vi.fn()
    renderStudio({ setLessonDetails, setFormatOptions })

    await waitFor(() => expect(setLessonDetails).toHaveBeenCalledTimes(1))
    const updater = setLessonDetails.mock.calls[0][0]

    // Fields still at their defaults are seeded…
    expect(updater({ teacherName: '', school: '', medium: 'English', resources: 'basic' }))
      .toMatchObject({ medium: 'Bemba', resources: 'low' })
    // …but anything the teacher already changed is left alone.
    expect(updater({ teacherName: '', school: '', medium: 'Tonga', resources: 'full' }))
      .toMatchObject({ medium: 'Tonga', resources: 'full' })

    // The paper format is applied as ONE update, so the page-budget cascade
    // cannot overwrite the margin and header style saved alongside it.
    await waitFor(() => expect(setFormatOptions).toHaveBeenCalled())
    const formatUpdater = setFormatOptions.mock.calls[0][0]
    const seeded = formatUpdater(initialFormatOptions('2'))
    expect(seeded).toMatchObject({
      pageBudget: '1',
      writingStyle: 'point',
      marginMm: 10,
      headerStyle: 'ministry',
      environmentDisplay: 'detailed',
    })

    // Teacher Settings → "include reflection: false" still switches the
    // evaluation section off, through the new per-section toggles.
    const reflectionUpdater = setFormatOptions.mock.calls.at(-1)[0]
    expect(reflectionUpdater(initialFormatOptions('2')).sections.lessonEvaluation).toBe(false)
  })

  it('does not seed when AI Memory (rememberLastUsed) is off', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    const { getSchoolProfile } = await import('../../../utils/schoolProfileService')
    useAuth.mockReturnValue({
      currentUser: { uid: 'uid-teach' },
      userProfile: {
        ...PREFS_PROFILE,
        teacherPreferences: {
          ai: { ...PREFS_PROFILE.teacherPreferences.ai, rememberLastUsed: false },
        },
      },
    })
    getSchoolProfile.mockResolvedValueOnce({ resourceLevel: 'low' })

    const setLessonDetails = vi.fn()
    const updateFormatOption = vi.fn()
    renderStudio({ setLessonDetails, updateFormatOption })

    // Identity still prefills (that's profile data, not memory)…
    await waitFor(() => expect(setLessonDetails).toHaveBeenCalledTimes(1))
    const updater = setLessonDetails.mock.calls[0][0]
    const out = updater({ teacherName: '', school: '', medium: 'English', resources: 'basic' })
    // …but preference-driven fields stay at their defaults.
    expect(out).toMatchObject({ medium: 'English', resources: 'basic', teacherName: 'Mrs. Banda' })
    expect(updateFormatOption).not.toHaveBeenCalled()
  })

  it('appends the AI-preference prompt lines to the generation prompt', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({
      currentUser: { uid: 'uid-teach' },
      userProfile: {
        teacherPreferences: {
          ai: {
            preferredEnglish: 'american',
            include: { homework: false, teachingAids: true },
          },
        },
      },
    })
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })
    renderStudioWithGeneration({
      curriculumMode: 'cbc',
      lessonDetails: {
        grade: 'G5', subject: 'Science', duration: '40', medium: 'English',
        term: '', week: '', date: '', time: '', teacherName: '', school: '',
      },
      topicData: { topic: 'Plants', subtopic: '', subtopicRow: null },
    })
    fireEvent.click(screen.getByTestId('trigger-generate'))

    await waitFor(() => expect(innerCallable).toHaveBeenCalled())
    const { userPrompt } = innerCallable.mock.calls[0][0]
    expect(userPrompt).toMatch(/American English/)
    expect(userPrompt).toMatch(/Do not include homework/)
    expect(userPrompt).not.toMatch(/teaching\/learning aids/)
  })
})

// ── Edit mode (/teacher/lesson-plans/:lessonPlanId/edit) ─────────────────────

describe('LessonPlanStudio — edit mode', () => {
  let useParamsMock
  beforeEach(async () => {
    vi.clearAllMocks()
    useParamsMock = (await import('react-router-dom')).useParams
  })
  afterEach(() => {
    useParamsMock.mockReturnValue({})
  })

  it('hydrates the canvas from the saved generation and marks it saved', async () => {
    useParamsMock.mockReturnValue({ lessonPlanId: 'gen-edit-1' })
    mockGetGeneration.mockResolvedValue({
      id: 'gen-edit-1',
      tool: 'lesson_plan',
      data: { lessonTitle: 'Saved plan', stages: [] },
      html: '<p>saved html</p>',
      meta: { grade: 'Grade 4' },
      library: { syllabus: 'CBC' },
    })
    renderStudioWithGeneration()

    await waitFor(() => expect(screen.getByTestId('canvas-status').textContent).toBe('done'))
    expect(mockGetGeneration).toHaveBeenCalledWith('gen-edit-1')
    // The saved pre-rendered HTML is what the canvas shows — no regeneration.
    expect(screen.getByTestId('canvas-plan').textContent).toBe('<p>saved html</p>')
    expect(innerCallable).not.toHaveBeenCalled()
  })

  it('tells the teacher saved plans are shared, unless they turned it off or the plan came from a template', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    const open = async (profile, meta = {}) => {
      useAuth.mockReturnValue({ currentUser: { uid: 'test-uid-123' }, userProfile: profile })
      useParamsMock.mockReturnValue({ lessonPlanId: 'gen-share' })
      mockGetGeneration.mockResolvedValue({
        id: 'gen-share', tool: 'lesson_plan', data: { stages: [] }, html: '<p>x</p>', meta, library: {},
      })
      const { unmount } = renderStudioWithGeneration()
      await waitFor(() => expect(screen.getByTestId('canvas-status').textContent).toBe('done'))
      const shown = Boolean(screen.queryByTestId('sharing-notice'))
      unmount()
      return shown
    }
    expect(await open({ displayName: 'Ann' })).toBe(true)
    expect(await open({ displayName: 'Ann', shareLessonPlans: false })).toBe(false)
    expect(await open({ displayName: 'Ann' }, { fromTemplateId: 'tpl' })).toBe(false)
    useAuth.mockReturnValue({ currentUser: { uid: 'test-uid-123' } })
  })

  it('someone else’s plan is never changed: saving files the teacher’s own', async () => {
    const { useAuth } = await import('../../../contexts/AuthContext')
    useAuth.mockReturnValue({ currentUser: { uid: 'test-uid-123' } })
    useParamsMock.mockReturnValue({ lessonPlanId: 'gen-public' })
    mockGetGeneration.mockResolvedValue({
      id: 'gen-public', ownerUid: 'another-teacher', tool: 'lesson_plan',
      data: { lessonTitle: 'Shared', stages: [] }, html: '<p>x</p>', meta: {}, library: {},
    })
    renderStudioWithGeneration()
    await waitFor(() => expect(screen.getByTestId('canvas-status').textContent).toBe('done'))
    fireEvent.click(screen.getByTestId('canvas-edit'))
    fireEvent.click(screen.getByTestId('canvas-save'))
    await waitFor(() => expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1))
    expect(mockUpdateContent).not.toHaveBeenCalled()
  })

  it('offers "What next?" on a plan opened from the library', async () => {
    const navigate = vi.fn()
    vi.mocked((await import('react-router-dom')).useNavigate).mockReturnValue(navigate)
    useParamsMock.mockReturnValue({ lessonPlanId: 'gen-next' })
    mockGetGeneration.mockResolvedValue({
      id: 'gen-next', tool: 'lesson_plan', data: { stages: [] }, html: '<p>x</p>', meta: {},
      inputs: { grade: 'Grade 6', subject: 'Social Studies', topic: 'Maps', subtopic: 'Scale' },
      library: { syllabus: 'CBC' },
    })
    curriculumData.getTopicsForSubject.mockResolvedValueOnce([{ label: 'Maps', subtopics: ['Scale', 'Contours'] }])
    const setTopicData = vi.fn()
    renderStudioWithGeneration({ setTopicData })
    await waitFor(() => expect(screen.getByTestId('canvas-status').textContent).toBe('done'))
    expect(screen.getByRole('button', { name: 'Make a test on this topic' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Plan the next lesson' }))
    await waitFor(() => expect(setTopicData).toHaveBeenCalledWith({ topic: 'Maps', subtopic: 'Contours', subtopicRow: null }))
    expect(navigate).toHaveBeenCalledWith('/teacher/lesson-plans/new')
    expect(innerCallable).not.toHaveBeenCalled()
  })

  it('files a reopened plan under its own class and subject, not the form’s', async () => {
    const { attachGenerationToMemory } = await import('../../../utils/lessonMemoryService')
    useParamsMock.mockReturnValue({ lessonPlanId: 'gen-edit-2' })
    mockGetGeneration.mockResolvedValue({
      id: 'gen-edit-2',
      tool: 'lesson_plan',
      data: { lessonTitle: 'Saved plan', stages: [] },
      html: '<p>saved html</p>',
      inputs: { grade: 'Grade 6', subject: 'Social Studies', topic: 'Maps', subtopic: 'Scale', term: '1' },
      meta: { grade: 'Grade 6' },
      library: { syllabus: 'CBC', term: 'Term 1' },
    })
    renderStudioWithGeneration()
    await waitFor(() => expect(screen.getByTestId('canvas-status').textContent).toBe('done'))
    expect(screen.getByTestId('canvas-subject').textContent).toBe('Social Studies')

    // Save changes that same plan; only "Save a copy" makes a second one.
    mockSaveLessonPlanGeneration.mockClear()
    fireEvent.click(screen.getByTestId('canvas-edit'))
    fireEvent.click(screen.getByTestId('canvas-save'))
    await waitFor(() => expect(mockUpdateContent).toHaveBeenCalledWith('gen-edit-2', expect.objectContaining({
      data: expect.objectContaining({ lessonGoal: 'EDITED' }),
    })))
    expect(mockSaveLessonPlanGeneration).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('canvas-copy'))
    await waitFor(() => expect(mockSaveLessonPlanGeneration).toHaveBeenCalledTimes(1))
    expect(attachGenerationToMemory).not.toHaveBeenCalled()
    const arg = mockSaveLessonPlanGeneration.mock.calls[0][0]
    expect(arg.inputs).toMatchObject({ grade: 'Grade 6', subject: 'Social Studies', topic: 'Maps', subtopic: 'Scale' })
    expect(arg.classification).toMatchObject({ grade: 'Grade 6', subject: 'Social Studies', term: '1' })
  })

  it('shows a friendly error (not a blank studio) when the plan cannot be loaded', async () => {
    useParamsMock.mockReturnValue({ lessonPlanId: 'gen-gone' })
    mockGetGeneration.mockResolvedValue(null)
    renderStudioWithGeneration()

    await waitFor(() =>
      expect(screen.getByTestId('canvas-error').textContent).toMatch(/could not open that saved lesson plan/i),
    )
    // The canvas flips to its error state so the message is actually VISIBLE
    // (the error panel is gated on status === 'error'); the wizard's Back to
    // form control still lets the teacher build a new plan.
    expect(screen.getByTestId('canvas-status').textContent).toBe('error')
  })

  it('does not fetch anything on the new-plan route (no :lessonPlanId)', async () => {
    useParamsMock.mockReturnValue({})
    renderStudio()
    await waitFor(() => expect(screen.getByTestId('studio-canvas')).toBeInTheDocument())
    expect(mockGetGeneration).not.toHaveBeenCalled()
  })
})

// ── Generate with a saved lesson already in the subtopic ──────────────────────
// Reported by an OBC teacher: on reaching Generate, the studio opened their
// previously saved lesson plan for editing instead of generating a new one.
// In single-lesson mode the expected count is just what exists, so one saved
// Lesson 1 made the button's action 'continue', which navigated to /edit.

const { buildSubtopicKey } = await import('../../../shared/utils/lessonMemory.js')

describe('LessonPlanStudio — Generate when the subtopic already has a saved lesson', () => {
  const SELECTION = {
    curriculumMode: 'previous',
    lessonDetails: {
      grade: 'Grade 5', subject: 'Mathematics', duration: '40', medium: 'English',
      term: '', week: '', date: '', time: '', teacherName: '', school: '',
    },
    topicData: { topic: 'Fractions', subtopic: 'Adding fractions', subtopicRow: null },
  }
  const KEY = buildSubtopicKey({
    curriculumType: 'Previous Curriculum', grade: 'Grade 5', subject: 'Mathematics',
    topic: 'Fractions', subtopic: 'Adding fractions',
  })
  const saved = (n, extra = {}) => ({
    id: `mem-${n}`, subtopicKey: KEY, lessonNumber: n, generationId: `gen-${n}`, ...extra,
  })

  let mockNavigate
  beforeEach(async () => {
    vi.clearAllMocks()
    mockNavigate = vi.fn()
    const routerMod = await import('react-router-dom')
    vi.mocked(routerMod.useNavigate).mockReturnValue(mockNavigate)
    innerCallable.mockResolvedValue({ data: { text: '{"topic":"T","stages":[]}' } })
  })
  afterEach(async () => {
    const { useLessonMemory } = await import('../hooks/useLessonMemory')
    vi.mocked(useLessonMemory).mockReturnValue({ plans: [], loading: false, error: null })
  })

  async function withPlans(plans) {
    const { useLessonMemory } = await import('../hooks/useLessonMemory')
    vi.mocked(useLessonMemory).mockReturnValue({ plans, loading: false, error: null })
  }

  it('asks instead of opening the saved plan, and "Make Lesson 2" writes one', async () => {
    await withPlans([saved(1)])
    renderStudioWithGeneration(SELECTION)
    fireEvent.click(screen.getByTestId('trigger-generate'))

    expect(mockNavigate).not.toHaveBeenCalled()
    expect(innerCallable).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toHaveTextContent('Lesson 1 already has a plan')

    fireEvent.click(screen.getByRole('button', { name: /make lesson 2/i }))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    expect(mockNavigate).not.toHaveBeenCalledWith('/teacher/lesson-plans/gen-1/edit')
  })

  it('"Make Lesson 1 again" writes a new version of the saved lesson', async () => {
    await withPlans([saved(1)])
    renderStudioWithGeneration(SELECTION)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    fireEvent.click(screen.getByRole('button', { name: /make lesson 1 again/i }))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
    expect(mockNavigate).not.toHaveBeenCalledWith('/teacher/lesson-plans/gen-1/edit')
  })

  it('opens the saved plan only when the teacher picks "Open Lesson 1"', async () => {
    await withPlans([saved(1)])
    renderStudioWithGeneration(SELECTION)
    fireEvent.click(screen.getByTestId('trigger-generate'))
    fireEvent.click(screen.getByRole('button', { name: /open lesson 1/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/teacher/lesson-plans/gen-1/edit')
    expect(innerCallable).not.toHaveBeenCalled()
  })

  it('does not send the teacher to the library when every saved lesson is taught', async () => {
    await withPlans([saved(1, { teachingStatus: 'taught' }), saved(2, { teachingStatus: 'taught' })])
    renderStudioWithGeneration(SELECTION)
    fireEvent.click(screen.getByTestId('trigger-generate'))

    expect(mockNavigate).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toHaveTextContent('Lesson 2 already has a plan')
    fireEvent.click(screen.getByRole('button', { name: /make lesson 3/i }))
    await waitFor(() => expect(innerCallable).toHaveBeenCalledTimes(1))
  })
})

// ── "How this works" guide ────────────────────────────────────────────────────

describe('LessonPlanStudio — how-this-works guide', () => {
  const GUIDE_NAME = 'How the Lesson Plan Studio works'
  const MATHS = 'Mathematics Syllabus (Grades 4-6)'

  function exampleSetters() {
    return {
      setCurriculumMode: vi.fn(),
      setLessonDetails: vi.fn(),
      setTopicData: vi.fn(),
      setSelectedOutcomes: vi.fn(),
      setLearningEnvironments: vi.fn(),
      setWizardStep: vi.fn(),
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    window.localStorage.removeItem(GUIDE_KEY)
    const routerMod = await import('react-router-dom')
    vi.mocked(routerMod.useParams).mockReturnValue({})
    vi.mocked(routerMod.useLocation).mockReturnValue({ search: '' })
    vi.mocked(curriculumData.getGradesWithSubjects).mockResolvedValue(['Grade 5'])
    vi.mocked(curriculumData.getSubjectsForGrade).mockResolvedValue([MATHS])
    vi.mocked(curriculumData.getTopicsForSubject).mockResolvedValue([
      { label: '5.2 Fractions', subtopics: ['5.2.1 Adding fractions'] },
    ])
  })
  afterEach(async () => {
    const routerMod = await import('react-router-dom')
    vi.mocked(routerMod.useParams).mockReturnValue({})
    vi.mocked(routerMod.useLocation).mockReturnValue({ search: '' })
    vi.mocked(curriculumData.getGradesWithSubjects).mockResolvedValue([])
    vi.mocked(curriculumData.getSubjectsForGrade).mockResolvedValue([])
    vi.mocked(curriculumData.getTopicsForSubject).mockResolvedValue([])
  })

  it('opens by itself on a first visit to a blank new plan, once', () => {
    const first = renderStudio()
    expect(screen.getByRole('dialog', { name: GUIDE_NAME })).toBeInTheDocument()
    first.unmount()
    renderStudio()
    expect(screen.queryByRole('dialog', { name: GUIDE_NAME })).not.toBeInTheDocument()
  })

  it('stays closed when the teacher came to edit a saved plan', async () => {
    const routerMod = await import('react-router-dom')
    vi.mocked(routerMod.useParams).mockReturnValue({ lessonPlanId: 'gen-1' })
    renderStudio()
    expect(screen.queryByRole('dialog', { name: GUIDE_NAME })).not.toBeInTheDocument()
  })

  it('stays closed when a link arrived with its own context', async () => {
    const routerMod = await import('react-router-dom')
    vi.mocked(routerMod.useLocation).mockReturnValue({ search: '?grade=Grade%205' })
    renderStudio()
    expect(screen.queryByRole('dialog', { name: GUIDE_NAME })).not.toBeInTheDocument()
  })

  it('"Try an example" fills the blank form from the syllabus data and closes the guide', async () => {
    const setters = exampleSetters()
    // A date is already set, so the example keeps it and the test never reads
    // the clock (a blank date is filled with the next teaching day).
    renderStudio({
      ...setters,
      lessonDetails: { grade: '', subject: '', duration: '40', date: '2026-02-02' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }))

    await waitFor(() => expect(setters.setTopicData).toHaveBeenCalled())
    expect(setters.setCurriculumMode).toHaveBeenCalledWith('cbc')
    expect(setters.setTopicData).toHaveBeenCalledWith({
      topic: '5.2 Fractions', subtopic: '5.2.1 Adding fractions', subtopicRow: null,
    })
    expect(setters.setLearningEnvironments).toHaveBeenCalledWith(['Artificial'])
    expect(setters.setWizardStep).toHaveBeenCalledWith(0)
    // The details updater keeps every field it does not own. (The LAST call:
    // the profile seed also updates the details once on mount.)
    const update = setters.setLessonDetails.mock.calls.at(-1)[0]
    const next = update({ grade: '', subject: '', date: '2026-02-02', teacherName: 'Ms Banda' })
    expect(next).toEqual({ grade: 'Grade 5', subject: MATHS, date: '2026-02-02', teacherName: 'Ms Banda' })

    expect(screen.queryByRole('dialog', { name: GUIDE_NAME })).not.toBeInTheDocument()
    expect(screen.getByTestId('example-notice')).toBeInTheDocument()
  })

  it('"Clear example" puts the form back as it was', async () => {
    const setters = exampleSetters()
    const before = {
      lessonDetails: { grade: '', subject: '', duration: '40', date: '', teacherName: 'Ms Banda' },
      topicData: { topic: '', subtopic: '', subtopicRow: null },
    }
    renderStudio({ ...setters, ...before })
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }))
    await waitFor(() => expect(screen.getByTestId('example-notice')).toBeInTheDocument())
    vi.clearAllMocks()

    fireEvent.click(screen.getByRole('button', { name: 'Clear example' }))
    expect(setters.setCurriculumMode).toHaveBeenCalledWith(null)
    expect(setters.setLessonDetails).toHaveBeenCalledWith(before.lessonDetails)
    expect(setters.setTopicData).toHaveBeenCalledWith(before.topicData)
    expect(setters.setLearningEnvironments).toHaveBeenCalledWith([])
    expect(screen.queryByTestId('example-notice')).not.toBeInTheDocument()
  })

  it('says so, and changes nothing, when no example can be found', async () => {
    vi.mocked(curriculumData.getGradesWithSubjects).mockResolvedValue([])
    const setters = exampleSetters()
    renderStudio(setters)
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load an example just now')
    expect(setters.setCurriculumMode).not.toHaveBeenCalled()
    expect(setters.setTopicData).not.toHaveBeenCalled()
    expect(setters.setWizardStep).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: GUIDE_NAME })).toBeInTheDocument()
  })

  it('a failed syllabus lookup is reported, not thrown', async () => {
    vi.mocked(curriculumData.getGradesWithSubjects).mockRejectedValue(new Error('offline'))
    renderStudio(exampleSetters())
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load an example just now')
  })

  it('"See a finished lesson plan" swaps the guide for the sample', () => {
    renderStudio()
    fireEvent.click(screen.getByRole('button', { name: 'See a finished lesson plan' }))
    expect(screen.queryByRole('dialog', { name: GUIDE_NAME })).not.toBeInTheDocument()
    // One dialog on screen: the sample document.
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})
