/**
 * DailyQuizPage.spec — the runner's behaviour, in a DOM.
 *
 * The pure decisions are covered by `test:daily-quiz-view`; what needs a DOM
 * is the part that is easy to get subtly wrong and impossible to see in a
 * pure test: that an answer is locked the moment it is tapped, that the
 * feedback shown is the SERVER'S verdict rather than something the client
 * worked out, and that a practice set never claims points.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
// Signed out: the page's "Report a mistake" button renders nothing, so these
// tests see the screen as it was.
let mockUser = null
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: mockUser }) }))

const mocks = vi.hoisted(() => ({
  getTodaysQuiz: vi.fn(),
  answerDailyQuizQuestion: vi.fn(),
  warmDailyQuizMarker: vi.fn(),
}))
vi.mock('../services/dailyQuizService', () => ({
  getTodaysQuiz: mocks.getTodaysQuiz,
  answerDailyQuizQuestion: mocks.answerDailyQuizQuestion,
  warmDailyQuizMarker: mocks.warmDailyQuizMarker,
}))

import DailyQuizPage from './DailyQuizPage'
import { FIRST_QUIZ, markFirstQuizWaiting, readFirstQuiz } from '../../../shared/utils/firstQuiz'
import { tapClock } from '../../../shared/hooks/useTapGuard'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'

const QUESTIONS = [
  { id: 'q1', subject: 'Mathematics', text: 'What is ¾ of 48?', options: ['32', '36', '12', '64'] },
  { id: 'q2', subject: 'English', text: 'Choose the conjunction', options: ['because', 'but'] },
]

/** The stored shape of a question authored in the rich editor. */
const tiptapDoc = (text) => JSON.stringify({
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text }] }],
})

/**
 * Nothing on the screen may be a raw storage shape. `[object Object]` is the
 * same leak arriving by the other route — an option flattened with `String()`
 * before it ever left the server.
 */
function expectNoRawRichText(container) {
  expect(container.textContent).not.toMatch(/"type"\s*:\s*"doc"/)
  expect(container.textContent).not.toContain('[object Object]')
}

function renderPage(at = '/daily') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/daily" element={<DailyQuizPage />} />
        <Route path="/daily/leaderboard" element={<div>BOARD ROUTE</div>} />
        <Route path="/dashboard" element={<div>HOME ROUTE</div>} />
        <Route path="/quizzes" element={<div>QUIZZES ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const ranked = (over = {}) => ({
  date: '2026-08-20', grade: '7', ranked: true, status: 'ok',
  questions: QUESTIONS, alreadyPlayed: false, result: null, canRank: true, ...over,
})

// Every look at the clock is a second later, so a test's taps are never a
// double tap. `freeze()` stops it, to make one.
let clock = 0
let step = 1000
const freeze = () => { step = 0 }
const wait = () => { clock += 1000 }

beforeEach(() => {
  vi.clearAllMocks()
  mockUser = null
  localStorage.clear()
  step = 1000
  vi.spyOn(tapClock, 'now').mockImplementation(() => { clock += step; return clock })
  __resetBackHandlers()
  mocks.getTodaysQuiz.mockResolvedValue(ranked())
})

describe('DailyQuizPage', () => {
  it('opens on the copy Home just loaded and wakes the marker for a quiz to play', async () => {
    renderPage()
    await screen.findByText('Start today’s quiz')
    // A recent copy may be reused rather than asking the server twice.
    expect(mocks.getTodaysQuiz).toHaveBeenCalledWith({ maxAgeMs: expect.any(Number) })
    expect(mocks.getTodaysQuiz.mock.calls[0][0].maxAgeMs).toBeGreaterThan(0)
    expect(mocks.warmDailyQuizMarker).toHaveBeenCalledTimes(1)
  })

  it('does not wake the marker for a practice set or a finished quiz', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({ ranked: false, status: 'practice' }))
    const first = renderPage()
    await waitFor(() => expect(mocks.getTodaysQuiz).toHaveBeenCalled())
    await act(async () => {})
    first.unmount()
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      alreadyPlayed: true,
      result: { correct: 2, credited: 2, total: 2, points: 30, allCorrect: true, ranked: true,
        perQuestion: QUESTIONS.map((q) => ({ questionId: q.id, subject: q.subject, correct: true, chosen: 0, correctAnswer: 0 })) },
    }))
    renderPage()
    await waitFor(() => expect(mocks.getTodaysQuiz).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(mocks.warmDailyQuizMarker).not.toHaveBeenCalled()
  })

  it('starts from the intro and shows the first question', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    expect(await screen.findByText('What is ¾ of 48?')).toBeInTheDocument()
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument()
  })

  it('a double tap on Start does not answer question 1', async () => {
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: true, correctAnswer: 0, explanation: '', finalised: false, answeredCount: 1, total: 2,
    })
    renderPage()
    const startButton = await screen.findByText('Start today’s quiz')
    freeze()
    fireEvent.click(startButton)
    // The second tap lands where the answers now are.
    fireEvent.click(screen.getByText('32'))
    expect(mocks.answerDailyQuizQuestion).not.toHaveBeenCalled()
    expect(screen.getByText('32').closest('button')).not.toBeDisabled()
    wait()
    fireEvent.click(screen.getByText('32'))
    expect(mocks.answerDailyQuizQuestion).toHaveBeenCalledTimes(1)
    // Nor does a double tap on an answer skip its verdict.
    fireEvent.click(await screen.findByText('Next question'))
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument()
  })

  it('shows a tapped answer as picked, never as right, until it is marked', async () => {
    let reply
    mocks.answerDailyQuizQuestion.mockReturnValue(new Promise((resolve) => { reply = resolve }))
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    const option = () => screen.getByText('32').closest('button')
    expect(option()).toHaveClass('is-picked')
    expect(option()).not.toHaveClass('is-correct')
    expect(option()).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('.dq-opt-mark')).toBeNull()
    await act(async () => { reply({ questionId: 'q1', correct: false, correctAnswer: 1, explanation: '' }) })
    expect(option()).toHaveClass('is-wrong')
    // The verdict is a mark with words, never colour alone.
    expect(within(option()).getByRole('img', { name: 'Your answer, wrong' })).toHaveTextContent('✗')
    const right = document.querySelector('.dq-opt.is-correct')
    expect(within(right).getByRole('img', { name: 'Right answer' })).toHaveTextContent('✓')
    expect(right).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelectorAll('.dq-opt-mark')).toHaveLength(2)
  })

  it('names the past paper a question came from, and says nothing for a bank question', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [
        { ...QUESTIONS[0], id: 'pp~quizA~q7', source: '2019 past paper' },
        QUESTIONS[1],
      ],
    }))
    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    expect(await screen.findByText('From the 2019 past paper')).toBeInTheDocument()
    expect(container.querySelectorAll('.dq-source')).toHaveLength(1)
  })

  it('renders a bank question with no source line', async () => {
    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    await screen.findByText('What is ¾ of 48?')
    expect(container.querySelector('.dq-source')).toBeNull()
  })

  it('shows the SERVER’s verdict, not one the client worked out', async () => {
    // The client never holds the answer key, so the only thing it may render
    // is what the server sent back for the question just answered.
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: false, correctAnswer: 1,
      explanation: '¾ of 48 means 48 ÷ 4 = 12, then 12 × 3 = 36.',
      finalised: false, answeredCount: 1, total: 2,
    })
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))

    expect(await screen.findByText('Not this time')).toBeInTheDocument()
    expect(screen.getByText(/48 ÷ 4 = 12/)).toBeInTheDocument()
    // The chosen option was sent; no score was.
    expect(mocks.answerDailyQuizQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ questionId: 'q1', chosen: 0 }),
    )
    const payload = mocks.answerDailyQuizQuestion.mock.calls[0][0]
    for (const forged of ['score', 'points', 'correct']) {
      expect(payload).not.toHaveProperty(forged)
    }
  })

  it('locks the answer the moment it is tapped', async () => {
    // Re-answering would let a learner walk the options until one came back
    // green — the server refuses too, but the client must not offer it.
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: true, correctAnswer: 0, explanation: '',
      finalised: false, answeredCount: 1, total: 2,
    })
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    await screen.findByText(/Correct/)

    fireEvent.click(screen.getByText('36'))
    fireEvent.click(screen.getByText('12'))
    await waitFor(() => {
      expect(mocks.answerDailyQuizQuestion).toHaveBeenCalledTimes(1)
    })
  })

  it('lands on the result when the last answer finalises the attempt', async () => {
    // The last answer finalises server-side, so the result rides back with
    // it — there is no separate submit to lose.
    mocks.answerDailyQuizQuestion
      .mockResolvedValueOnce({
        questionId: 'q1', correct: true, correctAnswer: 0, explanation: '',
        finalised: false, answeredCount: 1, total: 2,
      })
      .mockResolvedValueOnce({
        questionId: 'q2', correct: true, correctAnswer: 1, explanation: '',
        finalised: true, answeredCount: 2, total: 2,
        result: {
          correct: 2, credited: 2, total: 2, points: 30, allCorrect: true,
          ranked: true, rankHidden: false,
          perQuestion: [
            { questionId: 'q1', subject: 'Mathematics', correct: true, correctAnswer: 0, explanation: '' },
            { questionId: 'q2', subject: 'English', correct: true, correctAnswer: 1, explanation: '' },
          ],
        },
      })

    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    fireEvent.click(await screen.findByText('Next question'))
    fireEvent.click(await screen.findByText('but'))

    expect(await screen.findByText('2 out of 2')).toBeInTheDocument()
    expect(screen.getByText(/\+30 points added to this week/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('See the leaderboard'))
    expect(screen.getByText('BOARD ROUTE')).toBeInTheDocument()
  })

  it('a learner who already played sees their result, not a replayable quiz', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      alreadyPlayed: true,
      result: {
        correct: 1, credited: 1, total: 2, points: 10, allCorrect: false, ranked: true,
        // A finalised attempt always carries its stamp; without one this
        // record would be a quiz left part-way, which resumes instead.
        submittedAt: { _seconds: 1, _nanoseconds: 0 },
        perQuestion: [{ questionId: 'q1', subject: 'Mathematics', correct: true, correctAnswer: 0, explanation: '' }],
      },
    }))
    renderPage()
    expect(await screen.findByText('1 out of 2')).toBeInTheDocument()
    expect(screen.queryByText('Start today’s quiz')).toBeNull()
  })

  it('a quiz left part-way resumes at the next question instead of showing a result', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      alreadyPlayed: true,
      result: {
        correct: 0, credited: 0, total: 2, points: 0, ranked: false, submittedAt: null,
        perQuestion: [{ questionId: 'q1', subject: 'Mathematics', correct: true, chosen: 1 }],
      },
    }))
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      correct: true, explanation: '', finalised: true,
      result: { correct: 2, credited: 2, total: 2, points: 30, allCorrect: true, ranked: true, perQuestion: [] },
    })
    renderPage()
    expect(await screen.findByText(/You have answered 1 of 2/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Continue today’s quiz'))
    // Question 1 is not asked again; the run picks up at question 2.
    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument()
    fireEvent.click(screen.getByText('because'))
    await waitFor(() => expect(mocks.answerDailyQuizQuestion).toHaveBeenCalledTimes(1))
    expect(mocks.answerDailyQuizQuestion.mock.calls[0][0]).toMatchObject({ questionId: 'q2', chosen: 0 })
    expect(await screen.findByText('2 out of 2')).toBeInTheDocument()
  })

  it('Android back mid-quiz asks first, and says the answers are kept', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked())
    renderPage()
    // Before the quiz starts there is nothing to ask about.
    await screen.findByText('Start today’s quiz')
    expect(handleBackPress()).toBe(false)
    mocks.answerDailyQuizQuestion.mockResolvedValue({ questionId: 'q1', correct: true, correctAnswer: 0, explanation: '' })
    fireEvent.click(screen.getByText('Start today’s quiz'))
    fireEvent.click(screen.getByText('32'))
    await screen.findByText('Next question')
    let handled
    act(() => { handled = handleBackPress() })
    expect(handled).toBe(true)
    expect(screen.getByText('Leave today’s quiz?')).toBeInTheDocument()
    expect(screen.getByText(/answers so far are kept/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Keep going'))
    expect(screen.queryByText('Leave today’s quiz?')).toBeNull()
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument()
    // Leaving goes Home.
    act(() => { handleBackPress() })
    fireEvent.click(screen.getByText('Leave'))
    expect(await screen.findByText('HOME ROUTE')).toBeInTheDocument()
  })

  it('an unranked learner is told warmly, never refused', async () => {
    // The /child-safety promise: a learner waiting on their guardian plays
    // and keeps their score — they just do not appear on the board.
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      alreadyPlayed: true,
      result: {
        correct: 2, credited: 2, total: 2, points: 30, allCorrect: true,
        ranked: false, rankHidden: true, perQuestion: [],
      },
    }))
    renderPage()
    expect(await screen.findByText(/parent or guardian says it’s OK/)).toBeInTheDocument()
    // Their quiz was marked, so they see their score, and no board points.
    expect(screen.getByText('2 out of 2')).toBeInTheDocument()
    expect(screen.queryByText(/points/)).toBeNull()
  })

  it('a practice set is labelled, and never claims points', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({ ranked: false, status: 'practice' }))
    renderPage()
    expect(await screen.findByText(/don’t count towards the leaderboard/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Practise 2 anyway'))
    fireEvent.click(await screen.findByText('32'))
    // The server refuses to score practice, so the client must not ask it to.
    expect(mocks.answerDailyQuizQuestion).not.toHaveBeenCalled()
    expect(await screen.findByText('Answer saved')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Next question'))
    fireEvent.click(await screen.findByText('but'))
    fireEvent.click(await screen.findByText('See your result'))
    expect(await screen.findByText(/doesn’t count towards the board/)).toBeInTheDocument()
    expect(screen.queryByText(/points added to this week/)).toBeNull()
    // Never marked, so never shown as wrong.
    expect(screen.queryByText('❌')).toBeNull()
    expect(screen.queryByText(/out of/)).toBeNull()
    expect(screen.getAllByText(/You chose:/).length).toBeGreaterThan(0)
  })

  it('an answer that fails to send says so and can be retried', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked())
    mocks.answerDailyQuizQuestion.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    fireEvent.click(await screen.findByText(/^Start/))
    fireEvent.click(await screen.findByText('32'))
    expect(await screen.findByText(/That answer didn’t send/)).toBeInTheDocument()
    // The option is tappable again.
    expect(screen.getByText('32').closest('button')).not.toBeDisabled()
  })

  it('a failed load is honest and offers a way out — never "no quiz today"', async () => {
    mocks.getTodaysQuiz.mockRejectedValue(new Error('offline'))
    renderPage()
    expect(await screen.findByText(/We couldn’t load it just now/)).toBeInTheDocument()
    expect(screen.queryByText(/No quiz today/)).toBeNull()
    fireEvent.click(screen.getByText('Back to Home'))
    expect(screen.getByText('HOME ROUTE')).toBeInTheDocument()
  })

  it('wears the learner look in every state, with a way back', async () => {
    const { container } = renderPage()
    // Loading, intro, question: `.lhx` is what carries the colours and Night.
    expect(container.querySelector('.lhx.lhx-bare .dq')).not.toBeNull()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    await screen.findByText('What is ¾ of 48?')
    expect(container.querySelector('.lhx.lhx-bare .dq .dq-opt')).not.toBeNull()
    // Part-way through, the button asks before it leaves.
    fireEvent.click(screen.getByRole('button', { name: 'Leave this quiz' }))
    expect(screen.getByText('Leave today’s quiz?')).toBeInTheDocument()
    // Nothing answered yet, so nothing is said to be kept.
    expect(screen.getByText('You can come back and start it any time today.')).toBeInTheDocument()
  })

  it('offers to practise the topic of a missed question, and only of a missed one', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [{ ...QUESTIONS[0], topic: '4.2 Fractions' }, { ...QUESTIONS[1], topic: 'Conjunctions' }],
      alreadyPlayed: true,
      result: { correct: 1, credited: 1, total: 2, points: 10, allCorrect: false, ranked: true,
        submittedAt: 1,
        perQuestion: [
          { questionId: 'q1', subject: 'Mathematics', correct: false, chosen: 0, correctAnswer: 1 },
          { questionId: 'q2', subject: 'English', correct: true, chosen: 0, correctAnswer: 0 },
        ] },
    }))
    renderPage()
    const link = await screen.findByRole('link', { name: 'Practise Fractions' })
    expect(link).toHaveAttribute('href', '/take-quiz?subject=mathematics&topic=fractions')
    expect(screen.queryByRole('link', { name: /Conjunctions/ })).toBeNull()
  })

  it('an empty pool sends the learner somewhere real rather than dead-ending', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({ ranked: false, questions: [] }))
    renderPage()
    expect(await screen.findByText('Nothing to practise yet')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Browse quizzes'))
    expect(screen.getByText('QUIZZES ROUTE')).toBeInTheDocument()
  })

  it('a voided question is shown as removed, not as a free correct answer', async () => {
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: true, correctAnswer: null, explanation: '',
      voided: true, finalised: false, answeredCount: 1, total: 2,
    })
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    expect(await screen.findByText('This question was removed')).toBeInTheDocument()
    expect(screen.getByText(/Everyone gets the points/)).toBeInTheDocument()
  })

  // ── stored rich text ───────────────────────────────────────────────
  //
  // A bank row's stem, options and explanation are stored in whatever shape
  // the editor that authored them produced. A question written in the rich
  // editor is a *stringified* Tiptap doc, and rendering that value directly
  // put its literal JSON on a Grade 7 learner's screen:
  //
  //   {"content":[{"type":"paragraph","attrs":{"textAlign":null},"content":
  //    [{"type":"text","text":"Add (base eight): 454₈ + 224₈ ="}]}],"type":"doc"}
  //
  // The assertion that matters is the NEGATIVE one — a positive text match
  // would still pass with the JSON sitting beside it.

  // The reported screen: options A to D read
  //   <span class="mnode" data-latex="5^{th}"></span> June.
  it('shows an option stored as HTML as words, never as markup', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [{
        id: 'q1',
        subject: 'Social Studies',
        text: 'Environmental day is celebrated on ...',
        options: [
          '<span class="mnode" data-latex="5^{th}"></span> June.',
          '<span class="mnode" data-latex="15^{th}"></span> May.',
        ],
      }],
    }))

    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    expect(await screen.findByText('5th June.')).toBeTruthy()
    expect(screen.getByText('15th May.')).toBeTruthy()
    expect(container.textContent).not.toContain('mnode')
    expect(container.textContent).not.toContain('<span')
  })

  it('renders a stored Tiptap stem, option and explanation as text, never as JSON', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [{
        id: 'q1',
        subject: 'Mathematics',
        text: tiptapDoc('Add (base eight): 454₈ + 224₈ ='),
        options: [tiptapDoc('700₈'), '644₈'],
      }],
    }))
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: false, correctAnswer: 0,
      explanation: tiptapDoc('4+4=10₈ (0 carry 1); 5+2+1=10₈ (0 carry 1).'),
      finalised: false, answeredCount: 1, total: 1,
    })

    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    await waitFor(() => {
      expect(container.textContent).toContain('Add (base eight): 454₈ + 224₈ =')
    })

    fireEvent.click(screen.getByText('700₈'))
    // Asserted on the container's text rather than on a found node:
    // RichContent paints plain text first and replaces its own element once
    // the renderer has loaded, so a node captured by `findByText` can be
    // detached by the time `toBeInTheDocument` looks at it.
    await waitFor(() => expect(container.textContent).toMatch(/4\+4=10₈/))
    expectNoRawRichText(container)
  })

  it('the review screen shows the stored explanation and answer as text', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [{
        id: 'q1',
        subject: 'Mathematics',
        text: tiptapDoc('Add (base eight): 454₈ + 224₈ ='),
        options: [tiptapDoc('700₈'), '644₈'],
      }],
      alreadyPlayed: true,
      result: {
        correct: 0, credited: 0, total: 1, points: 0, allCorrect: false, ranked: true,
        perQuestion: [{
          questionId: 'q1',
          subject: 'Mathematics',
          correct: false,
          correctAnswer: 0,
          explanation: tiptapDoc('4+4=10₈ (0 carry 1); 5+2+1=10₈ (0 carry 1).'),
        }],
      },
    }))

    const { container } = renderPage()
    expect(await screen.findByText('0 out of 1')).toBeInTheDocument()
    await waitFor(() => {
      expect(container.textContent).toContain('Add (base eight): 454₈ + 224₈ =')
      // The answer is resolved through the question's options, so it comes
      // from the same stored doc the option did.
      expect(container.textContent).toContain('Answer: 700₈')
      expect(container.textContent).toMatch(/4\+4=10₈/)
    })
    expectNoRawRichText(container)
  })

  it('an explanation that is an EMPTY doc does not displace the standby line', async () => {
    // `Boolean(explanation)` is not "is there an explanation": an empty doc is
    // a truthy forty-character string that renders to nothing, which would
    // leave the feedback card with a heading and a blank under it.
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', correct: true, correctAnswer: 0,
      explanation: JSON.stringify({ type: 'doc', content: [] }),
      finalised: false, answeredCount: 1, total: 2,
    })
    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    expect(await screen.findByText('Nicely done.')).toBeInTheDocument()
    expectNoRawRichText(container)
  })

  it('reads a ranked result back rather than inventing a practice one', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({ questions: [QUESTIONS[0]] }))
    // The last answer sent again after its reply was lost, with no result on it.
    mocks.answerDailyQuizQuestion.mockResolvedValue({
      questionId: 'q1', chosen: 1, correct: true, correctAnswer: 1, explanation: '',
      finalised: false, replayed: true, result: null,
    })
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    fireEvent.click(await screen.findByText('32'))
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      questions: [QUESTIONS[0]], alreadyPlayed: true,
      result: { correct: 1, credited: 1, total: 1, points: 20, allCorrect: true, ranked: true, submittedAt: 1,
        perQuestion: [{ questionId: 'q1', subject: 'Mathematics', correct: true, chosen: 1, correctAnswer: 1 }] },
    }))
    fireEvent.click(await screen.findByText('See your result'))
    expect(await screen.findByText('See the leaderboard')).toBeInTheDocument()
    expect(screen.queryByText(/doesn’t count/)).toBeNull()
  })

  it('opens the new day’s quiz when midnight has closed the one on screen', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    mocks.answerDailyQuizQuestion.mockRejectedValue(
      Object.assign(new Error('not in today'), { code: 'functions/invalid-argument' }),
    )
    mocks.getTodaysQuiz.mockResolvedValue(ranked({ date: '2026-08-21' }))
    fireEvent.click(await screen.findByText('32'))
    expect(await screen.findByText(/yesterday’s quiz has closed/)).toBeInTheDocument()
    expect(screen.getByText('Start today’s quiz')).toBeInTheDocument()
    expect(screen.queryByText(/didn’t send/)).toBeNull()
  })

  it('never renders a countdown', async () => {
    // Elapsed time is recorded as the board's tie-break and is never shown.
    const { container } = renderPage()
    fireEvent.click(await screen.findByText('Start today’s quiz'))
    await screen.findByText('What is ¾ of 48?')
    expect(container.textContent).not.toMatch(/\d+:\d{2}/)
    expect(container.textContent).not.toMatch(/seconds? left|time left|timer/i)
  })
})

describe('a first quiz (/daily?first=1)', () => {
  const finished = (rows) => ranked({
    alreadyPlayed: true,
    result: { correct: rows.filter((r) => r.correct).length, credited: rows.filter((r) => r.correct).length, total: rows.length,
      points: 10, allCorrect: rows.every((r) => r.correct), ranked: true, submittedAt: 1, perQuestion: rows },
  })

  it('opens on question 1, with no intro to tap through', async () => {
    renderPage('/daily?first=1')
    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument()
    expect(screen.queryByText('Start today’s quiz')).toBeNull()
  })

  it('picks up at the next question when it was left half done', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(ranked({
      alreadyPlayed: true, result: { perQuestion: [{ questionId: 'q1', correct: true, chosen: 1 }] },
    }))
    renderPage('/daily?first=1')
    expect(await screen.findByText('Question 2 of 2')).toBeInTheDocument()
  })

  it('still starts after a failed load is tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.getTodaysQuiz.mockRejectedValueOnce(new Error('offline'))
    renderPage('/daily?first=1')
    fireEvent.click(await screen.findByText('Try again'))
    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument()
  })

  it('ends on one place to start, with no leaderboard, and settles the waiting quiz', async () => {
    mockUser = { uid: 'u1' }
    markFirstQuizWaiting('u1')
    mocks.getTodaysQuiz.mockResolvedValue({
      ...finished([
        { questionId: 'q1', subject: 'Mathematics', correct: false, chosen: 0, correctAnswer: 1 },
        { questionId: 'q2', subject: 'English', correct: true, chosen: 0, correctAnswer: 0 },
      ]),
      questions: [{ ...QUESTIONS[0], topic: '1.2 Fractions' }, QUESTIONS[1]],
    })
    renderPage('/daily?first=1')
    expect(await screen.findByText('You did well in English. Start with Fractions: 1 question to put right.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise Fractions' })).toHaveAttribute('href', '/take-quiz?subject=mathematics&topic=fractions')
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument()
    expect(screen.queryByText(/leaderboard/i)).toBeNull()
    // The page settles it just after the result is drawn, so a busy machine can read it too early.
    await waitFor(() => expect(readFirstQuiz('u1')).toBe(FIRST_QUIZ.DONE))
  })

  it('all right: the next step is a past paper', async () => {
    mocks.getTodaysQuiz.mockResolvedValue(finished(
      QUESTIONS.map((q) => ({ questionId: q.id, subject: q.subject, correct: true, chosen: 0, correctAnswer: 0 })),
    ))
    renderPage('/daily?first=1')
    expect(await screen.findByRole('link', { name: 'Try a past paper' })).toHaveAttribute('href', '/papers')
  })
})
