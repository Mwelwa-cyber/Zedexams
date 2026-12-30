/**
 * Regression test for LibraryItemDetail — [21] 'Show answers' toggle must
 * flow through to the Exercise & Homework Word export.
 *
 * The bug: lesson_activities DOCX export hard-coded
 *   { includeAnswers: true, includeModelAnswers: true }
 * so a teacher who unchecked 'Show answers' always got answers in the file.
 * The fix passes the toggle through — same as the homework/assessment branches.
 *
 * Approach: LibraryItemDetail has ~50 imports. We render it fully and mock
 * the heavy dependency graph. Every dependency except the one under test
 * (downloadLessonActivitiesDocx) is a trivial no-op stub. This is verbose but
 * correct — it exercises the real handler with the real toggle state.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import LibraryItemDetail from './LibraryItemDetail'

// ── Firebase ──────────────────────────────────────────────────────────────────
vi.mock('../../../firebase/config', () => ({ db: {}, auth: {}, storage: {} }))

// ── The export spy — the entire purpose of these tests ───────────────────────
const mockDownloadLessonActivitiesDocx = vi.fn(async () => {})
vi.mock('../../../utils/activityToDocx', () => ({
  downloadLessonActivitiesDocx: (...args) => mockDownloadLessonActivitiesDocx(...args),
}))

// assessmentToDocx is dynamically imported in the assessment branch; stub it
// so the dynamic import resolves without loading the heavy docx library.
vi.mock('../../../utils/assessmentToDocx', () => ({
  downloadAssessmentDocx: vi.fn(async () => {}),
}))

// ── All other download utilities (not under test — stub as no-ops) ────────────
vi.mock('../../../engines/export-engine/lessonPlanToDocx',    () => ({ downloadLessonPlanDocx:    vi.fn(async () => {}) }))
vi.mock('../../../utils/serverLibraryDownload',()=>({ downloadLibraryItemViaServer:vi.fn(async()=>false) }))
vi.mock('../../../engines/export-engine/worksheetToDocx',     () => ({ downloadWorksheetDocx:     vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/schemeOfWorkToDocx', () => ({ downloadSchemeOfWorkDocx:  vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/markScheduleToDocx',  () => ({ downloadMarkScheduleDocx:  vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/markScheduleToXlsx',  () => ({ downloadMarkScheduleXlsx:  vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/reportCardsToDocx',   () => ({ downloadReportCardsDocx:   vi.fn(async () => {}) }))
vi.mock('../../../utils/fullLessonToDocx',    () => ({ downloadFullLessonDocx:    vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/weeklyForecastToDocx', () => ({ downloadWeeklyForecastDocx:vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/recordOfWorkToDocx',  () => ({ downloadRecordOfWorkDocx:  vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/classTimetableToDocx',() => ({ downloadClassTimetableDocx:vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/classTimetableToXlsx',() => ({ downloadClassTimetableXlsx:vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/classTimetableToPdf', () => ({ downloadClassTimetablePdf: vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/lessonPlanToPdf',     () => ({ downloadLessonPlanPdf:     vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/rubricToPdf',         () => ({ downloadRubricPdf:         vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/notesToPdf',          () => ({ downloadNotesPdf:          vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/homeworkToPdf',       () => ({ downloadHomeworkPdf:       vi.fn(async () => {}) }))
vi.mock('../../../utils/fullLessonToPdf',     () => ({ downloadFullLessonPdf:     vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/schemeOfWorkToPdf',  () => ({ downloadSchemeOfWorkPdf:   vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/sbaTaskToPdf',        () => ({ downloadSbaTaskPdf:        vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/rubricToDocx',        () => ({ downloadRubricDocx:        vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/notesToDocx',         () => ({ downloadNotesDocx:         vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/homeworkToDocx',      () => ({ downloadHomeworkDocx:      vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/sbaTaskToDocx',       () => ({ downloadSbaTaskDocx:       vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/sbaTrackerToDocx',    () => ({ downloadSbaTrackerDocx:    vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/sbaPlannerToDocx',    () => ({ downloadSbaPlannerDocx:    vi.fn(async () => {}) }))
// Controllable per test: the assessment branch runs this, then gates on the
// result. The default deliberately returns a READY paper — the previous stub
// returned no questions at all, which the export gate now (correctly) refuses.
const mockPaperConversion = vi.hoisted(() => ({ current: null }))
vi.mock('../../../utils/aiPaperToSections', () => ({
  aiPaperToStudioDoc: vi.fn(() => mockPaperConversion.current),
}))

// ── Utility stubs ─────────────────────────────────────────────────────────────
vi.mock('../../../utils/schemeEditHistory', () => ({
  stampEditHistory: vi.fn((o) => o),
  lastEditedAt:     vi.fn(() => null),
  editHistoryOf:    vi.fn(() => []),
}))
vi.mock('../../../utils/useFormDefaultsFromUrl', () => ({
  buildGeneratorQueryString: vi.fn(() => ''),
}))
vi.mock('../../../utils/adminGenerationsService', () => ({
  resolveGeneration: vi.fn(async () => true),
}))
vi.mock('../../../utils/shareService', () => ({
  publishShare:             vi.fn(async () => ({ token: 'tok', url: 'https://x.com/s/tok' })),
  revokeShare:              vi.fn(async () => {}),
  listSharesForGeneration:  vi.fn(async () => []),
}))

// ── Auth / Toast ──────────────────────────────────────────────────────────────
const mockProfile = vi.hoisted(() => ({ current: null, isAdmin: false }))
vi.mock('../../../utils/adminUserDirectory', () => ({
  loadUserDirectory: async (uids) => Object.fromEntries(uids.map((u) => [u, { name: 'Mary Phiri' }])),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser:  { uid: 'teacher-1' },
    userProfile:  mockProfile.current,
    isAdmin:      mockProfile.isAdmin,
  }),
}))
vi.mock('../../../shared/components/Toast', () => ({
  useToast: () => mockToast,
}))

// ── Library service — controls what getGeneration returns ─────────────────────
const TEST_ITEM = {
  id:       'gen-1',
  tool:     'lesson_activities',
  title:    'Grade 6 Fractions Exercise',
  ownerUid: 'teacher-1',
  inputs:   { grade: '6', subject: 'Mathematics', topic: 'Fractions' },
  output:   { header: { grade: '6', subject: 'Mathematics' }, exercise: {}, homework: {} },
  createdAt: null,
  status:   'ready',
}

const mockItem = vi.hoisted(() => ({ current: null }))
// A stable toast so a test can read what the teacher was told; the previous
// inline vi.fn() was recreated on every render and recorded nothing.
const mockToast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  getGeneration:          vi.fn(async () => mockItem.current),
  deleteGeneration:       vi.fn(async () => true),
  duplicateGeneration:    vi.fn(async () => 'new-id'),
  recordExport:           vi.fn(),
  updateGenerationOutput: vi.fn(async () => true),
  CLIENT_CREATED_TOOLS:   [],
  TOOL_META: {
    lesson_activities: {
      label: 'Exercise & Homework',
      icon:  '📝',
      route: '/teacher/generate/lesson-activities',
    },
    // Kept with its route so the retired-tool tests below prove the button is
    // suppressed by AVAILABILITY, not merely absent from the metadata.
    rubric:    { label: 'Rubric',    icon: '📋', route: '/teacher/generate/rubric' },
    worksheet: { label: 'Worksheet', icon: '📝', route: '/teacher/generate/worksheet' },
  },
  titleForGeneration: (item) => item.title || item.id,
  formatDate:         () => '1 Jan 2026',
  getItemPermissions: () => ({ canDownload: true, level: 'premium' }),
  LIBRARY_ACCESS:     { PRO: 'pro', PREMIUM: 'premium', FREE: 'free' },
}))

// ── Hooks with Firebase side-effects ─────────────────────────────────────────
// The flashcards feature is consumed through its public index, so ONE mock
// replaces the five that used to target its parts individually (two exporters,
// the progress hook, and two view components). Vitest does not warn when a
// vi.mock path matches no imported module, so a move that leaves the old paths
// behind gives a spec that still passes while testing something else.
vi.mock('../../../engines/export-engine/flashcardsToDocx', () => ({ downloadFlashcardsDocx: vi.fn(async () => {}) }))
vi.mock('../../../engines/export-engine/flashcardsToPdf', () => ({ downloadFlashcardsPdf: vi.fn(async () => {}) }))
vi.mock('../../flashcards', () => ({
  FlashcardsView:         () => null,
  FlashcardStudyOverlay:  () => null,
  useFlashcardProgress: () => ({
    masteredCards: {},
    markMastered: vi.fn(),
    markReview:   vi.fn(),
  }),
}))

// ── View component stubs — all rendered as null except lesson_activities ──────
vi.mock('../../lessonPlanStudio/components/LessonPlanView',        () => ({ default: () => null }))
vi.mock('../../worksheet',         () => ({ WorksheetView: () => null }))
vi.mock('../../markSchedule',      () => ({ MarkScheduleView: () => null }))
vi.mock('../../recordOfWork',      () => ({ RecordOfWorkView: () => null }))
vi.mock('../../classTimetable',    () => ({ ClassTimetableView: () => null }))
vi.mock('../../rubric',            () => ({ RubricView: () => null }))
vi.mock('../../teacherNotes',             () => ({ NotesView: () => null }))
vi.mock('../../sba',               () => ({ SbaSheetCheck: () => null, SbaTaskView: () => null, SbaTrackerView: () => null, SbaPlanView: () => null }))
vi.mock('../../../shared/components/LessonActivitiesView',  () => ({ default: () => <div data-testid="la-view" /> }))
vi.mock('../../homework',          () => ({ HomeworkView: () => null }))
vi.mock('../components/AssessmentPaperView',   () => ({ default: () => null }))
vi.mock('../../../shared/components/FullLessonView',        () => ({ default: () => null }))
vi.mock('../../schemeOfWork',      () => ({ SchemeOfWorkView: () => null, SchemeEditableTable: () => null }))
vi.mock('../../weeklyForecast', () => ({ WeeklyForecastView: () => null, WeeklyForecastEditableTable: () => null }))
vi.mock('../../../shared/components/ConfirmDialog', () => ({
  default: ({ open, title, message, onConfirm }) => (open
    ? <div role="alertdialog"><p>{title}</p><div>{message}</div><button type="button" onClick={onConfirm}>Yes</button></div>
    : null),
}))
vi.mock('../../../shared/components/SeoHelmet',    () => ({ default: () => null }))

// ─────────────────────────────────────────────────────────────────────────────

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/teacher/library/gen-1']}>
      <Routes>
        <Route path="/teacher/library/:id" element={<LibraryItemDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockProfile.current = { id: 'teacher-1' }
  mockItem.current = TEST_ITEM
  mockPaperConversion.current = { doc: {}, questions: [] }
  mockToast.success.mockClear()
  mockToast.error.mockClear()
})

describe('LibraryItemDetail — [21] Show-answers toggle for lesson_activities export', () => {
  beforeEach(() => {
    mockDownloadLessonActivitiesDocx.mockReset()
  })

  it('passes includeAnswers=false when "Show answers" is unchecked (default)', async () => {
    renderDetail()

    // Wait for the item to load — the export button only appears after status='ready'.
    const exportBtn = await screen.findByRole('button', { name: /export .docx/i })

    // The checkbox starts unchecked (showAnswers defaults to false).
    const toggle = screen.getByRole('checkbox')
    expect(toggle).not.toBeChecked()

    fireEvent.click(exportBtn)

    await waitFor(() => {
      expect(mockDownloadLessonActivitiesDocx).toHaveBeenCalledTimes(1)
      expect(mockDownloadLessonActivitiesDocx).toHaveBeenCalledWith(
        TEST_ITEM.output,
        expect.any(String),
        { includeAnswers: false, includeModelAnswers: false },
      )
    })
  })

  it('passes includeAnswers=true when "Show answers" is checked', async () => {
    renderDetail()

    const exportBtn = await screen.findByRole('button', { name: /export .docx/i })
    const toggle = screen.getByRole('checkbox')

    // Check the toggle.
    fireEvent.click(toggle)
    expect(toggle).toBeChecked()

    fireEvent.click(exportBtn)

    await waitFor(() => {
      expect(mockDownloadLessonActivitiesDocx).toHaveBeenCalledTimes(1)
      expect(mockDownloadLessonActivitiesDocx).toHaveBeenCalledWith(
        TEST_ITEM.output,
        expect.any(String),
        { includeAnswers: true, includeModelAnswers: true },
      )
    })
  })
})

/* ── the export gate on the library detail view ──────────────────────────── */

/**
 * The second bypass. This surface exports AI-generated papers straight from the
 * library with no readiness check at all, so every blocking rule the Assessment
 * Studio enforces could be sidestepped by opening the generation instead of the
 * paper.
 *
 * A generated paper is where an unrenderable diagram is MOST likely: the model
 * chose the catalogue key, rather than a teacher picking one from a list.
 */
const ASSESSMENT_ITEM = {
  ...TEST_ITEM,
  tool: 'assessment',
  title: 'Grade 7 Geography Topic Test',
  output: { header: { grade: '7', subject: 'Geography', title: 'Topic Test' } },
}

const readyQuestion = (localId, over = {}) => ({
  localId,
  type: 'short_answer',
  text: '<p>Name the largest river in Zambia.</p>',
  marks: 2,
  ...over,
})

/** What aiPaperToStudioDoc returns for a paper made of these questions. */
const conversionOf = (questions, over = {}) => ({
  doc: { title: 'Topic Test', subject: 'Geography', grade: '7', passages: [], parts: [], pagebreaks: [] },
  questions,
  questionCount: questions.length,
  totalMarks: questions.length * 2,
  warnings: [],
  sections: questions.map((question) => ({ kind: 'standalone', question })),
  editorParts: [],
  ...over,
})

async function exportAssessment() {
  renderDetail()
  const btn = await screen.findByRole('button', { name: /export .docx/i })
  fireEvent.click(btn)
  return btn
}

describe('LibraryItemDetail — export readiness for generated papers', () => {
  beforeEach(async () => {
    mockItem.current = ASSESSMENT_ITEM
    // Cleared per test: "nothing was delivered" is only a claim about THIS
    // click, and a leaked call from the previous test would make it false for
    // the wrong reason.
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    const { recordExport } = await import('../../../utils/teacherLibraryService')
    downloadAssessmentDocx.mockClear()
    recordExport.mockClear()
  })

  it('a paper with no questions cannot export', async () => {
    mockPaperConversion.current = conversionOf([])
    await exportAssessment()
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(mockToast.error.mock.calls[0][0]).toMatch(/Add at least one question/)
    expect(downloadAssessmentDocx).not.toHaveBeenCalled()
  })

  it('an unfinished question cannot export, and is named', async () => {
    mockPaperConversion.current = conversionOf([readyQuestion('a'), readyQuestion('b', { text: '' })])
    await exportAssessment()
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(mockToast.error.mock.calls[0][0]).toMatch(/Question 2 is not finished/)
    expect(downloadAssessmentDocx).not.toHaveBeenCalled()
  })

  it('a missing required figure cannot export, with the studio’s exact sentence', async () => {
    mockPaperConversion.current = conversionOf([
      readyQuestion('a', { imageDiagram: { libraryKey: 'not-in-the-catalog' } }),
    ])
    await exportAssessment()
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(mockToast.error.mock.calls[0][0]).toBe(
      'Question 1 requires a diagram, but the figure could not be rendered. '
      + 'Replace, regenerate or repair the diagram before exporting.',
    )
    expect(downloadAssessmentDocx).not.toHaveBeenCalled()
  })

  it('a valid paper exports exactly once', async () => {
    mockPaperConversion.current = conversionOf([readyQuestion('a'), readyQuestion('b')])
    await exportAssessment()
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    await waitFor(() => expect(downloadAssessmentDocx).toHaveBeenCalledTimes(1))
    expect(mockToast.error).not.toHaveBeenCalled()
  })

  it('a render-time unresolved figure still prevents delivery', async () => {
    // The stage no static check can predict: the catalogue key is valid, the
    // raster fails mid-build. The exporter throws and the view must report it
    // rather than record an export that did not happen.
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    const { recordExport } = await import('../../../utils/teacherLibraryService')
    downloadAssessmentDocx.mockRejectedValueOnce(Object.assign(
      new Error('Question 1 requires a diagram, but the figure could not be rendered. '
        + 'Replace, regenerate or repair the diagram before exporting.'),
      { code: 'unresolved-figure' },
    ))
    mockPaperConversion.current = conversionOf([readyQuestion('a')])
    await exportAssessment()
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(mockToast.error.mock.calls[0][0]).toMatch(/Question 1 requires a diagram/)
    expect(recordExport).not.toHaveBeenCalled()
  })

  it('fixing the paper makes it exportable again, with no reload', async () => {
    mockPaperConversion.current = conversionOf([readyQuestion('a', { text: '' })])
    const btn = await exportAssessment()
    const { downloadAssessmentDocx } = await import('../../../utils/assessmentToDocx')
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled())
    expect(downloadAssessmentDocx).not.toHaveBeenCalled()

    // Same mounted view, same button: the repaired paper is read on the next
    // click rather than a cached verdict.
    mockPaperConversion.current = conversionOf([readyQuestion('a')])
    fireEvent.click(btn)
    await waitFor(() => expect(downloadAssessmentDocx).toHaveBeenCalledTimes(1))
  })
})

/* ── load-failure vs not-found (getGeneration now re-throws) ──────────────── */

/**
 * getGeneration used to swallow every error and return null, so a transient
 * load failure was indistinguishable from a deleted/foreign doc — the teacher
 * saw "Not found" for work that still exists, with no way to retry. It now
 * rejects on a genuine failure and returns null ONLY for a missing doc; the
 * detail view splits those into two panels.
 */
describe('LibraryItemDetail — load failure vs not found', () => {
  it('a null result (missing/foreign doc) shows the Not found panel', async () => {
    mockItem.current = null
    const { getGeneration } = await import('../../../utils/teacherLibraryService')
    getGeneration.mockResolvedValueOnce(null)
    renderDetail()
    expect(await screen.findByText('Not found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
  })

  it('a rejected load shows a retryable error, not "Not found"', async () => {
    const { getGeneration } = await import('../../../utils/teacherLibraryService')
    getGeneration.mockRejectedValueOnce(new Error('network down'))
    renderDetail()
    expect(await screen.findByText(/Couldn’t load this document/i)).toBeInTheDocument()
    // The teacher is reassured their work still exists, and offered a retry.
    expect(screen.getByText(/hasn’t been deleted/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.queryByText('Not found')).not.toBeInTheDocument()
  })

  it('Try again re-loads and recovers without a remount', async () => {
    const { getGeneration } = await import('../../../utils/teacherLibraryService')
    getGeneration.mockRejectedValueOnce(new Error('network down'))
    // The next (retry) call succeeds.
    mockItem.current = TEST_ITEM
    renderDetail()
    const retry = await screen.findByRole('button', { name: /try again/i })
    fireEvent.click(retry)
    // Same mounted view: the item loads on the retry and the error panel clears.
    expect(await screen.findByTestId('la-view')).toBeInTheDocument()
    expect(screen.queryByText(/Couldn’t load this document/i)).not.toBeInTheDocument()
  })
})


/**
 * A retired or withdrawn studio's saved documents stay fully readable and
 * exportable. What they lose is every route back INTO the studio.
 *
 * No PlatformSettingsProvider is mounted here, so the flags are the context's
 * defaults: Rubric retired; Worksheets, Notes, Homework and Flashcards
 * removed from the teacher tools (2026-12).
 */
describe('LibraryItemDetail — documents of a studio that is no longer offered', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPaperConversion.current = null
  })

  it('labels a saved rubric and offers no way back into the retired studio', async () => {
    mockItem.current = {
      id: 'gen-r', tool: 'rubric', title: 'Project rubric',
      output: { header: {} }, inputs: {}, createdAt: null, status: 'ready',
    }
    renderDetail()
    await screen.findByText('Rubric (retired tool)')
    expect(screen.queryByText(/Generate similar/)).toBeNull()
    // Still a document: the export controls are untouched.
    expect(screen.getByText(/Export \.docx/)).toBeInTheDocument()
    expect(screen.getByText(/Export PDF/)).toBeInTheDocument()
  })

  it('labels a saved worksheet as from a removed tool, and keeps its answer key', async () => {
    mockItem.current = {
      id: 'gen-w', tool: 'worksheet', title: 'Fractions practice',
      output: { header: {}, questions: [] }, inputs: {}, createdAt: null, status: 'ready',
    }
    renderDetail()
    await screen.findByText('Worksheet (tool removed)')
    expect(screen.queryByText(/Generate similar/)).toBeNull()
    expect(screen.getByText(/Answer key/i)).toBeInTheDocument()
  })

  it('a lesson plan no longer offers Create Worksheet, Create Homework or Generate Notes', async () => {
    mockItem.current = {
      id: 'gen-p', tool: 'lesson_plan', title: 'Fractions',
      output: { header: {} }, inputs: {}, createdAt: null, status: 'ready',
    }
    renderDetail()
    await screen.findByText('Fractions')
    expect(screen.queryByText(/Create Worksheet/)).toBeNull()
    expect(screen.queryByText(/Create Homework/)).toBeNull()
    expect(screen.queryByText(/Generate Notes/)).toBeNull()
  })
})

/* ── a studio-saved lesson plan's raw html never runs as script ───────────── */

/**
 * Lesson plans saved as a pre-rendered `html` string are mounted in an iframe.
 * That html comes from an aiGenerations doc any verified user can write, and
 * this page also renders at /admin/generations/:id — so the frame must never
 * be allowed to run script with this page's origin.
 */
describe('LibraryItemDetail — html lesson plan frame', () => {
  it('sandboxes the html without allow-scripts and adds no script of its own', async () => {
    mockItem.current = {
      ...TEST_ITEM,
      tool: 'lesson_plan',
      output: null,
      html: '<div class="doc">Plan</div><script>window.__pwned = true</script>',
    }
    const { container } = renderDetail()
    const frame = await waitFor(() => {
      const f = container.querySelector('iframe[title="Lesson plan"]')
      expect(f).not.toBeNull()
      return f
    })
    const sandbox = frame.getAttribute('sandbox') || ''
    expect(sandbox.split(/\s+/)).not.toContain('allow-scripts')
    // The stored html is carried verbatim, but the wrapper adds no script.
    const srcdoc = frame.getAttribute('srcdoc') || ''
    expect(srcdoc.match(/<script/g)).toHaveLength(1)
  })

  it('offers no "Edit details" for an html-only plan, which has no output to edit', async () => {
    mockItem.current = { ...TEST_ITEM, tool: 'lesson_plan', output: null, data: { header: {} }, html: '<div>Plan</div>' }
    const { container } = renderDetail()
    await waitFor(() => expect(container.querySelector('iframe[title="Lesson plan"]')).not.toBeNull())
    expect(screen.queryByText(/Edit details/)).toBeNull()
  })
})

describe('LibraryItemDetail — the Edit details dialog', () => {
  it('is a labelled modal that Escape (so Android back) closes', async () => {
    mockItem.current = { ...TEST_ITEM, tool: 'sba_task', output: { header: { grade: '6' } } }
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /Edit details/ }))
    const dialog = screen.getByRole('dialog', { name: 'Edit details' })
    // The phone dock hides only under a modal overlay of this exact shape.
    expect(dialog).toHaveClass('fixed', 'inset-0')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit details' })).toBeNull())
  })
})

describe('LibraryItemDetail — copying a share link says whether it worked', () => {
  async function renderWithShare() {
    const share = await import('../../../utils/shareService')
    share.listSharesForGeneration.mockResolvedValueOnce([{ token: 't1', url: 'https://x.com/s/t1', createdAt: null }])
    renderDetail()
    return screen.findByRole('button', { name: 'Copy' })
  }

  it('confirms a successful copy', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true })
    fireEvent.click(await renderWithShare())
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith('Link copied.'))
  })

  it('says so when the copy fails (it used to do nothing)', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied') }) }, configurable: true })
    fireEvent.click(await renderWithShare())
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(expect.stringMatching(/Couldn't copy/)))
  })
})

// A plan made in the Lesson Plan Studio keeps the teacher's details (name,
// date, class, time, duration, school, sub-topic) in `meta`, and the plan JSON
// the AI returned in `data` with at most a partial header. The Word download
// from this page handed the builder the JSON alone, so the file came out with
// those header fields blank, the school heading missing and no sub-topic line,
// while the same plan on screen showed all of them.
describe('LibraryItemDetail — a studio lesson plan downloads with its saved details', () => {
  const STUDIO_PLAN = {
    id: 'gen-1',
    tool: 'lesson_plan',
    title: 'Lesson Plan - 4.6 PRESENTATION',
    html: '<article>saved page</article>',
    studioFormat: 'classic',
    meta: {
      school: 'Jemareen Academy', teacherName: 'Mahenga', date: '2026-09-07', time: '08:00',
      grade: 'Grade 4', duration: '40', subject: 'Technology Studies',
      topic: '4.6 PRESENTATION', subtopic: '4.6.1 Basics of Presentations', format: 'classic',
    },
    data: {
      schemaVersion: '3.0',
      header: { subject: 'Technology Studies', topic: '4.6 PRESENTATION' },
      topic: '4.6 PRESENTATION',
      subtopic: '4.6.1 Basics of Presentations',
      stages: [{ name: 'INTRODUCTION', teacherActivities: ['Show a slide'], learnerActivities: ['Observe'], assessmentCriteria: ['Names a slide'] }],
    },
  }

  beforeEach(async () => {
    const { downloadLessonPlanDocx } = await import('../../../engines/export-engine/lessonPlanToDocx')
    const { downloadLibraryItemViaServer } = await import('../../../utils/serverLibraryDownload')
    downloadLessonPlanDocx.mockClear()
    downloadLibraryItemViaServer.mockClear()
  })

  it('draws the plan from its own data, not the page saved with it', async () => {
    mockItem.current = { ...STUDIO_PLAN, meta: { ...STUDIO_PLAN.meta, subject: 'Technology Studies Syllabus (Grades 4-6)' } }
    const { container } = renderDetail()
    await waitFor(() => expect(container.textContent).toContain('Show a slide'))
    expect(container.querySelector('iframe[title="Lesson plan"]')).toBeNull()
    expect(container.textContent).toContain('Jemareen Academy')
    expect(container.textContent).not.toMatch(/Syllabus \(Grades/)
  })

  it('builds the file in the app from the saved details, not the server copy', async () => {
    mockItem.current = STUDIO_PLAN
    const { downloadLessonPlanDocx } = await import('../../../engines/export-engine/lessonPlanToDocx')
    const { downloadLibraryItemViaServer } = await import('../../../utils/serverLibraryDownload')
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /export .docx/i }))

    await waitFor(() => expect(downloadLessonPlanDocx).toHaveBeenCalledTimes(1))
    // The server rebuild reads neither the saved details nor the format.
    expect(downloadLibraryItemViaServer).not.toHaveBeenCalled()
    const [plan, , meta] = downloadLessonPlanDocx.mock.calls[0]
    expect(plan.header).toMatchObject({
      school: 'Jemareen Academy',
      teacherName: 'Mahenga',
      date: '2026-09-07',
      time: '08:00',
      class: 'Grade 4',
      durationMinutes: 40,
      subject: 'Technology Studies',
      topic: '4.6 PRESENTATION',
      subtopic: '4.6.1 Basics of Presentations',
    })
    expect(meta).toMatchObject({ teacherName: 'Mahenga', curriculumMode: 'cbc' })
    // The saved plan itself is left as it was.
    expect(STUDIO_PLAN.data.header).toEqual({ subject: 'Technology Studies', topic: '4.6 PRESENTATION' })
  })

  // The library named the same plan "Grade 4 Technology Studies Syllabus
  // Grades 4 6 Lesson Plan - 4.6 PRESENTATION", with no date.
  it('names the Word file and the PDF as the studio does', async () => {
    mockItem.current = {
      ...STUDIO_PLAN,
      inputs: { grade: 'G4', subject: 'Technology Studies Syllabus (Grades 4-6)', topic: '4.6 PRESENTATION' },
      meta: { ...STUDIO_PLAN.meta, subject: 'Technology Studies Syllabus (Grades 4-6)' },
    }
    const { downloadLessonPlanDocx } = await import('../../../engines/export-engine/lessonPlanToDocx')
    const { downloadLessonPlanPdf } = await import('../../../engines/export-engine/lessonPlanToPdf')
    downloadLessonPlanPdf.mockClear()
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /export .docx/i }))
    await waitFor(() => expect(downloadLessonPlanDocx).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    await waitFor(() => expect(downloadLessonPlanPdf).toHaveBeenCalledTimes(1))

    const name = 'Grade 4 Technology Studies Lesson Plan - Basics Of Presentations 7 Sep 2026'
    expect(downloadLessonPlanDocx.mock.calls[0][1]).toBe(`${name}.docx`)
    expect(downloadLessonPlanPdf.mock.calls[0][2]).toBe(`${name}.pdf`)
  })

  describe('on a phone', () => {
    const realMatchMedia = window.matchMedia
    afterEach(() => { window.matchMedia = realMatchMedia })

    it('draws the plan as one page of readable type, with its tables sliding sideways', async () => {
      window.matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })
      mockItem.current = STUDIO_PLAN
      const { container } = renderDetail()
      const flow = await screen.findByTestId('plan-flow')
      expect(flow).toHaveTextContent('Jemareen Academy')
      expect(flow).toHaveTextContent('Show a slide')
      expect(flow.querySelector('.lp-flow-table > table.lp-table')).not.toBeNull()
      expect(flow).toHaveTextContent('Slide a table sideways')
      // Not the A4 sheets, which shrink to a third of their size here.
      expect(container.querySelector('.lp-sheets')).toBeNull()
    })

    it('a wider screen keeps the A4 sheets', async () => {
      window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
      mockItem.current = STUDIO_PLAN
      const { container } = renderDetail()
      await waitFor(() => expect(container.querySelector('.lp-sheets')).not.toBeNull())
      expect(screen.queryByTestId('plan-flow')).toBeNull()
    })
  })

  it('a plan with its own editable header still downloads from the server with that header', async () => {
    const output = {
      header: { school: 'Edited School', teacherName: 'Edited Name', subject: 'Science', topic: 'Heart' },
      stages: [],
    }
    mockItem.current = { id: 'gen-1', tool: 'lesson_plan', title: 'Heart', output, meta: { teacherName: 'Old Name' } }
    const { downloadLessonPlanDocx } = await import('../../../engines/export-engine/lessonPlanToDocx')
    const { downloadLibraryItemViaServer } = await import('../../../utils/serverLibraryDownload')
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /export .docx/i }))

    await waitFor(() => expect(downloadLibraryItemViaServer).toHaveBeenCalledTimes(1))
    // The mocked server path reports "not served", so the in-app fallback runs:
    // it must hand over the plan's own header, untouched by the saved meta.
    await waitFor(() => expect(downloadLessonPlanDocx).toHaveBeenCalledTimes(1))
    expect(downloadLessonPlanDocx.mock.calls[0][0].header.teacherName).toBe('Edited Name')
    expect(downloadLessonPlanDocx.mock.calls[0][0].header.school).toBe('Edited School')
  })
})

describe('LibraryItemDetail — editing, copies and sharing', () => {
  const PRO = { id: 'teacher-1', teacherPlan: 'pro', teacherPlanExpiresAt: '2999-01-01T00:00:00Z', school: 'Matero Primary' }
  const mine = (over) => ({ ...TEST_ITEM, ...over })

  it('a saved lesson plan has Edit plan, going to its own edit page', async () => {
    mockItem.current = mine({ tool: 'lesson_plan', output: null, data: { header: {} }, html: '<p>Plan</p>' })
    renderDetail()
    expect(await screen.findByRole('link', { name: /Edit plan/ })).toHaveAttribute('href', '/teacher/lesson-plans/gen-1/edit')
  })

  it('a scheme opens in its studio, and another teacher’s document has no Edit', async () => {
    mockItem.current = mine({ tool: 'scheme_of_work', output: { header: {} } })
    const { unmount } = renderDetail()
    expect(await screen.findByRole('link', { name: /Edit scheme/ })).toHaveAttribute('href', '/teacher/generate/scheme-of-work?gen=gen-1')
    unmount()
    mockItem.current = mine({ tool: 'sba_mark_sheet', ownerUid: 'someone-else' })
    renderDetail()
    await screen.findByRole('button', { name: /export .docx/i })
    expect(screen.queryByRole('link', { name: /Edit/ })).toBeNull()
  })

  it('a teacher whose plan does not open the forecast studio still edits it here', async () => {
    mockItem.current = mine({ tool: 'weekly_forecast', output: { header: {} } })
    const { unmount } = renderDetail()
    expect(await screen.findByRole('button', { name: /Edit forecast/ })).toBeInTheDocument()
    unmount()
    mockProfile.current = PRO
    renderDetail()
    expect(await screen.findByRole('link', { name: /Edit forecast/ })).toHaveAttribute('href', '/teacher/generate/weekly-forecast?gen=gen-1')
  })

  it('an SBA sheet with a fault keeps its PDFs off and its Word copies on', async () => {
    mockProfile.current = PRO
    mockItem.current = mine({ tool: 'sba_task', output: { header: { grade: 'G4' }, questions: [{ number: 1, prompt: 'Complete the table.', marks: 2, answer: 'x' }] } })
    renderDetail()
    expect(await screen.findByRole('button', { name: /Learner copy \(PDF\)/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Teacher copy with answers \(PDF\)/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Learner copy \(Word\)/ })).toBeEnabled()
  })

  it('an SBA task downloads as a learner copy or a teacher copy, and says which', async () => {
    const { downloadSbaTaskDocx } = await import('../../../engines/export-engine/sbaTaskToDocx')
    const { downloadSbaTaskPdf } = await import('../../../engines/export-engine/sbaTaskToPdf')
    downloadSbaTaskDocx.mockClear()
    downloadSbaTaskPdf.mockClear()
    mockProfile.current = PRO
    mockItem.current = mine({ tool: 'sba_task', output: { header: { grade: 'G4' }, questions: [{ number: 1, prompt: 'Name a food.', marks: 2, answer: 'Nshima' }] } })
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /Learner copy \(Word\)/ }))
    await waitFor(() => expect(downloadSbaTaskDocx).toHaveBeenCalledTimes(1))
    expect(downloadSbaTaskDocx.mock.calls[0][2]).toEqual({ includeAnswers: false, schoolName: 'Matero Primary' })
    fireEvent.click(screen.getByRole('button', { name: /Learner copy \(PDF\)/ }))
    await waitFor(() => expect(downloadSbaTaskPdf.mock.calls[0]?.[2]?.includeAnswers).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Teacher copy with answers \(Word\)/ }))
    await waitFor(() => expect(downloadSbaTaskDocx.mock.calls[1]?.[2]?.includeAnswers).toBe(true))
    expect(screen.queryByRole('button', { name: /Export/ })).toBeNull()
  })

  it('a CBC SBA plan downloads the CBC plan, not the old one', async () => {
    const { downloadSbaPlannerDocx } = await import('../../../engines/export-engine/sbaPlannerToDocx')
    const { buildSbaPlan } = await import('../../../utils/sbaPlanner')
    downloadSbaPlannerDocx.mockClear()
    mockItem.current = mine({ tool: 'sba_plan', output: { header: { curriculum: 'cbc', subject: 'english', grade: 'G5' }, statuses: {} } })
    renderDetail()
    fireEvent.click(await screen.findByRole('button', { name: /export .docx/i }))
    await waitFor(() => expect(downloadSbaPlannerDocx).toHaveBeenCalledTimes(1))
    const cbc = buildSbaPlan('english', 'G5', {}, 'cbc')
    expect(cbc).not.toEqual(buildSbaPlan('english', 'G5', {}, 'obc'))
    expect(downloadSbaPlannerDocx.mock.calls[0][0]).toEqual({ ...cbc, statuses: {} })
  })

  it('class marks have no Share link', async () => {
    mockItem.current = mine({ tool: 'sba_mark_sheet' })
    renderDetail()
    await screen.findByRole('button', { name: /export .docx/i })
    expect(screen.queryByRole('button', { name: /Share link/ })).toBeNull()
  })

  it('a test paper downloads with the school from the profile', async () => {
    const { aiPaperToStudioDoc } = await import('../../../utils/aiPaperToSections')
    mockProfile.current = PRO
    mockItem.current = { ...ASSESSMENT_ITEM, createdAt: new Date(2025, 2, 1) }
    mockPaperConversion.current = conversionOf([readyQuestion('a')])
    aiPaperToStudioDoc.mockClear()
    await exportAssessment()
    await waitFor(() => expect(aiPaperToStudioDoc).toHaveBeenCalled())
    expect(aiPaperToStudioDoc.mock.calls[0][0].header).toMatchObject({ schoolName: 'Matero Primary', year: 2025 })
  })

  it('names the document before deleting it, then goes back to the library', async () => {
    render(
      <MemoryRouter initialEntries={['/teacher/library/gen-1']}>
        <Routes>
          <Route path="/teacher/library" element={<p>The library</p>} />
          <Route path="/teacher/library/:id" element={<LibraryItemDetail />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Delete this document?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Grade 6 Fractions Exercise')
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    expect(await screen.findByText('The library')).toBeInTheDocument()
  })
})

describe('LibraryItemDetail — an admin reading a teacher\u2019s document', () => {
  afterEach(() => { mockProfile.isAdmin = false })

  const scheme = {
    id: 'gen-s', tool: 'worksheet', title: 'Soils', ownerUid: 'teacher-9',
    output: { header: { subject: 'integrated_science' }, questions: [] },
    inputs: { subject: 'integrated_science' }, createdAt: null, status: 'ready',
  }

  it('says whose it is, names the subject, and hides the owner\u2019s buttons', async () => {
    mockProfile.isAdmin = true
    mockItem.current = scheme
    renderDetail()
    expect(await screen.findByText('Mary Phiri')).toBeInTheDocument()
    expect(screen.getByText('Integrated Science')).toBeInTheDocument()
    expect(screen.queryByText(/Share link/)).toBeNull()
    expect(screen.queryByText(/Edit details/)).toBeNull()
    expect(screen.queryByText(/Generate similar/)).toBeNull()
    fireEvent.click(screen.getByText(/Delete/))
    expect(screen.getByText(/belongs to Mary Phiri/)).toBeInTheDocument()
  })

  it('leaves the owner\u2019s own page as it was', async () => {
    mockItem.current = { ...scheme, ownerUid: 'teacher-1' }
    renderDetail()
    expect(await screen.findByText(/Share link/)).toBeInTheDocument()
    expect(screen.queryByText(/Made by/)).toBeNull()
  })
})
