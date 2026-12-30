/**
 * Behaviour tests for QuizRunnerV2.jsx — the learner quiz-taking runner.
 *
 * QuizRunnerV2 is one of the largest, highest-traffic learner components and
 * previously had no component-level coverage. These tests guard its state
 * machine and the recoverable dead-ends that used to blank the screen:
 *   - loading / error / empty-quiz states,
 *   - the paywall redirect for non-demo quizzes,
 *   - the pre-quiz start card (mode selection + premium lock),
 *   - starting a practice quiz,
 *   - auto-resuming a saved in-progress session.
 *
 * The Firestore hooks, subscription/auth context, and heavy visual leaves are
 * stubbed; the real section builder (buildQuizDisplaySections) and the real
 * ErrorState are kept so the tests exercise genuine wiring rather than mocks.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '../../../contexts/ThemeContext'

// firebase/config.js runs initializeApp at import time — stub it so the tree
// imports without a real Firebase project.
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

const mockGetQuizById = vi.fn()
const mockGetQuestions = vi.fn()
const mockSaveResult = vi.fn()
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({
    getQuizById: mockGetQuizById,
    getQuestions: mockGetQuestions,
    saveResult: mockSaveResult,
  }),
}))

let mockCurrentUser = { uid: 'learner-1' }
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockCurrentUser }),
}))

let mockSubscription = { canUseExamMode: true, canAccessFullContent: true }
vi.mock('../../../hooks/useSubscription', () => ({
  useSubscription: () => mockSubscription,
}))

vi.mock('../../../contexts/DataSaverContext', () => ({
  useDataSaver: () => ({ dataSaver: false }),
}))

const mockLoadQuizSession = vi.fn()
vi.mock('../../../hooks/useQuizPersistence', () => ({
  saveQuizSession: vi.fn(),
  loadQuizSession: (...args) => mockLoadQuizSession(...args),
  clearQuizSession: vi.fn(),
}))

// Network / AI leaf — never call the real checker in a unit test. Kept behind a
// handle so tests can make it resolve (online) or reject (offline).
const mockCheckAnswerWithAI = vi.fn()
vi.mock('../../../utils/geminiChecker', () => ({ checkAnswerWithAI: (...a) => mockCheckAnswerWithAI(...a) }))

// examService.js calls getFunctions(app) at import time; QuizRunnerV2 only
// pulls two pure grading helpers from it, so stub the module.
vi.mock('../../../utils/examService', () => ({
  numericMatches: () => false,
  hotspotMatches: () => false,
}))

// Heavy or firebase-touching visual leaves — stub to null so the render is
// light and self-contained. RichContent must keep its named export.
vi.mock('../../../editor/RichContent', () => ({
  default: ({ value }) => <span>{typeof value === 'string' ? value : ''}</span>,
  getRichPlainText: (v) => (typeof v === 'string' ? v : ''),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramSvg', () => ({ default: () => null }))
vi.mock('../../../shared/components/ZoomableImage', () => ({ default: () => null }))
vi.mock('../../../shared/components/ExtraQuestionImages', () => ({ default: () => null }))
// The start card's subject picture comes through Home's front door, which
// reaches Firebase. Only the picture helpers are needed here.
vi.mock('../../learnerHome', () => ({ subjectIdOf: () => null, subjectPictureUrl: () => null }))
const mockRequestUnlock = vi.fn()
vi.mock('../../../services/entitlements', () => ({ useUnlockFlow: () => ({ requestUnlock: mockRequestUnlock }) }))

const mockNavigate = vi.fn()
let searchParamsValue = ''
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ quizId: 'quiz-1' }),
    useSearchParams: () => [new URLSearchParams(searchParamsValue)],
  }
})

import QuizRunnerV2 from './QuizRunnerV2'
import { peekResultHandoff } from '../lib/resultHandoff.js'
import { tapClock } from '../../../shared/hooks/useTapGuard'

// Every look at the clock is a second later, so taps here are never a double
// tap. `freeze()` stops it, to make one.
let clock = 0
let step = 1000
const freeze = () => { step = 0 }
const wait = () => { clock += 1000 }

function mcq(overrides = {}) {
  return {
    id: overrides.id || 'q1',
    type: 'mcq',
    text: 'What is 2 + 2?',
    options: ['3', '4', '5', '6'],
    correctAnswer: 1,
    marks: 1,
    order: 0,
    ...overrides,
  }
}

function shortAnswer(overrides = {}) {
  return {
    id: 'q1',
    type: 'short_answer',
    text: 'Name the process plants use to make food.',
    correctAnswer: 'photosynthesis',
    marks: 1,
    order: 0,
    ...overrides,
  }
}

function quizDoc(overrides = {}) {
  return {
    id: 'quiz-1',
    title: 'Addition Basics',
    subject: 'Mathematics',
    grade: 4,
    term: 1,
    isDemo: true,
    passages: [],
    ...overrides,
  }
}

// The runner's header carries the reading-theme picker, which reads the real
// ThemeProvider — the app mounts one above every route, so rendering the
// runner without it would be testing an arrangement that never ships.
function renderRunner() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <QuizRunnerV2 />
      </ThemeProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  step = 1000
  vi.spyOn(tapClock, 'now').mockImplementation(() => { clock += step; return clock })
  mockCurrentUser = { uid: 'learner-1' }
  mockSubscription = { canUseExamMode: true, canAccessFullContent: true }
  searchParamsValue = ''
  mockLoadQuizSession.mockReturnValue(null)
  mockCheckAnswerWithAI.mockResolvedValue({ correct: true, feedback: 'Great' })
})

describe('QuizRunnerV2 — load states', () => {
  it('shows the loading state before the quiz resolves', async () => {
    // never-resolving promises keep the component in its loading branch
    mockGetQuizById.mockReturnValue(new Promise(() => {}))
    mockGetQuestions.mockReturnValue(new Promise(() => {}))
    renderRunner()
    // The way back is there from the first moment, before anything has loaded.
    expect(screen.getByRole('button', { name: 'Back to All quizzes' })).toBeInTheDocument()
    expect(await screen.findByText('Loading quiz…')).toBeInTheDocument()
  })

  it('renders the friendly "Quiz Not Available" error when the quiz is missing', async () => {
    mockGetQuizById.mockResolvedValue(null)
    mockGetQuestions.mockResolvedValue([])
    renderRunner()
    expect(await screen.findByText('Quiz Not Available')).toBeInTheDocument()
  })

  it('renders a recoverable empty state when the quiz has no questions', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([])
    renderRunner()
    // Said at once, instead of a Start button that leads to nothing.
    expect(await screen.findByText('This quiz has no questions yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Take a quiz' })).toHaveAttribute('href', '/take-quiz')
    expect(screen.getByRole('button', { name: 'Back to All quizzes' })).toBeInTheDocument()
  })
})

describe('QuizRunnerV2 — access control', () => {
  it('redirects a locked learner away from a non-demo quiz', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc({ isDemo: false }))
    mockGetQuestions.mockResolvedValue([mcq()])
    mockSubscription = { canUseExamMode: false, canAccessFullContent: false }
    renderRunner()
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/quizzes/all',
        expect.objectContaining({ replace: true, state: { blocked: true } }),
      ),
    )
    // The pre-quiz card must never render against the null quiz left behind by
    // the redirect path — we hold the loading visual instead of crashing.
    expect(screen.queryByRole('button', { name: /Start Practice/i })).not.toBeInTheDocument()
    expect(await screen.findByText('Loading quiz…')).toBeInTheDocument()
  })

  it('lets a locked learner into a demo quiz', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc({ isDemo: true }))
    mockGetQuestions.mockResolvedValue([mcq()])
    mockSubscription = { canUseExamMode: false, canAccessFullContent: false }
    renderRunner()
    expect(await screen.findByText('Addition Basics')).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})

describe('QuizRunnerV2 — pre-quiz start card', () => {
  it('shows the quiz meta and locks exam mode for non-premium learners', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    mockSubscription = { canUseExamMode: false, canAccessFullContent: true }
    renderRunner()
    expect(await screen.findByText('Addition Basics')).toBeInTheDocument()
    expect(screen.getByText(/Mathematics · Grade 4 · Term 1/)).toBeInTheDocument()
    // A locked Exam says so in words, and a tap on it opens the unlock sheet
    // (it used to do nothing at all). Practice stays the one that is picked.
    const exam = screen.getByRole('button', { name: /Exam.*Premium/ })
    fireEvent.click(exam)
    expect(mockRequestUnlock).toHaveBeenCalledWith('FULL_ACCESS', { screen: 'quiz-exam' })
    expect(screen.getByRole('button', { name: 'Start practice' })).toBeInTheDocument()
  })

  it('goes back from the start card, and says which way to do the quiz is picked', async () => {
    mockGetQuizById.mockResolvedValue({ ...quizDoc(), totalMarks: 2, duration: 20 })
    mockGetQuestions.mockResolvedValue([mcq(), mcq({ id: 'q2', order: 1 })])
    renderRunner()
    expect(await screen.findByText('2 questions, 2 marks')).toBeInTheDocument()
    const practice = screen.getByRole('button', { name: /^Practice/ })
    const exam = screen.getByRole('button', { name: /^Exam/ })
    expect(practice).toHaveAttribute('aria-pressed', 'true')
    expect(exam).toHaveTextContent('20 minutes on the clock')
    fireEvent.click(exam)
    expect(exam).toHaveAttribute('aria-pressed', 'true')
    expect(practice).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Start exam' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to All quizzes' }))
    expect(mockNavigate).toHaveBeenCalledWith('/quizzes/all', { replace: true })
  })

  it('starts a practice quiz and shows the first question', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    renderRunner()
    const startBtn = await screen.findByRole('button', { name: /Start Practice/i })
    fireEvent.click(startBtn)
    expect(await screen.findByText('What is 2 + 2?')).toBeInTheDocument()
  })

  // The quiz question look (2026-12-20): the top bar says where the learner
  // is, Zed says how far they have got, and there is a visible way out.
  it('shows the question count, Zed\'s line and a way out', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    renderRunner()
    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    expect(screen.getByText('Question 1 of 1')).toBeInTheDocument()
    expect(screen.getByText('Take your time. Read every choice before you pick.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Leave this quiz' }))
    expect(await screen.findByText('Leave this quiz?')).toBeInTheDocument()
  })
})

describe('QuizRunnerV2 — answering', () => {
  // The runner renders its MCQ options as <button className="zx-opt"> with
  // data-selected / data-correct / data-wrong attributes (the OptionButton
  // component). We drive those buttons directly to exercise the real
  // pick → reveal → grade path rather than any mock.

  // Helper: grab the option buttons in on-screen order (A, B, C, D → indices).
  function optionButtons(container) {
    return Array.from(container.querySelectorAll('.zx-opt'))
  }

  // Regression: the schema admits up to 20 options and past-paper import
  // produces up to 10, but this runner labelled choices with a literal
  // ['A','B','C','D'][i] — so a fifth option printed "undefined" as its letter.
  it('labels a five-option question A-E, never undefined', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([
      mcq({ options: ['3', '4', '5', '6', '7'], correctAnswer: 1 }),
    ])
    const { container } = renderRunner()
    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    const opts = optionButtons(container)
    expect(opts).toHaveLength(5)
    expect(opts.map((o) => o.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('A'), expect.stringContaining('E'),
      ]),
    )
    expect(container.textContent).not.toContain('undefined')
  })

  it('marks the clicked option as selected in exam mode', async () => {
    // We resume straight into an exam session (no endTime → the countdown
    // effect early-returns, so nothing auto-submits) to land on the running
    // question without the pre-quiz card.
    //
    // This used to be the ONLY mode where data-selected stayed true after a
    // tap — practice revealed immediately and the selection flipped back to
    // false. That is no longer true, by the §10.0 decision; the practice case
    // is the test directly below.
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    mockLoadQuizSession.mockReturnValue({
      mode: 'exam',
      answers: {},
      flagged: {},
      revealed: {},
      shortText: {},
      aiResults: {},
      activeSectionIndex: 0,
      startTime: 1,
    })
    const { container } = renderRunner()

    await screen.findByText('What is 2 + 2?')
    const opts = optionButtons(container)
    expect(opts).toHaveLength(4)

    // Tap option A ('3'); exam mode records the choice without revealing.
    fireEvent.click(opts[0])
    expect(opts[0]).toHaveAttribute('data-selected', 'true')
    // A sibling stays unselected, and nothing is revealed yet.
    expect(opts[1]).toHaveAttribute('data-selected', 'false')
    // A screen reader hears which one is chosen too.
    expect(opts[0]).toHaveAttribute('aria-pressed', 'true')
    expect(opts[1]).toHaveAttribute('aria-pressed', 'false')
    expect(opts[0]).toHaveAttribute('data-correct', 'false')
    expect(opts[1]).toHaveAttribute('data-wrong', 'false')
  })

  it('keeps the picked row marked as selected THROUGH the reveal', async () => {
    // The §10.0 `selected` divergence, decided 2026-08-14: all three renderers
    // now keep the selection after reveal. This card was the only one that
    // cleared it, and it could do so only because it takes `wrong` as a
    // separate prop — `PublicQuizRunner`'s card and `buildChoiceRows` both
    // DERIVE the ✗ from `selected`, so clearing it there deletes the marker.
    //
    // What it buys the learner: on a correct row the ✓ appears whether or not
    // they chose it, so the retained selection is the only thing that says
    // "and this was your answer" without scanning every other row for a ✗.
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()]) // correctAnswer: 1
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    fireEvent.click(optionButtons(container)[1])
    const revealed = optionButtons(container)
    expect(revealed[1]).toHaveAttribute('data-selected', 'true')
    expect(revealed[1]).toHaveAttribute('data-correct', 'true')
    // Only the picked row — this is not "everything is selected now".
    expect(revealed[0]).toHaveAttribute('data-selected', 'false')
    expect(revealed[2]).toHaveAttribute('data-selected', 'false')
  })

  it('and keeps it on a WRONG pick, where it is the row the learner chose', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()]) // correctAnswer: 1
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    fireEvent.click(optionButtons(container)[0])
    const revealed = optionButtons(container)
    expect(revealed[0]).toHaveAttribute('data-selected', 'true')
    expect(revealed[0]).toHaveAttribute('data-wrong', 'true')
    // The key is highlighted but was NOT the learner's choice, and the two
    // states are distinguishable — which is the whole point of the decision.
    expect(revealed[1]).toHaveAttribute('data-correct', 'true')
    expect(revealed[1]).toHaveAttribute('data-selected', 'false')
  })

  it('reveals the correct option when a learner picks it in practice mode', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()]) // correctAnswer: 1 → option B ('4')
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    // Click the correct option (index 1). Practice mode reveals instantly.
    fireEvent.click(optionButtons(container)[1])
    expect(optionButtons(container)[1]).toHaveAttribute('data-correct', 'true')
    // The celebratory reveal panel confirms the correct answer to the learner.
    expect(await screen.findByText(/Correct! Well done!/i)).toBeInTheDocument()
  })

  it('flags a wrong pick and still highlights the correct option in practice mode', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()]) // correctAnswer: 1
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    // Click a wrong option (index 0 = 'A'/'3'). Reveal marks it wrong AND
    // points the learner at the correct option (index 1).
    fireEvent.click(optionButtons(container)[0])
    const revealed = optionButtons(container)
    expect(revealed[0]).toHaveAttribute('data-wrong', 'true')
    expect(revealed[1]).toHaveAttribute('data-correct', 'true')
    expect(await screen.findByText(/Not quite/i)).toBeInTheDocument()
  })

  it('says the right answer and the explanation once, in one box under the choices', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq({ explanation: 'Two and two make four.' })])
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')
    fireEvent.click(optionButtons(container)[0])

    expect(await screen.findAllByText('Two and two make four.')).toHaveLength(1)
    const box = container.querySelector('#quiz-feedback-q1')
    expect(box).toHaveTextContent('Not quite.')
    expect(box).toHaveTextContent('The right answer is 4')
    expect(box).toHaveTextContent('Two and two make four.')
    // The one character is inside that box, so nothing covers the choices.
    const characters = container.querySelectorAll('[data-character]')
    expect(characters).toHaveLength(1)
    expect(box.contains(characters[0])).toBe(true)
  })

  it('leaves the term and the minutes off the cover when the quiz has none', async () => {
    mockGetQuizById.mockResolvedValue({ ...quizDoc(), term: '', duration: undefined, questionCount: 1 })
    mockGetQuestions.mockResolvedValue([mcq()])
    renderRunner()

    await screen.findByRole('button', { name: /Start Practice/i })
    expect(screen.getByText('Mathematics · Grade 4')).toBeInTheDocument()
    expect(screen.getByText('1 question')).toBeInTheDocument()
    expect(screen.queryByText('—')).toBeNull()
  })

  it('advances through a two-question quiz with Next and reaches the review', async () => {
    // Two single-MCQ sections so a Next control exists (a one-question quiz
    // goes straight to Finish quiz).
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([
      mcq({ id: 'q1', order: 0, text: 'What is 2 + 2?' }),
      mcq({ id: 'q2', order: 1, text: 'What is 3 + 3?', options: ['5', '6', '7', '8'], correctAnswer: 1 }),
    ])
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    // Answer Q1, then advance.
    fireEvent.click(optionButtons(container)[1])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))

    // Q2 is now on screen; being the last section, the main button is Finish quiz.
    expect(await screen.findByText('What is 3 + 3?')).toBeInTheDocument()
    fireEvent.click(optionButtons(container)[1])
    const submitBtn = screen.getByRole('button', { name: 'Finish quiz' })
    fireEvent.click(submitBtn)

    // The pre-submit review screen appears rather than submitting straight away.
    expect(await screen.findByText('Review your answers')).toBeInTheDocument()
  })

  it('gives the third right answer in a row to Zing, and starts again after a wrong one', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue(['q1', 'q2', 'q3', 'q4'].map((id, order) => mcq({ id, order, text: `Sum ${id}` })))
    const { container } = renderRunner()
    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    const answer = async (id, option) => {
      await screen.findByText(`Sum ${id}`)
      fireEvent.click(optionButtons(container)[option])
      return container.querySelector(`#quiz-feedback-${id}`)
    }
    expect(await answer('q1', 1)).not.toHaveTextContent(/in a row/)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await answer('q2', 1)).not.toHaveTextContent(/in a row/)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    const third = await answer('q3', 1)
    expect(third).toHaveTextContent('Correct! Well done! 3 in a row!')
    expect(third.querySelector('.zing-friend')).toHaveAttribute('data-act', 'three')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await answer('q4', 0)).not.toHaveTextContent(/in a row/)
  })

  it('lets the learner skip an unanswered question and submit from anywhere', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([
      mcq({ id: 'q1', order: 0, text: 'What is 2 + 2?' }),
      mcq({ id: 'q2', order: 1, text: 'What is 3 + 3?', options: ['5', '6', '7', '8'], correctAnswer: 1 }),
    ])
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    // Skip Q1 (unanswered) — Next advances with no blocking error. Practice has
    // no timer, so a hard block here would be a permanent dead-end.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('What is 3 + 3?')).toBeInTheDocument()
    expect(screen.queryByText(/answer this question before/i)).not.toBeInTheDocument()

    // Answer Q2 so only the deliberately-skipped Q1 remains unanswered.
    fireEvent.click(optionButtons(container)[1])

    // Submit is reachable even though Q1 was never answered.
    fireEvent.click(screen.getByRole('button', { name: 'Finish quiz' }))
    expect(await screen.findByText('Review your answers')).toBeInTheDocument()
    // The review screen honestly reports the skipped question as unanswered.
    expect(screen.getByText(/1 unanswered question will be marked incorrect/)).toBeInTheDocument()
  })

  it('keeps Submit reachable on a non-final section so practice can never dead-end', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([
      mcq({ id: 'q1', order: 0 }),
      mcq({ id: 'q2', order: 1, text: 'Second' }),
    ])
    renderRunner()
    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')
    // On question 1 of 2 there is one main button, no way back to a question
    // that is not there, and the list of all questions, which holds Finish.
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Finish quiz' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^See all questions/ }))
    expect(await screen.findByRole('button', { name: /Finish quiz ✓/ })).toBeInTheDocument()
  })

  it('a double tap never answers, skips or finishes', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([
      mcq({ id: 'q1', order: 0 }),
      mcq({ id: 'q2', order: 1, text: 'Second', options: ['5', '6', '7', '8'] }),
      mcq({ id: 'q3', order: 2, text: 'Third', options: ['9', '10', '11', '12'] }),
    ])
    const { container } = renderRunner()
    const start = await screen.findByRole('button', { name: /Start Practice/i })
    freeze()
    // Start, then a tap on the answer that is now under the finger.
    fireEvent.click(start)
    fireEvent.click(optionButtons(container)[1])
    expect(optionButtons(container)[1]).toHaveAttribute('data-selected', 'false')
    wait()
    // Next, twice: question 2, not question 3.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
    wait()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    wait()
    // Finish quiz, twice: the list opens, and nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: 'Finish quiz' }))
    fireEvent.click(screen.getByRole('button', { name: /Finish quiz ✓/ }))
    expect(mockSaveResult).not.toHaveBeenCalled()
  })

  it('submits the quiz — saveResult is called with a sensible payload and the app navigates to results', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()]) // single question → Finish quiz directly
    mockSaveResult.mockResolvedValue('result-99')
    const { container } = renderRunner()

    fireEvent.click(await screen.findByRole('button', { name: /Start Practice/i }))
    await screen.findByText('What is 2 + 2?')

    // Answer the only question correctly, then open the review screen and finish.
    fireEvent.click(optionButtons(container)[1])
    fireEvent.click(screen.getByRole('button', { name: 'Finish quiz' }))
    fireEvent.click(await screen.findByRole('button', { name: /Finish quiz ✓/ }))

    // saveResult receives the graded payload (server-authoritative scoring
    // re-grades from the question key, so a correct MCQ → 100%).
    await waitFor(() =>
      expect(mockSaveResult).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'learner-1',
          quizId: 'quiz-1',
          quizTitle: 'Addition Basics',
          mode: 'practice',
          score: 1,
          totalMarks: 1,
          percentage: 100,
        }),
      ),
    )
    // …and we route to the results page for the returned id.
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/results/result-99', { replace: true }))
    // The results page gets the score, quiz and questions in memory, so it
    // shows the percentage without reading them back over the network.
    const handoff = peekResultHandoff('result-99')
    expect(handoff?.result).toEqual(expect.objectContaining({ id: 'result-99', percentage: 100, quizId: 'quiz-1' }))
    expect(handoff?.questionDocs).toHaveLength(1)
    // The quiz loads prefer this phone's copy when the server is slow.
    expect(mockGetQuizById).toHaveBeenCalledWith('quiz-1', { preferCache: true, strict: true })
    expect(mockGetQuestions).toHaveBeenCalledWith('quiz-1', { preferCache: true, strict: true })
  })
})

describe('QuizRunnerV2 — session resume', () => {
  it('auto-resumes an in-progress saved session straight into the running view', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    mockLoadQuizSession.mockReturnValue({
      mode: 'practice',
      answers: {},
      flagged: {},
      revealed: {},
      shortText: {},
      aiResults: {},
      activeSectionIndex: 0,
      startTime: 1,
    })
    renderRunner()
    // No "Start Practice" pre-quiz button — the runner jumps to the question.
    expect(await screen.findByText('What is 2 + 2?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start Practice/i })).not.toBeInTheDocument()
    // Opts into includeExpired so a lapsed exam is recovered + auto-submitted
    // rather than silently dropped.
    expect(mockLoadQuizSession).toHaveBeenCalledWith('quiz-1', 'learner-1', { includeExpired: true })
  })

  it('recovers a lapsed exam by auto-submitting the saved answers instead of losing them', async () => {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq({ id: 'q1' })])
    mockSaveResult.mockResolvedValue('result-9')
    // An exam whose deadline passed while the app was closed — the persistence
    // layer now hands it back flagged `expired` rather than returning null.
    mockLoadQuizSession.mockReturnValue({
      mode: 'exam',
      answers: { q1: 1 },
      flagged: {},
      revealed: {},
      shortText: {},
      aiResults: {},
      activeSectionIndex: 0,
      endTime: 1, // in the past
      startTime: 1,
      expired: true,
    })
    renderRunner()
    // It finalises the recovered attempt (score saved) and routes to results,
    // rather than discarding the whole attempt.
    await waitFor(() => expect(mockSaveResult).toHaveBeenCalledTimes(1))
    expect(mockSaveResult).toHaveBeenCalledWith(
      expect.objectContaining({ quizId: 'quiz-1', mode: 'exam', answers: expect.objectContaining({ q1: 1 }) }),
    )
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/results/result-9', { replace: true }))
  })
})

describe('QuizRunnerV2 — a quiz that could not be read', () => {
  it('never says the quiz was removed when the read failed offline', async () => {
    mockGetQuizById.mockRejectedValue(Object.assign(new Error('client is offline'), { code: 'unavailable' }))
    mockGetQuestions.mockResolvedValue([])
    renderRunner()
    await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument())
    expect(document.body.textContent).not.toMatch(/removed|not found/i)
    expect(document.body.textContent).toMatch(/connect|internet|offline|try again/i)
  })
})

describe('QuizRunnerV2 — exam short-answers are never lost to a dropped connection', () => {
  async function startExamWithShortAnswer() {
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([shortAnswer()])
    mockSaveResult.mockResolvedValue('result-sa')
    renderRunner()
    // Pick Exam mode, then start.
    fireEvent.click(await screen.findByRole('button', { name: /^Exam/ }))
    fireEvent.click(screen.getByRole('button', { name: /Start Exam/i }))
    return screen.findByPlaceholderText('Type your answer here...')
  }

  async function submitExam() {
    // Finish quiz opens the pre-submit review screen (QuizReviewScreen); its
    // confirm button is "Finish quiz ✓" (the old inline confirm said
    // "Submit ✓" — this helper predates the review screen).
    fireEvent.click(screen.getByRole('button', { name: 'Finish quiz' }))
    fireEvent.click(await screen.findByRole('button', { name: /Finish quiz ✓/ }))
    await waitFor(() => expect(mockSaveResult).toHaveBeenCalledTimes(1))
    return mockSaveResult.mock.calls[0][0]
  }

  it('records and marks the typed answer without "Save Answer"', async () => {
    mockCheckAnswerWithAI.mockResolvedValue({ graded: true, correct: true, feedback: 'Correct' })
    const input = await startExamWithShortAnswer()
    fireEvent.change(input, { target: { value: 'Photosynthesis' } })

    // The learner never taps Save Answer. The answer still goes in, and it is
    // marked on submit — left unmarked it used to be scored as wrong.
    const payload = await submitExam()
    expect(payload.mode).toBe('exam')
    expect(payload.answers.q1).toEqual({ text: 'Photosynthesis', correct: true })
    expect(mockCheckAnswerWithAI).toHaveBeenCalledTimes(1)
  })

  it('a typed answer nobody saved is pending, never wrong, when marking is unreachable', async () => {
    mockCheckAnswerWithAI.mockRejectedValue(new Error('Failed to fetch'))
    const input = await startExamWithShortAnswer()
    fireEvent.change(input, { target: { value: 'Photosynthesis' } })
    const payload = await submitExam()
    expect(payload.answers.q1).toEqual({ text: 'Photosynthesis', pending: true })
    expect(payload.gradingStatus).toBe('pending')
  })

  it('keeps the answer and reassures the learner when AI marking fails offline', async () => {
    mockCheckAnswerWithAI.mockRejectedValue(new Error('Failed to fetch'))
    const input = await startExamWithShortAnswer()
    fireEvent.change(input, { target: { value: 'Photosynthesis' } })

    // Tapping Save Answer offline used to discard the answer; now it stays put
    // and the learner gets a calm, non-blocking message.
    fireEvent.click(screen.getByRole('button', { name: /Save Answer/i }))
    expect(await screen.findByText(/Your answer is saved/i)).toBeInTheDocument()

    // And it survives all the way into the submitted result — marked PENDING
    // (marking was attempted and failed), never scored wrong, so the attempt
    // persists as provisional rather than dragging the mark down.
    const payload = await submitExam()
    expect(payload.answers.q1).toEqual({ text: 'Photosynthesis', pending: true })
    expect(payload.gradingStatus).toBe('pending')
    expect(payload.finalScore).toBeNull()
  })

  it('enriches the answer with the AI verdict when marking succeeds online', async () => {
    mockCheckAnswerWithAI.mockResolvedValue({ graded: true, correct: true, feedback: 'Correct' })
    const input = await startExamWithShortAnswer()
    fireEvent.change(input, { target: { value: 'Photosynthesis' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Answer/i }))

    const payload = await submitExam()
    await waitFor(() => expect(mockCheckAnswerWithAI).toHaveBeenCalledTimes(1))
    expect(payload.answers.q1).toEqual({ text: 'Photosynthesis', correct: true })
    // Everything graded → the persisted attempt is FINAL with an authoritative score.
    expect(payload.gradingStatus).toBe('complete')
    expect(payload.scoreStatus).toBe('final')
    expect(payload.pendingQuestionIds).toEqual([])
    expect(typeof payload.finalScore).toBe('number')
  })

  it('persists a PROVISIONAL attempt (finalScore null) when AI marking could not grade an answer', async () => {
    // The grader returns an explicit un-graded/pending verdict (burst throttle /
    // provider timeout / budget) rather than a fabricated correct:false.
    mockCheckAnswerWithAI.mockResolvedValue({
      graded: false,
      pending: true,
      correct: null,
      feedback: 'Your answer is saved. We couldn’t mark it right now.',
    })
    const input = await startExamWithShortAnswer()
    fireEvent.change(input, { target: { value: 'Photosynthesis' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Answer/i }))
    expect(await screen.findByText(/couldn’t mark it right now/i)).toBeInTheDocument()

    const payload = await submitExam()
    // The answer is saved as pending — never as wrong.
    expect(payload.answers.q1).toEqual({ text: 'Photosynthesis', pending: true })
    // …and the whole attempt is persisted as PROVISIONAL so nothing downstream
    // (pass/fail, badges, leaderboards, class analytics) treats a partial mark
    // as settled. The durable Firestore doc — not just React state — carries it.
    expect(payload.gradingStatus).toBe('pending')
    expect(payload.scoreStatus).toBe('provisional')
    expect(payload.pendingQuestionIds).toEqual(['q1'])
    expect(payload.finalScore).toBeNull()
  })

  it('Android back during a run asks "Leave this quiz?" instead of leaving', async () => {
    // The native shell offers each press to handleBackPress() before history
    // moves (src/utils/nativeShell.js). Before the quiz starts it is not
    // taken; once started it opens the prompt, and a second press cancels it.
    const { handleBackPress, __resetBackHandlers } = await import('../../../shared/utils/backHandlerCore')
    __resetBackHandlers()
    mockGetQuizById.mockResolvedValue(quizDoc())
    mockGetQuestions.mockResolvedValue([mcq()])
    renderRunner()

    const startBtn = await screen.findByRole('button', { name: /Start Practice/i })
    expect(handleBackPress()).toBe(false)

    fireEvent.click(startBtn)
    await screen.findByText('What is 2 + 2?')

    let taken
    act(() => { taken = handleBackPress() })
    expect(taken).toBe(true)
    const dialog = await screen.findByRole('alertdialog', { name: /Leave this quiz\?/ })
    expect(dialog.textContent).toMatch(/saved on this device/)
    expect(mockNavigate).not.toHaveBeenCalled()

    act(() => { handleBackPress() })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
