/**
 * The page that holds the cover, the paper and the results together.
 *
 *   - A marked exam is announced for the streak and XP; practice, a visitor
 *     and a blank paper are not.
 *   - `?answers=exam` opens a finished paper's marked answers.
 *   - An exam still running is offered, never started, and practice says it
 *     ends it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom'

const h = vi.hoisted(() => ({
  auth: {},
  paper: {},
  quiz: {},
  attempts: [],
  running: null,
  cursor: null,
  submit: vi.fn(),
  start: vi.fn(),
  abandon: vi.fn(() => Promise.resolve({ ok: true })),
}))

vi.mock('../../../../firebase/config', () => ({ default: {}, db: {}, auth: {}, whenAppCheckReady: () => Promise.resolve() }))
vi.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => h.auth }))
vi.mock('../../../../contexts/ThemeContext', () => ({ useTheme: () => { throw new Error('none') } }))
vi.mock('../../../../hooks/useTeacherUsage', () => ({ useTeacherUsage: () => ({ data: null }), TOOL_TO_FEATURE: {} }))
vi.mock('../../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../../utils/visitorId', () => ({ resolveVisitorId: (uid) => uid || 'anon' }))
vi.mock('../../../../utils/pastPaperLookup', () => ({
  getPaperById: async () => {
    if (h.refuse) throw h.refuse
    return {
    id: 'p1', status: 'published', title: 'English 2025', subject: 'english', grade: '7', year: 2025,
    quizId: 'q', quizStatus: 'attached', durationMinutes: 60, ...h.paper,
    }
  },
}))
vi.mock('../../../../utils/pastPaperQuiz', () => ({
  QUIZ_LOAD: { OK: 'ok', FAILED: 'failed' },
  QUIZ_LOAD_TEXT: {},
  loadPublicQuiz: async () => ({
    outcome: 'ok', quiz: { subject: 'english', grade: '7', linkedPaperId: 'p1', isPublished: true, publicAccess: true, ...h.quiz }, questions: QUESTIONS,
  }),
}))
vi.mock('../../../../utils/topicQuizCatalog', () => ({
  getTopicCatalog: async () => null,
  getGradeNoteTitles: async () => [{ id: 'n1', title: '1.2 Tenses', subject: 'English', noteFormat: 'reader' }],
}))
vi.mock('../services/paperQuizHistory', async () => ({
  ...(await vi.importActual('../lib/attemptHistory')),
  listPaperAttempts: async () => h.attempts,
  getRunningExam: async () => h.running,
  getPracticeCursor: async () => h.cursor,
  readPaperList: async () => [{ id: 'm24', grade: '7', year: 2024, subject: 'mathematics', quizId: 'q9' }],
}))
vi.mock('../services/paperQuizService', () => ({
  QUIZ_CALL: { OK: 'ok', UNAUTHENTICATED: 'u', NEEDS_FULL_PAPER: 'n', UNAVAILABLE: 'x', OFFLINE: 'offline', FAILED: 'failed' },
  startAttempt: h.start, submitAttempt: h.submit, abandonAttempt: h.abandon,
  patchAttempt: vi.fn(() => Promise.resolve({ ok: true })), savePracticeProgress: vi.fn(() => Promise.resolve({ ok: true })),
}))

const QUESTIONS = [
  { id: 'q1', n: 1, topic: 'Tenses', text: 'First one', options: ['cat', 'dog'], correctAnswer: 0 },
  { id: 'q2', n: 2, topic: 'Tenses', text: 'Second one', options: ['cat', 'dog'], correctAnswer: 0 },
]

import PaperQuizPage from './PaperQuizPage'
import { resetPaperExamMarked, subscribePaperExamMarked } from '../../../../shared/utils/paperExamMarked'

const LEARNER = {
  currentUser: { uid: 'u1' }, isLearner: true, isAdmin: false,
  userProfile: { role: 'learner', grade: '7', premium: true, subscriptionStatus: 'active', isPremium: true, subscriptionExpiry: new Date(Date.now() + 9e9) },
}

function served(mode) {
  return {
    ok: true,
    data: {
      resumed: false,
      attempt: { attemptId: 'a1', mode, status: 'in_progress', startedAtMs: Date.now(), expiresAtMs: mode === 'exam' ? Date.now() + 36e5 : null, answers: {}, flags: [], serverNowMs: Date.now(), strictForward: false },
      questions: QUESTIONS,
    },
  }
}

const DONE = {
  id: 'a0', paperId: 'p1', mode: 'exam', status: 'submitted', startedAtMs: 1, submittedAtMs: Date.UTC(2026, 11, 3, 12),
  score: { right: 1, total: 2, percent: 50 }, bySection: [{ name: 'The paper', right: 1, total: 2 }], answers: { q1: 0, q2: 1 }, flags: [],
}

let marked
beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  resetPaperExamMarked()
  marked = []
  subscribePaperExamMarked((e) => marked.push(e))
  h.auth = LEARNER
  h.refuse = null
  h.paper = {}
  h.quiz = {}
  h.attempts = []
  h.running = null
  h.cursor = null
})

function mount(url = '/papers/p1/quiz') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/papers/:paperId/quiz" element={<PaperQuizPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('a quiz that is not live', () => {
  const ADMIN = { currentUser: { uid: 'boss' }, isLearner: false, isAdmin: true, userProfile: { role: 'admin' } }
  const DRAFT = { status: 'draft', quizId: null, quizStatus: 'pending', pendingQuizId: 'q' }
  const HIDDEN = { isPublished: false, publicAccess: false }

  it('opens for an admin on a draft paper, and says it is only a preview', async () => {
    Object.assign(h, { auth: ADMIN, paper: DRAFT, quiz: HIDDEN })
    mount()
    expect(await screen.findByText(/^Preview\. This quiz is not live yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start practising' })).toBeInTheDocument()
  })

  it('shows an admin no preview note on a live one', async () => {
    h.auth = ADMIN
    mount()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(/^Preview\./)).not.toBeInTheDocument()
  })

  it.each([
    ['a draft paper', DRAFT, HIDDEN],
    ['a draft paper that still names its quiz', { status: 'draft' }, HIDDEN],
    ['a draft paper whose quiz was left public', { status: 'draft' }, {}],
    ['a live paper whose quiz is not public', {}, HIDDEN],
  ])('stays shut for a learner on %s', async (_, paper, quiz) => {
    Object.assign(h, { paper, quiz })
    mount()
    expect(await screen.findByRole('heading', { name: /Quiz not available|Paper not found/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start/ })).not.toBeInTheDocument()
  })

  it('a paper the database refuses is "not found", with another to practise', async () => {
    h.refuse = Object.assign(new Error('no'), { code: 'permission-denied' })
    mount()
    expect(await screen.findByRole('heading', { name: 'Paper not found' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise Grade 7 Mathematics 2024' })).toHaveAttribute('href', '/papers/m24/quiz')
  })

  it('no signal keeps Try again', async () => {
    h.refuse = Object.assign(new Error('no'), { code: 'unavailable' })
    mount()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Paper not found')).not.toBeInTheDocument()
  })
})

describe('a visitor', () => {
  it('sees the score of their last practice on this phone and can open the answers', async () => {
    h.auth = { currentUser: null, userProfile: null, isLearner: false, isAdmin: false }
    window.localStorage.setItem('zedexams:paperQuizDone:p1:anon', JSON.stringify({ answers: { q1: 0, q2: 1 }, right: 1, total: 2, finishedAtMs: Date.now() }))
    mount()
    expect(await screen.findByRole('button', { name: /you got 1 of 2.*See your answers/ })).toBeInTheDocument()
    cleanup()
    mount('/papers/p1/quiz?answers=practice')
    expect(await screen.findByRole('link', { name: 'Create free account' })).toHaveAttribute('href', '/register?next=%2Fpapers%2Fp1%2Fquiz')
    expect(screen.getByRole('link', { name: 'I have an account' })).toHaveAttribute('href', '/login?next=%2Fpapers%2Fp1%2Fquiz')
  })
})

describe('?answers=', () => {
  it('opens the marked answers of the last exam, and links its weak topic', async () => {
    h.attempts = [DONE]
    mount('/papers/p1/quiz?answers=exam')
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers' })).toBeInTheDocument()
    expect(screen.getByText(/3 December 2026/)).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Read the note on Tenses' })).toHaveAttribute('href', '/notes/n1')
    expect(screen.getByRole('link', { name: 'Practise Tenses' })).toHaveAttribute('href', '/take-quiz?subject=english&topic=tenses')
    // An old result is not a new one.
    expect(marked).toEqual([])
    // Another go returns to the cover, not to the answers again.
    fireEvent.click(screen.getByRole('button', { name: 'Try the whole paper again' }))
    expect(await screen.findByRole('button', { name: /See my answers/ })).toBeInTheDocument()
  })

  // The real router: it changes the address a render after the tap, and in that
  // render the page used to open the answers again and drop the learner on the
  // cover.
  it('"Fix these questions" opens the fix-up run', async () => {
    h.attempts = [DONE]
    window.history.replaceState(null, '', '/papers/p1/quiz?answers=exam')
    render(
      <BrowserRouter>
        <Routes>
          <Route path="/papers/:paperId/quiz" element={<PaperQuizPage />} />
        </Routes>
      </BrowserRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /^Fix (this|these)/ }))
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(await screen.findByText('Second one')).toBeInTheDocument()
    expect(screen.queryByText('First one')).not.toBeInTheDocument()
    expect(screen.queryByText('Step 1: Choose your mode')).not.toBeInTheDocument()
    window.history.replaceState(null, '', '/')
  })

  it('shows how many questions they flagged in that exam', async () => {
    h.attempts = [{ ...DONE, flags: ['q1', 'q2'] }]
    mount('/papers/p1/quiz?answers=exam')
    expect(await screen.findByText('2 flagged')).toBeInTheDocument()
  })

  it('opens a finished practice run', async () => {
    h.cursor = { finished: true, answered: { q1: 0, q2: 0 }, updatedAt: { toMillis: () => 5 } }
    mount('/papers/p1/quiz?answers=practice')
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers' })).toBeInTheDocument()
    expect(screen.getByText(/· Practice/)).toBeInTheDocument()
  })

  it('says so and shows the cover when there is nothing to open', async () => {
    mount('/papers/p1/quiz?answers=exam')
    expect(await screen.findByText('We could not find your answers for this paper.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grade 7')
  })
})

describe('an exam still running', () => {
  it('is offered with its time left and not started', async () => {
    h.running = { id: 'a1', expiresAtMs: Date.now() + 10 * 60_000, answered: 1 }
    mount()
    expect(await screen.findByText('Your exam is still running.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Carry on the exam' })).toBeInTheDocument()
    expect(h.start).not.toHaveBeenCalled()
  })

  async function practiseAndLeave() {
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start practising' }))
    fireEvent.click(await screen.findByRole('button', { name: 'End the exam and practise' }))
    await screen.findByText('First one')
    fireEvent.click(screen.getByRole('button', { name: 'Leave practice' }))
    fireEvent.click(await screen.findByRole('button', { name: /Exam/ }))
  }

  it('"Leave for now" keeps the exam and offers it on the cover', async () => {
    h.start.mockResolvedValue(served('exam'))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Start the exam' }))
    await screen.findByText('First one')
    fireEvent.click(screen.getAllByText('cat')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Leave the exam' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Leave for now/ }))
    expect(await screen.findByText('Your exam is still running.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Carry on the exam' })).toBeInTheDocument()
    expect(h.abandon).not.toHaveBeenCalled()
    // The second tap of a double tap must not pick Practice, which ends the exam.
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }))
    expect(screen.getByRole('button', { name: 'Carry on the exam' })).toBeInTheDocument()
  })

  it('is not offered again once practice has ended it', async () => {
    h.running = { id: 'a1', expiresAtMs: Date.now() + 10 * 60_000, answered: 1 }
    h.start.mockResolvedValue(served('practice'))
    mount()
    await screen.findByText('Your exam is still running.')
    await practiseAndLeave()
    expect(screen.getByRole('button', { name: 'Start the exam' })).toBeInTheDocument()
    expect(screen.queryByText('Your exam is still running.')).not.toBeInTheDocument()
  })

  it('is still offered when practice began offline, because the server never ended it', async () => {
    h.running = { id: 'a1', expiresAtMs: Date.now() + 10 * 60_000, answered: 1 }
    h.start.mockResolvedValue({ ok: false, reason: 'offline', data: {} })
    mount()
    await screen.findByText('Your exam is still running.')
    await practiseAndLeave()
    expect(screen.getByRole('button', { name: 'Carry on the exam' })).toBeInTheDocument()
  })

  it('carries on from the question practice asks, as the exam', async () => {
    h.running = { id: 'a1', expiresAtMs: Date.now() + 10 * 60_000, answered: 1 }
    h.start.mockResolvedValue(served('exam'))
    mount()
    await screen.findByText('Your exam is still running.')
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start practising' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Carry on the exam' }))
    await screen.findByText('First one')
    expect(h.start).toHaveBeenCalledWith(expect.objectContaining({ mode: 'exam' }))
    expect(screen.getByRole('button', { name: 'Leave the exam' })).toBeInTheDocument()
  })
})

describe('a half-done practice run', () => {
  it('is named on the button, from the account when the device has nothing', async () => {
    h.cursor = { finished: false, answered: { q1: 1 } }
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    expect(await screen.findByRole('button', { name: 'Carry on from question 2' })).toBeInTheDocument()
  })

  it('is a plain start for somebody new', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /^Practice/ }))
    expect(screen.getByRole('button', { name: 'Start practising' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start again/ })).not.toBeInTheDocument()
  })
})

describe('which finished papers are announced for the streak', () => {
  const RESULT = {
    ok: true,
    data: {
      attemptId: 'a1', status: 'submitted', submittedAtMs: 99, timeUsedSec: 5, score: { right: 1, total: 2, percent: 50 },
      bySection: [{ name: 'The paper', right: 1, total: 2 }], questions: QUESTIONS,
      rows: [
        { questionId: 'q1', selectedIndex: 0, correctIndex: 0, correct: true, n: 1 },
        { questionId: 'q2', selectedIndex: null, correctIndex: 0, correct: false, n: 2, topic: 'Tenses' },
      ],
    },
  }

  async function sit(cta, { answer = true } = {}) {
    fireEvent.click(await screen.findByRole('button', { name: cta }))
    await screen.findByText('First one')
    if (answer) fireEvent.click(screen.getAllByText('cat')[0])
    fireEvent.click(screen.getByRole('button', { name: /Next|Continue/ }))
    await screen.findByText('Second one')
    if (answer) fireEvent.click(screen.getAllByText('cat')[0])
  }

  it('an exam a signed-in learner worked on is', async () => {
    h.start.mockResolvedValue(served('exam'))
    h.submit.mockResolvedValue(RESULT)
    mount()
    await sit('Start the exam')
    fireEvent.click(screen.getByRole('button', { name: /Finish|See how you did/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Submit my answers/ }))
    await waitFor(() => expect(marked).toEqual([{ uid: 'u1', attemptId: 'a1', percentage: 50, at: 99 }]))
    expect(await screen.findByRole('heading', { level: 1, name: 'Paper finished' })).toBeInTheDocument()
  })

  it('an exam handed in blank is not', async () => {
    h.start.mockResolvedValue(served('exam'))
    h.submit.mockResolvedValue(RESULT)
    mount()
    await sit('Start the exam', { answer: false })
    fireEvent.click(screen.getByRole('button', { name: /Finish|See how you did/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Submit my answers/ }))
    await screen.findByRole('heading', { level: 1, name: 'Paper finished' })
    expect(marked).toEqual([])
  })

  it('practice without an account is not', async () => {
    h.auth = { currentUser: null, userProfile: null, isLearner: false, isAdmin: false }
    h.start.mockResolvedValue({ ok: false, reason: 'u', data: {} })
    mount()
    await sit('Start practising')
    fireEvent.click(await screen.findByRole('button', { name: /Finish|See how you did/i }))
    await screen.findByText(/Practice is not added/)
    expect(marked).toEqual([])
  })
})
