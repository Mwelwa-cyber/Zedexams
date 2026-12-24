/**
 * The cover — the screen that has to sell sitting a 90-minute exam to a
 * 12-year-old, and the one place the mode choice is made.
 *
 * Three behaviours are pinned here because they are decisions rather than
 * styling, and each fails silently:
 *
 *   • there is NO remembered default (§1). A child who practised yesterday may
 *     want the real thing today, so nothing reads a stored mode.
 *   • the best-score card is HIDDEN on a first attempt. A ring at 0/60 above
 *     the words "best score" is a discouraging thing to show a child who has
 *     not started, and an empty ring renders perfectly well.
 *   • a locked Exam card still names what the learner CAN do. §8's carried-over
 *     guardrail: the leave path is never a dead end.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The cover reads the theme to draw its day/night toggle. The provider is not
// mounted here, so the hook is stubbed per test (default: no provider, which
// throws exactly as the real one does and must leave the page intact).
vi.mock('../../../../contexts/ThemeContext', () => ({ useTheme: vi.fn() }))

import PaperQuizCover from './PaperQuizCover'
import { useTheme } from '../../../../contexts/ThemeContext'
import { EXAM_ACCESS } from '../lib/examAccess'
import { QUIZ_MODE, modeFeatures } from '../lib/quizModes'

const PAPER = { id: 'p1', title: 'Grade 7 English', subject: 'english', grade: 7, year: 2026, sourceLabel: 'PRISCA mock' }

function renderCover(overrides = {}) {
  const props = {
    paper: PAPER,
    totalQuestions: 60,
    durationMin: 90,
    subjectLabel: 'English',
    history: null,
    examAccess: { allowed: true, reason: EXAM_ACCESS.OK },
    mode: QUIZ_MODE.EXAM,
    onModeChange: vi.fn(),
    strictForward: false,
    onStrictForwardChange: vi.fn(),
    onStart: vi.fn(),
    starting: false,
    startError: '',
    bookmarked: false,
    onToggleBookmark: vi.fn(),
    onOpenAnswers: vi.fn(),
    back: { label: 'Back to the paper', go: vi.fn() },
    ...overrides,
  }
  const view = render(<MemoryRouter><PaperQuizCover {...props} /></MemoryRouter>)
  const rerender = (next) => view.rerender(
    <MemoryRouter><PaperQuizCover {...props} {...next} /></MemoryRouter>,
  )
  return Object.assign(props, { rerender })
}

beforeEach(() => {
  useTheme.mockImplementation(() => { throw new Error('useTheme must be used inside ThemeProvider') })
})

describe('PaperQuizCover', () => {
  it('states the paper\'s own facts, not a template\'s', () => {
    renderCover()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grade 7: English')
    expect(screen.getByText('Past-paper quiz · PRISCA mock 2026')).toBeInTheDocument()
    expect(screen.getByText('60 questions · 90 min')).toBeInTheDocument()
    // The duration is the PAPER's, and it reaches the exam card's copy too.
    expect(screen.getByText(/90 minutes on the clock/)).toBeInTheDocument()
  })

  it('says "about" when the clock is not the paper\'s own number', () => {
    // The reported bug's other half. A paper whose cover has not been read
    // still needs a clock, but offering an approximation in the same voice as
    // a printed "EXACTLY 60 MINUTES" is what made a 90-minute default look
    // like a fact about the paper.
    renderCover({ durationMin: 75, durationExact: false })
    expect(screen.getByText(/About 75 minutes on the clock/)).toBeInTheDocument()
    expect(screen.getByText(/· about 75 min$/)).toBeInTheDocument()
  })

  it('states an exact duration plainly, with no hedge', () => {
    renderCover({ durationMin: 60, durationExact: true })
    expect(screen.getByText('60 minutes on the clock.')).toBeInTheDocument()
    expect(screen.getByText(/· 60 min$/)).toBeInTheDocument()
    expect(screen.queryByText(/About 60 minutes/)).not.toBeInTheDocument()
  })

  it('hides the best-score card entirely on a first attempt', () => {
    renderCover({ history: null })
    expect(screen.queryByText('BEST')).not.toBeInTheDocument()
    expect(screen.queryByText(/practised this paper/)).not.toBeInTheDocument()
  })

  it('shows the best score, the count and the weakest part once there is one', () => {
    renderCover({
      history: { attempts: 2, best: { right: 38, total: 60, percent: 63 }, weakestPart: 'Spelling' },
    })
    // "BEST" at 13px; the sentence beside the ring says "your best so far".
    expect(screen.getByText('BEST')).toBeInTheDocument()
    expect(screen.getByText('38')).toBeInTheDocument()
    expect(screen.getByText(/twice/)).toBeInTheDocument()
    expect(screen.getByText(/Spelling is your weakest part/)).toBeInTheDocument()
  })

  it('opens the learner\'s marked answers from the best-score card', async () => {
    const onOpenAnswers = vi.fn()
    renderCover({
      onOpenAnswers,
      history: { attempts: 1, best: { right: 38, total: 60, percent: 63 }, weakestPart: null },
    })
    expect(screen.queryByText(/weakest part/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /See my answers/ }))
    expect(onOpenAnswers).toHaveBeenCalled()
  })

  it('names the question a half-done practice run carries on from, and can start again', async () => {
    const props = renderCover({ mode: QUIZ_MODE.PRACTICE, place: { question: 7, answered: 6 }, onStartAgain: vi.fn(async () => {}) })
    expect(screen.queryByRole('button', { name: 'Start practising' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Carry on from question 7' }))
    expect(props.onStart).toHaveBeenCalledTimes(1)
    // Starting again forgets their answers, so it is asked first.
    await userEvent.click(screen.getByRole('button', { name: 'Start again from question 1' }))
    expect(props.onStartAgain).not.toHaveBeenCalled()
    const ask = screen.getByRole('dialog')
    await userEvent.click(within(ask).getByRole('button', { name: /^Start again/ }))
    expect(props.onStartAgain).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not offer to start practice again while an exam is running', () => {
    renderCover({ mode: QUIZ_MODE.PRACTICE, place: { question: 7, answered: 6 }, onStartAgain: vi.fn(), running: { minutesLeft: 5, answered: 1 } })
    expect(screen.queryByRole('button', { name: 'Start again from question 1' })).not.toBeInTheDocument()
  })

  it('goes back with the shared button', async () => {
    const props = renderCover()
    await userEvent.click(screen.getByRole('button', { name: 'Back to the paper' }))
    expect(props.back.go).toHaveBeenCalledTimes(1)
  })

  it('says an exam is still running and offers to carry it on, without starting it', () => {
    const props = renderCover({ running: { minutesLeft: 12, answered: 7 } })
    expect(screen.getByRole('status')).toHaveTextContent('Your exam is still running. 12 minutes left. 7 of 60 answered.')
    expect(screen.getByRole('button', { name: 'Carry on the exam' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start the exam' })).not.toBeInTheDocument()
    // Strict order belongs to the exam already under way.
    expect(screen.queryByText('Strict order')).not.toBeInTheDocument()
    expect(props.onStart).not.toHaveBeenCalled()
    props.rerender({ running: { minutesLeft: 1, answered: 0 } })
    expect(screen.getByRole('status')).toHaveTextContent('1 minute left. No answers yet.')
  })

  it('warns that practice ends the running exam, and asks before it does', async () => {
    const onCarryOnExam = vi.fn()
    const props = renderCover({ running: { minutesLeft: 12, answered: 7 }, mode: QUIZ_MODE.PRACTICE, onCarryOnExam })
    expect(screen.getByRole('status')).toHaveTextContent('Starting practice ends your exam. It will not be counted. 12 minutes left.')
    expect(screen.queryByText('Your exam is still running.')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Start practising' }))
    expect(props.onStart).not.toHaveBeenCalled()
    const sheet = screen.getByRole('dialog', { name: 'End your exam?' })
    expect(sheet).toHaveTextContent('7 of 60')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Carry on the exam' }))
    expect(onCarryOnExam).toHaveBeenCalledTimes(1)
    expect(props.onStart).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Start practising' }))
    await userEvent.click(screen.getByRole('button', { name: 'End the exam and practise' }))
    expect(props.onStart).toHaveBeenCalledTimes(1)
  })

  it('starts practice at once when no exam is running', async () => {
    const props = renderCover({ mode: QUIZ_MODE.PRACTICE })
    await userEvent.click(screen.getByRole('button', { name: 'Start practising' }))
    expect(props.onStart).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('promises explanations only when the paper has them all', () => {
    const props = renderCover({ mode: QUIZ_MODE.PRACTICE })
    expect(screen.getByText('The right answer is shown every time')).toBeInTheDocument()
    expect(screen.queryByText(/Every answer is explained/)).not.toBeInTheDocument()
    props.rerender({
      mode: QUIZ_MODE.PRACTICE,
      practiceFeatures: modeFeatures(QUIZ_MODE.PRACTICE, { fullyExplained: true, freeLine: 'The first 30 questions are free' }),
    })
    expect(screen.getByText('Every answer is explained')).toBeInTheDocument()
    expect(screen.getByText('The first 30 questions are free')).toBeInTheDocument()
  })

  it('expands only the SELECTED mode card', () => {
    // A screen offering two choices should not be a wall of sixteen bullets.
    renderCover({ mode: QUIZ_MODE.EXAM })
    expect(screen.getByText(/The clock counts down/)).toBeInTheDocument()
    expect(screen.queryByText(/Every answer is explained/)).not.toBeInTheDocument()
  })

  it('reports a mode change rather than remembering one', async () => {
    // §1: "there is no remembered default." The parent owns the choice; this
    // component never reads or writes a preference.
    const props = renderCover({ mode: QUIZ_MODE.EXAM })
    await userEvent.click(screen.getByRole('button', { name: /Practice/ }))
    expect(props.onModeChange).toHaveBeenCalledWith(QUIZ_MODE.PRACTICE)
  })

  it('offers the exam settings only in exam mode', async () => {
    renderCover({ mode: QUIZ_MODE.EXAM })
    expect(screen.getByText('Strict order')).toBeInTheDocument()
    // The reload promise survives as a footnote — a child about to give up an
    // hour is told BEFORE they start that a refresh will not take it away.
    expect(screen.getByText(/You can leave and come back, but the clock keeps running/)).toBeInTheDocument()
  })

  it('does not offer exam settings in practice mode', () => {
    renderCover({ mode: QUIZ_MODE.PRACTICE })
    expect(screen.queryByText('Strict order')).not.toBeInTheDocument()
  })

  it('strictForward is OFF by default and is a real switch', async () => {
    const props = renderCover({ strictForward: false })
    const sw = screen.getByRole('switch', { name: /Strict order/i })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(sw)
    expect(props.onStrictForwardChange).toHaveBeenCalledWith(true)
  })

  it('a locked exam card names what the learner CAN do instead', () => {
    // §8: the leave path is never a dead end, and a mode card that only says
    // "no" is a dead end with a padlock on it.
    renderCover({ examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER } })
    expect(screen.getByText('Exam mode needs the whole paper')).toBeInTheDocument()
    expect(screen.getByText(/Practise the free section now/)).toBeInTheDocument()
  })

  it('never shows a price, a plan or a currency (§8)', () => {
    renderCover({ examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER } })
    const text = document.body.textContent
    expect(text).not.toMatch(/kwacha|ZMW|premium|subscri|upgrade|\bpay\b/i)
  })

  it('tapping the locked Exam card asks for the unlock, and does not select Exam', async () => {
    const onLockedExamTap = vi.fn()
    const props = renderCover({
      mode: QUIZ_MODE.PRACTICE,
      examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER },
      onLockedExamTap,
    })
    const card = screen.getByRole('button', { name: /Exam mode needs the whole paper/ })
    expect(card).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(card)
    expect(onLockedExamTap).toHaveBeenCalledTimes(1)
    expect(props.onModeChange).not.toHaveBeenCalled()
  })

  it('without an unlock handler the locked Exam card is inert (signed out, empty paper)', async () => {
    const props = renderCover({
      mode: QUIZ_MODE.PRACTICE,
      examAccess: { allowed: false, reason: EXAM_ACCESS.SIGNED_OUT },
    })
    const card = screen.getByRole('button', { name: /Sign in to sit this as an exam/ })
    expect(card).toBeDisabled()
    await userEvent.click(card)
    expect(props.onModeChange).not.toHaveBeenCalled()
  })

  it('refuses to start an exam the learner may not sit', () => {
    renderCover({ examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER } })
    expect(screen.getByRole('button', { name: /Start the exam/ })).toBeDisabled()
  })

  it('surfaces a start failure rather than swallowing it', () => {
    renderCover({ startError: 'You need a connection to start an exam.' })
    expect(screen.getByText(/You need a connection/)).toBeInTheDocument()
  })

  it('renders without a theme provider, just without the day/night toggle', () => {
    renderCover()
    expect(screen.queryByRole('button', { name: /day mode|night mode/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Start the exam/ })).toBeInTheDocument()
  })

  it('offers night mode on a light page and writes a MODE, not a palette', async () => {
    // Same contract as the learner header's pill: what it REPORTS is the
    // palette on screen, what it WRITES is a mode, so tapping it is an answer.
    const setThemeMode = vi.fn()
    useTheme.mockReturnValue({ theme: 'oatmeal', setThemeMode })
    renderCover()
    await userEvent.click(screen.getByRole('button', { name: 'Switch to night mode' }))
    expect(setThemeMode).toHaveBeenCalledWith('dark')
  })

  it('offers day mode on a dark page', async () => {
    const setThemeMode = vi.fn()
    useTheme.mockReturnValue({ theme: 'midnight', setThemeMode })
    renderCover()
    await userEvent.click(screen.getByRole('button', { name: 'Switch to day mode' }))
    expect(setThemeMode).toHaveBeenCalledWith('light')
  })

  // Less crowded pass (2026-12-24): the choice is asked as a question, not as
  // "Step 1" and "Step 2", and the one exam setting keeps a heading for a
  // screen reader only.
  it('asks one question over the two modes and keeps the exam setting under its own heading', () => {
    renderCover({ mode: QUIZ_MODE.EXAM })
    expect(screen.getByRole('heading', { name: 'How do you want to do it?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Exam settings' })).toBeInTheDocument()
    expect(screen.queryByText(/Step \d/)).not.toBeInTheDocument()
  })

  it('drops the settings heading with its content in practice mode', () => {
    renderCover({ mode: QUIZ_MODE.PRACTICE })
    expect(screen.queryByRole('heading', { name: 'Exam settings' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Start practising/ })).toBeInTheDocument()
    // The expanded Practice card already says it; a note would repeat it.
    expect(screen.queryByText(/Leaving early/)).not.toBeInTheDocument()
  })

  describe('opens on a mode the learner can start (2026-12-20)', () => {
    // Signed out, the cover used to open with the locked Exam card selected
    // and Start greyed out until the visitor found the Practice card.
    it('moves a signed-out visitor to Practice', () => {
      const props = renderCover({
        mode: QUIZ_MODE.EXAM,
        examAccess: { allowed: false, reason: EXAM_ACCESS.SIGNED_OUT },
      })
      expect(props.onModeChange).toHaveBeenCalledWith(QUIZ_MODE.PRACTICE)
    })

    it('moves a learner without the whole paper to Practice', () => {
      const props = renderCover({
        mode: QUIZ_MODE.EXAM,
        examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER },
      })
      expect(props.onModeChange).toHaveBeenCalledWith(QUIZ_MODE.PRACTICE)
    })

    it('keeps Exam for a learner who may sit it', () => {
      const props = renderCover({ mode: QUIZ_MODE.EXAM })
      expect(props.onModeChange).not.toHaveBeenCalled()
    })

    it('goes back to Exam when access arrives a beat later, if the move was its own', () => {
      const props = renderCover({
        mode: QUIZ_MODE.EXAM,
        examAccess: { allowed: false, reason: EXAM_ACCESS.NEEDS_FULL_PAPER },
      })
      expect(props.onModeChange).toHaveBeenLastCalledWith(QUIZ_MODE.PRACTICE)
      // The page applies the change, then the profile loads and unlocks it.
      props.rerender({ mode: QUIZ_MODE.PRACTICE })
      props.rerender({ mode: QUIZ_MODE.PRACTICE, examAccess: { allowed: true, reason: EXAM_ACCESS.OK } })
      expect(props.onModeChange).toHaveBeenLastCalledWith(QUIZ_MODE.EXAM)
    })

    it('never changes a mode the learner chose', async () => {
      const props = renderCover({ mode: QUIZ_MODE.EXAM })
      await userEvent.click(screen.getByRole('button', { name: /Practice/ }))
      expect(props.onModeChange).toHaveBeenCalledTimes(1)
      props.rerender({ mode: QUIZ_MODE.PRACTICE })
      expect(props.onModeChange).toHaveBeenCalledTimes(1)
    })

    it('leaves a practising learner on Practice when they come back to the cover', () => {
      const props = renderCover({ mode: QUIZ_MODE.PRACTICE })
      expect(props.onModeChange).not.toHaveBeenCalled()
    })
  })

  it('still opens the last practice when there is an exam score too', async () => {
    const onOpenPracticeAnswers = vi.fn()
    renderCover({ history: { attempts: 1, best: { right: 20, total: 50 } }, lastPractice: { right: 12, total: 30 }, onOpenPracticeAnswers })
    expect(screen.getByText('See my answers')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Last time you practised, you got 12 of 30/ }))
    expect(onOpenPracticeAnswers).toHaveBeenCalledTimes(1)
  })

  it('asks whether practice done before signing in is theirs, and keeps it on yes', async () => {
    const onKeepFound = vi.fn()
    renderCover({ foundPractice: { answered: 12, finished: false }, onKeepFound })
    expect(screen.getByText(/Before you signed in/)).toHaveTextContent('somebody answered 12 questions of this paper on this phone')
    await userEvent.click(screen.getByRole('button', { name: /That was me/ }))
    expect(onKeepFound).toHaveBeenCalledTimes(1)
  })
})
