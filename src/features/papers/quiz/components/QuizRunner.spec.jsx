/**
 * The runner, and the three guarantees §1 makes about it.
 *
 *   1. **Exam mode reveals nothing.** No tick, no colour, no score, until
 *      submit. The runner is handed stripped questions, so this is really a
 *      test that it never tries to resolve a key it does not have.
 *   2. **The clock is derived from `expiresAt`, never counted down.** A phone
 *      that slept for twenty minutes wakes to a clock twenty minutes shorter.
 *   3. **Only the exit sheet ends an exam.** Tapping back opens a sheet with
 *      the ways out; nothing about that tap voids anything.
 *
 * The clock is driven with a FROZEN, MOVED clock rather than a mocked timer
 * module, because the bug being guarded against is the runner keeping its own
 * counter — and a stubbed counter would agree with the expectation while the
 * real one drifted.
 */

import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import QuizRunner from './QuizRunner'
import { QUIZ_MODE } from '../lib/quizModes'

const QUESTIONS = [
  { id: 'q1', n: 1, section: 'Grammar', text: 'Mutinta bought ..... umbrella.', options: ['a', 'an'], correctAnswer: 'B' },
  { id: 'q2', n: 2, section: 'Grammar', text: 'The pupils waited ..... the stop.', options: ['in', 'at'], correctAnswer: 'B' },
]
/** What an exam is actually served: no key, no prose (functions strip it). */
const STRIPPED = QUESTIONS.map(({ correctAnswer, ...rest }) => rest)

function renderRunner(overrides = {}) {
  const props = {
    mode: QUIZ_MODE.EXAM,
    questions: STRIPPED,
    attempt: { attemptId: 'a1', expiresAtMs: Date.now() + 90 * 60_000 },
    clockOffsetMs: 0,
    answers: {},
    flags: {},
    revealed: {},
    strictForward: false,
    currentIndex: 0,
    resumed: false,
    readAloud: { enabled: false },
    submitting: false,
    onChoose: vi.fn(() => false),
    onNavigate: vi.fn(),
    onToggleFlag: vi.fn(),
    onSubmit: vi.fn(),
    onAbandon: vi.fn(),
    onSwitchToPractice: vi.fn(),
    onExit: vi.fn(),
    ...overrides,
  }
  render(<MemoryRouter><QuizRunner {...props} /></MemoryRouter>)
  return props
}

describe('QuizRunner — the A to D keys', () => {
  it('a letter is a tap on that answer; a letter with no answer is nothing', () => {
    const props = renderRunner()
    fireEvent.keyDown(document.body, { key: 'b' })
    expect(props.onChoose).toHaveBeenCalledTimes(1)
    expect(props.onChoose.mock.calls[0]).toEqual(expect.arrayContaining([1]))
    fireEvent.keyDown(document.body, { key: 'd' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(props.onChoose).toHaveBeenCalledTimes(1)
  })

  it('is off under the exit sheet and while typing', () => {
    const props = renderRunner()
    const box = document.body.appendChild(document.createElement('textarea'))
    fireEvent.keyDown(box, { key: 'a' })
    box.remove()
    fireEvent.click(screen.getByRole('button', { name: /Leave/ }))
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(props.onChoose).not.toHaveBeenCalled()
  })
})

describe('QuizRunner — read-aloud', () => {
  it('stops the voice when the learner moves on or leaves', () => {
    const stop = vi.fn()
    const base = {
      mode: QUIZ_MODE.EXAM, questions: STRIPPED, attempt: { attemptId: 'a1', expiresAtMs: Date.now() + 5_400_000 },
      clockOffsetMs: 0, answers: {}, flags: {}, revealed: {}, currentIndex: 0,
      readAloud: { enabled: false, stop },
      onChoose: vi.fn(), onNavigate: vi.fn(), onToggleFlag: vi.fn(), onSubmit: vi.fn(),
      onAbandon: vi.fn(), onSwitchToPractice: vi.fn(), onExit: vi.fn(),
    }
    const at = (i) => <MemoryRouter><QuizRunner {...base} currentIndex={i} /></MemoryRouter>
    const { rerender, unmount } = render(at(0))
    rerender(at(0))
    expect(stop).not.toHaveBeenCalled()
    rerender(at(1))
    expect(stop).toHaveBeenCalledTimes(1)
    unmount()
    expect(stop).toHaveBeenCalledTimes(2)
  })
})

describe('QuizRunner — exam mode', () => {
  it('reveals nothing: no tick, no colour, no score', () => {
    renderRunner({ answers: { q1: 0 } })
    // The chosen option is marked as chosen — that is a selection, not a
    // verdict — and no option carries a correct/wrong class.
    expect(document.querySelector('.pq-opt.is-chosen')).toBeTruthy()
    expect(document.querySelector('.pq-opt.is-correct')).toBeNull()
    expect(document.querySelector('.pq-opt.is-wrong')).toBeNull()
    expect(screen.queryByText(/Score/i)).not.toBeInTheDocument()
    expect(document.querySelector('.pq-coach')).toBeNull()
  })

  it('offers the flag and the review grid; practice does not', async () => {
    const props = renderRunner()
    await userEvent.click(screen.getByRole('button', { name: /^Flag$/ }))
    expect(props.onToggleFlag).toHaveBeenCalledWith('q1')
    expect(screen.getByRole('button', { name: /Review all questions/ })).toBeInTheDocument()
  })

  it('the exit tap opens a sheet with the ways out, the safe one first — it never voids on its own', async () => {
    const props = renderRunner({ answers: { q1: 0 } })
    await userEvent.click(screen.getByRole('button', { name: /Leave the exam/ }))
    expect(props.onAbandon).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Stay in the exam/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Switch to practice (this ends the exam)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End the exam with no score' })).toBeInTheDocument()
    // The clock's own end time, so "leave for now" is an informed choice.
    expect(screen.getByRole('button', { name: /^Leave for now\. Clock runs until \d\d:\d\d$/ })).toBeInTheDocument()
    const order = [...document.querySelectorAll('.lhx-popup-actions .lhx-btn')].map((b) => b.textContent.slice(0, 9))
    expect(order).toEqual(['Stay in t', 'Leave for', 'End the e'])
    // And it says what leaving costs, in questions rather than in the abstract.
    // Scoped to the sheet: "Question 1 of 2" in the runner behind it matches
    // the same text, and an ambiguous matcher would pass on the wrong element.
    const sheet = screen.getByRole('dialog', { name: /Leave the exam/ })
    expect(sheet.textContent).toMatch(/You have answered\s*1 of 2\s*questions/)
    // Zing asks with them.
    expect(sheet.querySelector('.leaving-zing')).not.toBeNull()
  })

  it('only the exit sheet\'s own button abandons', async () => {
    const props = renderRunner()
    await userEvent.click(screen.getByRole('button', { name: /Leave the exam/ }))
    await userEvent.click(screen.getByRole('button', { name: 'End the exam with no score' }))
    expect(props.onAbandon).toHaveBeenCalledTimes(1)
  })

  it('"Leave for now" leaves without ending the exam', async () => {
    const props = renderRunner({ onLeaveForNow: vi.fn() })
    await userEvent.click(screen.getByRole('button', { name: /Leave the exam/ }))
    await userEvent.click(screen.getByRole('button', { name: /^Leave for now/ }))
    expect(props.onLeaveForNow).toHaveBeenCalledTimes(1)
    expect(props.onAbandon).not.toHaveBeenCalled()
  })

  it('the submit sheet counts blanks and always makes the guess argument', async () => {
    renderRunner({ currentIndex: 1, answers: { q2: 0 } })
    await userEvent.click(screen.getByRole('button', { name: /Finish and submit/ }))
    expect(screen.getByText(/1 question is still blank/)).toBeInTheDocument()
    expect(screen.getByText(/a guess costs you nothing/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Go to the first blank one/ })).toBeInTheDocument()
  })

  it('strictForward removes the back step and nothing else', () => {
    renderRunner({ currentIndex: 1, strictForward: true })
    expect(screen.queryByRole('button', { name: /^Back$/ })).not.toBeInTheDocument()
    // The paper is not shortened: question 2 of 2 still offers the finish.
    expect(screen.getByRole('button', { name: /Finish and submit/ })).toBeInTheDocument()
  })
})

describe('QuizRunner — the clock', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })

  it('is derived from expiresAt, so time while the app was shut is time spent', () => {
    const start = new Date('2026-08-20T10:00:00Z').getTime()
    vi.setSystemTime(start)
    renderRunner({ attempt: { attemptId: 'a1', expiresAtMs: start + 90 * 60_000 } })
    expect(screen.getByRole('timer')).toHaveTextContent('90:00')

    // The phone slept for twenty minutes. A counted-down clock would resume at
    // 90:00 or at 89:59; a derived one has lost the twenty minutes, because
    // that is what happened.
    act(() => { vi.setSystemTime(start + 20 * 60_000); vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('timer')).toHaveTextContent('69:5')
  })

  it('turns amber at ten minutes and red at five, and never earlier', () => {
    const start = new Date('2026-08-20T10:00:00Z').getTime()
    vi.setSystemTime(start)
    renderRunner({ attempt: { attemptId: 'a1', expiresAtMs: start + 11 * 60_000 } })
    expect(document.querySelector('.pq-timer')).not.toHaveClass('is-warn')

    act(() => { vi.setSystemTime(start + 60_000 + 500); vi.advanceTimersByTime(1000) })
    expect(document.querySelector('.pq-timer')).toHaveClass('is-warn')

    act(() => { vi.setSystemTime(start + 6 * 60_000 + 500); vi.advanceTimersByTime(1000) })
    expect(document.querySelector('.pq-timer')).toHaveClass('is-danger')
  })

  it('auto-submits when the clock runs out, once', () => {
    const start = new Date('2026-08-20T10:00:00Z').getTime()
    vi.setSystemTime(start)
    const props = renderRunner({ attempt: { attemptId: 'a1', expiresAtMs: start + 2000 } })
    act(() => { vi.setSystemTime(start + 3000); vi.advanceTimersByTime(1000) })
    expect(props.onSubmit).toHaveBeenCalledWith({ reason: 'timeup' })
    // A second tick must not fire a second submission.
    act(() => { vi.advanceTimersByTime(3000) })
    expect(props.onSubmit).toHaveBeenCalledTimes(1)
  })

  it('a time-up hand-in that could not be marked says so on the exam screen, and Try again resubmits', () => {
    const start = new Date('2026-08-20T10:00:00Z').getTime()
    vi.setSystemTime(start)
    const onSubmit = vi.fn()
    const base = {
      mode: QUIZ_MODE.EXAM, questions: STRIPPED,
      attempt: { attemptId: 'a1', expiresAtMs: start + 2000 },
      clockOffsetMs: 0, answers: { q1: 1 }, flags: {}, revealed: {}, strictForward: false,
      currentIndex: 0, resumed: false, readAloud: { enabled: false }, submitting: false,
      onChoose: vi.fn(), onNavigate: vi.fn(), onToggleFlag: vi.fn(), onSubmit,
      onAbandon: vi.fn(), onSwitchToPractice: vi.fn(), onExit: vi.fn(),
    }
    const { rerender } = render(<MemoryRouter><QuizRunner {...base} /></MemoryRouter>)
    act(() => { vi.setSystemTime(start + 3000); vi.advanceTimersByTime(1000) })
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'timeup' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // The page hands the failure back; the clock will not fire again.
    rerender(<MemoryRouter><QuizRunner {...base} submitError="We could not reach the server to mark your paper. Your answers are safe." /></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not reach the server/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(onSubmit).toHaveBeenLastCalledWith({ reason: 'timeup' })

    // While it is marking, the button cannot be pressed twice.
    rerender(<MemoryRouter><QuizRunner {...base} submitting submitError="x" /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Marking…' })).toBeDisabled()
  })

  it('says it is marking until the marks are back, and nothing can close or restart it', async () => {
    const onSubmit = vi.fn()
    const base = {
      mode: QUIZ_MODE.EXAM, questions: STRIPPED, attempt: { attemptId: 'a1', expiresAtMs: Date.now() + 5_400_000 },
      clockOffsetMs: 0, answers: { q1: 0, q2: 0 }, flags: {}, revealed: {}, currentIndex: 1, readAloud: { enabled: false },
      onChoose: vi.fn(), onNavigate: vi.fn(), onToggleFlag: vi.fn(), onSubmit,
      onAbandon: vi.fn(), onSwitchToPractice: vi.fn(), onLeaveForNow: vi.fn(), onExit: vi.fn(),
    }
    const at = (more) => <MemoryRouter><QuizRunner {...base} {...more} /></MemoryRouter>
    const { rerender } = render(at())
    fireEvent.click(screen.getByRole('button', { name: /Finish and submit/ }))
    fireEvent.click(screen.getByRole('button', { name: /Submit my answers/ }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    rerender(at({ submitting: true }))
    const sheet = screen.getByRole('dialog')
    expect(sheet).toHaveTextContent('Your answers are being marked. Keep this page open.')
    expect(sheet.querySelector('.lhx-btn-primary')).toBeDisabled()
    expect(sheet.querySelector('.lhx-btn-primary')).toHaveTextContent('Marking your paper…')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.querySelector('.pq-timer')).toHaveTextContent('Marking…')
    // A failure closes the pop-up, so its message and Try again can be seen.
    rerender(at({ submitError: 'We could not reach the server.' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('We could not reach the server.')
  })

  it('practice has no clock at all', () => {
    renderRunner({ mode: QUIZ_MODE.PRACTICE, attempt: null })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.getByText('Practice')).toBeInTheDocument()
  })
})

describe('QuizRunner — practice mode', () => {
  it('waits for a tap rather than offering a Next button', () => {
    renderRunner({ mode: QUIZ_MODE.PRACTICE, attempt: null, questions: QUESTIONS })
    expect(screen.getByText('Tap the answer you think is right')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Next$/ })).not.toBeInTheDocument()
  })

  it('reveals the verdict and the coaching once answered', () => {
    renderRunner({
      mode: QUIZ_MODE.PRACTICE,
      attempt: null,
      questions: QUESTIONS.map((q) => ({ ...q, explanationStatus: 'approved', why: 'Vowel sound.' })),
      answers: { q1: 0 },
      revealed: { q1: true },
    })
    expect(document.querySelector('.pq-opt.is-correct')).toBeTruthy()
    expect(document.querySelector('.pq-opt.is-wrong')).toBeTruthy()
    expect(screen.getByText('Vowel sound.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue/ })).toBeInTheDocument()
  })

  it('offers no flag and no exit sheet', async () => {
    const props = renderRunner({ mode: QUIZ_MODE.PRACTICE, attempt: null, questions: QUESTIONS })
    expect(screen.queryByRole('button', { name: /^Flag$/ })).not.toBeInTheDocument()
    // Leaving practice is free (§1) — no warning, no void.
    await userEvent.click(screen.getByRole('button', { name: /Leave practice/ }))
    expect(props.onExit).toHaveBeenCalled()
    expect(props.onAbandon).not.toHaveBeenCalled()
  })
})

describe('QuizRunner — the keyboard stays with the learner', () => {
  // A page that keeps the answers and the place, as PaperQuizPage does.
  function Paper({ mode, startAt = 0, startRevealed = {}, startAnswers = {} }) {
    const [currentIndex, setCurrentIndex] = useState(startAt)
    const [answers, setAnswers] = useState(startAnswers)
    const [revealed, setRevealed] = useState(startRevealed)
    const practice = mode === QUIZ_MODE.PRACTICE
    return (
      <MemoryRouter>
        <QuizRunner
          mode={mode}
          questions={practice ? QUESTIONS : STRIPPED}
          attempt={practice ? null : { attemptId: 'a1', expiresAtMs: Date.now() + 5_400_000 }}
          clockOffsetMs={0}
          answers={answers}
          flags={{}}
          revealed={revealed}
          currentIndex={currentIndex}
          readAloud={{ enabled: false }}
          onChoose={(q, i) => {
            setAnswers((a) => ({ ...a, [q.id]: i }))
            if (practice) setRevealed((r) => ({ ...r, [q.id]: true }))
            return false
          }}
          onNavigate={setCurrentIndex}
          onToggleFlag={vi.fn()} onSubmit={vi.fn()} onAbandon={vi.fn()} onSwitchToPractice={vi.fn()} onExit={vi.fn()}
        />
      </MemoryRouter>
    )
  }
  const count = (n) => screen.getByRole('heading', { level: 1, name: `Question ${n} of 2` })

  it('practice: an answer moves on to Continue, and Continue to the next question', async () => {
    render(<Paper mode={QUIZ_MODE.PRACTICE} />)
    expect(count(1)).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: /^A\. a$/ }))
    expect(screen.getByRole('button', { name: /Continue/ })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(count(2)).toHaveFocus()
  })

  it('exam: Next moves to the next question, and an answer leaves the focus on it', async () => {
    render(<Paper mode={QUIZ_MODE.EXAM} />)
    const first = screen.getByRole('button', { name: /^A\. a$/ })
    await userEvent.click(first)
    expect(first).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: /^Next$/ }))
    expect(count(2)).toHaveFocus()
  })

  it('going back to an answered question starts at the question, not at Continue', async () => {
    render(<Paper mode={QUIZ_MODE.PRACTICE} startAt={1} startAnswers={{ q1: 1 }} startRevealed={{ q1: true }} />)
    await userEvent.click(screen.getByRole('button', { name: /^Back$/ }))
    expect(screen.getByRole('button', { name: /Continue/ })).toBeInTheDocument()
    expect(count(1)).toHaveFocus()
  })

  it('says which answer is chosen, before marking and after', async () => {
    render(<Paper mode={QUIZ_MODE.EXAM} />)
    await userEvent.click(screen.getByRole('button', { name: /^B\. an$/ }))
    expect(screen.getByRole('button', { name: /^B\. an$/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^A\. a$/ })).toHaveAttribute('aria-pressed', 'false')
    cleanup()
    render(<Paper mode={QUIZ_MODE.PRACTICE} />)
    await userEvent.click(screen.getByRole('button', { name: /^A\. a$/ }))
    expect(screen.getByRole('button', { name: /Your answer, wrong/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Correct answer/ })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('QuizRunner — practice, going back after a resume', () => {
  const THREE = [
    ...QUESTIONS,
    { id: 'q3', n: 3, section: 'Grammar', text: 'She is ..... than me.', options: ['tall', 'taller'], correctAnswer: 'B' },
  ]

  it('a resumed practice on question 3 offers Back to question 2', async () => {
    const props = renderRunner({
      mode: QUIZ_MODE.PRACTICE,
      attempt: null,
      questions: THREE,
      answers: { q1: 1, q2: 0 },
      revealed: { q1: true, q2: true },
      currentIndex: 2,
      resumed: true,
    })
    await userEvent.click(screen.getByRole('button', { name: /^Back$/ }))
    expect(props.onNavigate).toHaveBeenCalledWith(1)
  })

  it('question 1 has no Back', () => {
    renderRunner({ mode: QUIZ_MODE.PRACTICE, attempt: null, questions: THREE })
    expect(screen.queryByRole('button', { name: /^Back$/ })).not.toBeInTheDocument()
  })

  it('an earlier answered question shows its locked answer, Back and Continue', () => {
    renderRunner({
      mode: QUIZ_MODE.PRACTICE,
      attempt: null,
      questions: THREE,
      answers: { q1: 1, q2: 0 },
      revealed: { q1: true, q2: true },
      currentIndex: 1,
    })
    expect(document.querySelector('.pq-opt.is-chosen, .pq-opt.is-wrong')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Back$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue/ })).toBeInTheDocument()
  })

  it('the grid jumps back to question 1 but cannot skip past the first blank', async () => {
    const props = renderRunner({
      mode: QUIZ_MODE.PRACTICE,
      attempt: null,
      questions: [...THREE, { id: 'q4', n: 4, text: 'Last one', options: ['x', 'y'], correctAnswer: 'A' }],
      answers: { q1: 1, q2: 0 },
      revealed: { q1: true, q2: true },
      currentIndex: 2,
    })
    await userEvent.click(screen.getByRole('button', { name: /Review all questions/ }))
    // No flags in practice, so the legend leaves them out.
    expect(screen.queryByText('Flagged')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Question 4, not answered/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Question 3, not answered/ })).not.toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Question 1, answered/ }))
    expect(props.onNavigate).toHaveBeenCalledWith(0)
  })
})

describe('QuizRunner — the Android back button', () => {
  // The native shell calls handleBackPress() before it touches history
  // (src/utils/nativeShell.js). These drive that same entry point.
  let handleBackPress
  beforeEach(async () => {
    const core = await import('../../../../shared/utils/backHandlerCore')
    core.__resetBackHandlers()
    handleBackPress = core.handleBackPress
  })

  it('in an exam, back opens the exit sheet instead of leaving', () => {
    const props = renderRunner()
    let taken
    act(() => { taken = handleBackPress() })
    expect(taken).toBe(true)
    expect(screen.getByRole('dialog', { name: /Leave the exam/ })).toBeInTheDocument()
    expect(props.onAbandon).not.toHaveBeenCalled()
    expect(props.onExit).not.toHaveBeenCalled()
  })

  it('back on the exit sheet means "stay" — it never abandons', () => {
    const props = renderRunner()
    act(() => { handleBackPress() })
    let taken
    act(() => { taken = handleBackPress() })
    expect(taken).toBe(true)
    expect(screen.queryByRole('dialog', { name: /Leave the exam/ })).not.toBeInTheDocument()
    expect(props.onAbandon).not.toHaveBeenCalled()
  })

  it('back closes the review grid first, and only then asks about leaving', async () => {
    renderRunner()
    await userEvent.click(screen.getByRole('button', { name: /Review all questions/ }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    act(() => { handleBackPress() })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() => { handleBackPress() })
    expect(screen.getByRole('dialog', { name: /Leave the exam/ })).toBeInTheDocument()
  })

  it('practice does not take the press — back just goes back', () => {
    renderRunner({ mode: QUIZ_MODE.PRACTICE, questions: QUESTIONS, attempt: null })
    let taken
    act(() => { taken = handleBackPress() })
    expect(taken).toBe(false)
  })

  it('after the runner unmounts nothing is left holding the button', () => {
    renderRunner()
    cleanup()
    expect(handleBackPress()).toBe(false)
  })
})
