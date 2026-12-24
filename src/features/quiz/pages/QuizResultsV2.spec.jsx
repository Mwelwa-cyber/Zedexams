/**
 * Regression tests for QuizResultsV2.jsx — guards the pass-state celebration
 * (POLISH_PLAN item 2F). A learner who scores at or above the pass mark (50%)
 * should see the confetti burst over the score card; a learner below it should
 * not; and the burst must be skipped entirely when the OS asks for reduced
 * motion.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// firebase/config.js runs initializeApp at import time — stub it so the
// component tree can import without a real Firebase project.
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

const mockGetResultById = vi.fn()
const mockGetQuestions = vi.fn()
const mockGetQuizById = vi.fn()
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getResultById: mockGetResultById,
    getQuestions: mockGetQuestions,
    getQuizById: mockGetQuizById,
  }),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { role: 'learner' } }),
}))

vi.mock('../../../hooks/useSoundEffects', () => ({
  default: () => ({
    isMuted: false,
    toggleMute: vi.fn(),
    playSuccess: vi.fn(),
    playClick: vi.fn(),
    playWarning: vi.fn(),
    playCheer: vi.fn(),
    playRight: vi.fn(),
    playWrong: vi.fn(),
    playCue: vi.fn(),
    playFinish: vi.fn(),
    primeSounds: vi.fn(),
  }),
}))

// Heavy / unrelated leaves — stub to keep the render light.
vi.mock('../../../editor/RichContent', () => ({ default: () => null, getRichPlainText: () => '' }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramSvg', () => ({ default: () => null }))
vi.mock('../../../utils/aiAssistant', () => ({ explainQuizAnswer: vi.fn() }))

// Up next reads one subject's notes and the topic-quiz catalog. Both default
// to "nothing found", which is what every test above this feature relied on.
const mockNotes = vi.fn()
const mockCatalog = vi.fn()
vi.mock('../../notes', () => ({ fetchLearnerNotesForSubject: (...a) => mockNotes(...a) }))
vi.mock('../../../utils/topicQuizCatalog.js', () => ({ getTopicCatalog: (...a) => mockCatalog(...a) }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({ resultId: 'r1' }) }
})

import QuizResultsV2 from './QuizResultsV2'
import { leaveResultHandoff, _clearResultHandoffs } from '../lib/resultHandoff.js'
import { trackResultSync, _resetResultSyncRegistry } from '../../../hooks/firestore/resultOutbox.js'

// 🎊 appears only in the celebration overlay — none of the score messages
// (🏆 / 👏 / 💪 / 📖) use it, so it's an unambiguous marker for "did the
// confetti render?".
const CONFETTI_MARKER = '🎊'

function setupResult(percentage, over = {}) {
  mockGetResultById.mockResolvedValue({
    quizId: 'q1', percentage, score: percentage, totalMarks: 100,
    grade: 7, subject: 'Mathematics', mode: 'practice', timeSpent: 60,
    answers: {}, topicScores: {}, ...over,
  })
  mockGetQuizById.mockResolvedValue({ passages: [] })
  mockGetQuestions.mockResolvedValue([])
}

function renderResults() {
  return render(<MemoryRouter><QuizResultsV2 /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks(); vi.unstubAllGlobals()
  mockNotes.mockResolvedValue([])
  mockCatalog.mockResolvedValue({ grades: [] })
})

describe('QuizResultsV2 — pass-state celebration', () => {
  it('shows the confetti burst when the learner passes (well above the mark)', async () => {
    setupResult(80)
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.getByText(CONFETTI_MARKER)).toBeInTheDocument()
  })

  it('shows the confetti burst at exactly the 50% pass threshold', async () => {
    setupResult(50)
    renderResults()
    await waitFor(() => expect(screen.getByText('Getting There!')).toBeInTheDocument())
    expect(screen.getByText(CONFETTI_MARKER)).toBeInTheDocument()
  })

  it('does NOT show the celebration below the pass mark', async () => {
    setupResult(35)
    renderResults()
    await waitFor(() => expect(screen.getByText('Keep Practicing!')).toBeInTheDocument())
    expect(screen.queryByText(CONFETTI_MARKER)).not.toBeInTheDocument()
  })

  it('skips the celebration when the learner prefers reduced motion', async () => {
    // Stubbed global is auto-restored by vi.unstubAllGlobals() in beforeEach.
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    setupResult(90)
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.queryByText(CONFETTI_MARKER)).not.toBeInTheDocument()
  })
})

describe('QuizResultsV2 — the Time stat', () => {
  // The Assessment Engine writes `timeSpent: null` when an attempt's start was
  // never recorded, rather than the old path's 0 — an honest absence instead of
  // a duration that reads as measured (the approved deviation in
  // src/engines/assessment-engine/persist/resultDocument.js). This component
  // read `result.timeSpent ? … : 0`, which would have shown a learner a
  // confident "0m 0s" for a duration nobody measured.

  it('renders a measured duration', async () => {
    setupResult(80, { timeSpent: 125 })
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.getByText('2m 5s')).toBeInTheDocument()
  })

  it('renders an UNKNOWN duration as —, never as a zero', async () => {
    setupResult(80, { timeSpent: null })
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByText('0m 0s')).not.toBeInTheDocument()
  })

  it('treats a MISSING field as unknown too', async () => {
    // Legacy documents predate the field entirely.
    setupResult(80, { timeSpent: undefined })
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('still renders a stored 0 as "0m 0s" — a real zero is not an absence', async () => {
    // Every result written before the engine records 0 for "unknown".
    // Re-interpreting those would change what is displayed for records already
    // in Firestore, which is a separate decision from what the engine writes.
    setupResult(80, { timeSpent: 0 })
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(screen.getByText('0m 0s')).toBeInTheDocument()
  })
})

describe('QuizResultsV2 — send to my parent', () => {
  const hrefText = () => decodeURIComponent(
    screen.getByTestId('share-with-parent').getAttribute('href').split('text=')[1],
  )

  it('offers one button whose message names the score, subject and weakest topic', async () => {
    setupResult(60, { topicScores: { Fractions: { correct: 1, total: 4 }, Decimals: { correct: 4, total: 4 } } })
    renderResults()
    await waitFor(() => expect(screen.getByText('Good Job!')).toBeInTheDocument())
    expect(screen.getAllByTestId('share-with-parent')).toHaveLength(1)
    expect(hrefText()).toBe(
      'Hello 👋 I scored 60% in Mathematics on ZedExams today.\nI want to practise more: Fractions.\nzedexams.com',
    )
  })

  it('is not offered while the result is still provisional', async () => {
    setupResult(60, { gradingStatus: 'pending' })
    renderResults()
    await waitFor(() => expect(screen.getByText('Good Job!')).toBeInTheDocument())
    expect(screen.queryByTestId('share-with-parent')).toBeNull()
  })
})

describe('QuizResultsV2 — up next', () => {
  const weak = { topicScores: { Fractions: { correct: 1, total: 4 }, Decimals: { correct: 4, total: 4 } } }
  const catalog = {
    grades: [{
      grade: '7',
      subjects: [{
        subject: 'Mathematics', slug: 'mathematics',
        topics: [{ key: 'fractions', label: 'Fractions', count: 12, freeCount: 6 }],
      }],
    }],
  }
  const ready = () => waitFor(() => expect(screen.getByText('Good Job!')).toBeInTheDocument())

  it('offers the note and the topic quiz for the weakest topic', async () => {
    mockNotes.mockResolvedValue([{ id: 'n1', title: 'Fractions', noteFormat: 'study' }])
    mockCatalog.mockResolvedValue(catalog)
    setupResult(60, weak)
    renderResults()
    const card = await screen.findByTestId('quiz-up-next')
    expect(card).toHaveTextContent('Work on Fractions')
    expect(card).toHaveTextContent('You got 1 of 4 on this topic.')
    expect(mockNotes).toHaveBeenCalledWith({ grade: 7, subject: 'Mathematics' })

    fireEvent.click(screen.getByRole('button', { name: /read the note/i }))
    expect(mockNavigate).toHaveBeenLastCalledWith('/notes/n1')
    fireEvent.click(screen.getByRole('button', { name: /practise past-paper questions/i }))
    expect(mockNavigate).toHaveBeenLastCalledWith('/take-quiz?subject=mathematics&topic=fractions')
  })

  it('offers the topic quiz alone when there is no note on the topic', async () => {
    mockNotes.mockResolvedValue([{ id: 'n9', title: 'Fractions and decimals', noteFormat: 'study' }])
    mockCatalog.mockResolvedValue(catalog)
    setupResult(60, weak)
    renderResults()
    await screen.findByTestId('quiz-up-next')
    expect(screen.queryByRole('button', { name: /read the note/i })).toBeNull()
    expect(screen.getByRole('button', { name: /practise past-paper questions/i })).toBeInTheDocument()
  })

  it('still offers the note when the catalog cannot be read', async () => {
    mockNotes.mockResolvedValue([{ id: 'n1', title: 'Fractions', noteFormat: 'study' }])
    mockCatalog.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setupResult(60, weak)
    renderResults()
    await screen.findByTestId('quiz-up-next')
    expect(screen.getByRole('button', { name: /read the note/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /practise past-paper questions/i })).toBeNull()
    warn.mockRestore()
  })

  it('shows no card when nothing specific matches the weak topic', async () => {
    setupResult(60, weak)
    renderResults()
    await ready()
    await waitFor(() => expect(mockCatalog).toHaveBeenCalled())
    expect(screen.queryByTestId('quiz-up-next')).toBeNull()
    expect(screen.getByRole('button', { name: /more quizzes/i })).toBeInTheDocument()
  })

  it('reads nothing when no topic is weak', async () => {
    setupResult(60, { topicScores: { Decimals: { correct: 4, total: 4 } } })
    renderResults()
    await ready()
    expect(mockNotes).not.toHaveBeenCalled()
    expect(mockCatalog).not.toHaveBeenCalled()
  })

  it('reads nothing while the result is provisional', async () => {
    setupResult(60, { ...weak, gradingStatus: 'pending' })
    renderResults()
    await ready()
    expect(mockNotes).not.toHaveBeenCalled()
    expect(screen.queryByTestId('quiz-up-next')).toBeNull()
  })
})

describe('QuizResultsV2 — straight after submit on a weak network', () => {
  // The runner leaves the finished result, quiz and questions in memory, so
  // the score must show without waiting on any read — on a weak connection
  // those reads were most of the minute a learner waited for their score.
  beforeEach(() => { _clearResultHandoffs(); _resetResultSyncRegistry() })

  function leaveHandoff(percentage) {
    leaveResultHandoff('r1', {
      result: {
        id: 'r1', quizId: 'q1', percentage, score: percentage, totalMarks: 100,
        grade: 7, subject: 'Mathematics', mode: 'practice', timeSpent: 60,
        answers: {}, topicScores: {},
      },
      quiz: { passages: [] },
      questionDocs: [],
    })
  }

  it('shows the score from the handoff with no Firestore reads', async () => {
    leaveHandoff(80)
    renderResults()
    expect(screen.getByText('Excellent!')).toBeInTheDocument()
    expect(mockGetResultById).not.toHaveBeenCalled()
    expect(mockGetQuizById).not.toHaveBeenCalled()
    expect(mockGetQuestions).not.toHaveBeenCalled()
    _clearResultHandoffs()
  })

  it('says the score is kept on the phone until the server has it, then stops saying so', async () => {
    leaveHandoff(70)
    let ack
    trackResultSync('r1', new Promise((r) => { ack = r }))
    renderResults()
    expect(screen.getByText(/saved on this phone/i)).toBeInTheDocument()
    ack()
    await waitFor(() => expect(screen.queryByText(/saved on this phone/i)).toBeNull())
    expect(screen.queryByText(/couldn’t send this result/i)).toBeNull()
    _clearResultHandoffs()
  })

  it('tells the learner plainly when the server refused the result', async () => {
    leaveHandoff(70)
    trackResultSync('r1', Promise.reject(new Error('refused')))
    renderResults()
    await waitFor(() => expect(screen.getByText(/couldn’t send this result yet/i)).toBeInTheDocument())
    _clearResultHandoffs()
  })

  it('a reload (no handoff) still reads the result, preferring the phone’s copy when the server is slow', async () => {
    setupResult(80)
    renderResults()
    await waitFor(() => expect(screen.getByText('Excellent!')).toBeInTheDocument())
    expect(mockGetResultById).toHaveBeenCalledWith('r1', { preferCache: true, strict: true })
    expect(screen.queryByText(/saved on this phone/i)).toBeNull()
  })
})
