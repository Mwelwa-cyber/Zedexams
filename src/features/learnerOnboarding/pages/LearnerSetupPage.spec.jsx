/**
 * The setup screen's behaviour. The rules are unit-tested under plain node
 * (scripts/test-setup-wizard.mjs); what needs a DOM is the wiring — one
 * question, one profile write, and where each button goes afterwards.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter, Link, MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockUpdate = vi.fn()
let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile, updateProfileFields: mockUpdate, isLearner: true }),
}))

import LearnerSetupPage from './LearnerSetupPage'
import ScrollToTop from '../../../shared/components/ScrollToTop'
import { resetNavHistory } from '../../../shared/utils/navHistoryCore'
import { FIRST_QUIZ, readFirstQuiz } from '../../../shared/utils/firstQuiz'
import { GRADES, LEARNER_GRADES } from '../../../config/curriculum'

// The grade this spec drives the wizard with: whichever one is open first.
// Hard-coding a grade here is how the spec broke when the rollout narrowed.
const OPEN_GRADE = LEARNER_GRADES[0]

function Quiz() {
  return <div>QUIZ{useLocation().search}</div>
}

function mount(at = '/setup') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/setup" element={<LearnerSetupPage />} />
        <Route path="/dashboard" element={<div>HOME</div>} />
        <Route path="/daily" element={<Quiz />} />
      </Routes>
    </MemoryRouter>,
  )
}

const start = () => screen.getByRole('button', { name: 'Start my 5 questions' })
const later = () => screen.getByRole('button', { name: 'Do this later' })

beforeEach(() => {
  mockUpdate.mockReset().mockResolvedValue(undefined)
  mockProfile = { id: 'l1', role: 'learner', grade: '' }
  localStorage.clear()
  resetNavHistory()
  window.history.replaceState(null, '', '/')
})

describe('LearnerSetupPage', () => {
  it('opens on the only open grade, already picked, for a learner with no grade', () => {
    mount()
    expect(screen.getByRole('heading', { name: /what grade are you in/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'true')
    expect(start()).toBeEnabled()
  })

  it('never picks a grade for a learner whose own grade is waiting to open', () => {
    mockProfile = { id: 'l1', role: 'learner', grade: '5' }
    mount()
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Grade 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /start my/i })).toBeNull()
  })

  it('"I’m in another grade" saves the real grade and offers no quiz', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /another grade/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Grade 5' }))
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Save Grade 5' }))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    const patch = mockUpdate.mock.calls[0][0]
    expect(patch.grade).toBe('5')
    expect('notificationPrefs' in patch).toBe(false)
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument())
    expect(readFirstQuiz('u1')).toBeNull()
  })

  it('offers exactly the grades that are OPEN, not the whole catalogue', () => {
    mount()
    // Driven by the rollout list rather than a literal, so opening a grade is
    // a one-line config change and not a test edit — the assertion that has to
    // keep holding is "offered === open", whatever open currently means.
    for (const g of LEARNER_GRADES) {
      expect(screen.getByRole('button', { name: `Grade ${g}` })).toBeInTheDocument()
    }
    // A catalogue grade that has not opened yet is not offered beside them (it
    // sits behind "I'm in another grade", which leads to the waitlist). This is the
    // point of the staged rollout: Grade 4 content has to be AUTHORABLE before
    // the grade opens (so `GRADES` still lists it and the studios still offer
    // it), but a child tapping it here would land on an empty app.
    for (const g of GRADES.filter((x) => !LEARNER_GRADES.includes(x))) {
      expect(screen.queryByRole('button', { name: `Grade ${g}` })).toBeNull()
    }
    // The mockup's grid draws 8 and 9 too; neither is in the catalogue at all.
    expect(screen.queryByRole('button', { name: 'Grade 8' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Grade 9' })).toBeNull()
  })

  it('one question, one write, then straight into the first quiz', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: `Grade ${OPEN_GRADE}` }))
    fireEvent.click(start())
    expect(await screen.findByText('QUIZ?first=1')).toBeInTheDocument()
    expect(mockUpdate).toHaveBeenCalledTimes(1)
    // The school, subjects and reminders are Settings' own: nothing is written.
    expect(mockUpdate).toHaveBeenCalledWith({ grade: String(OPEN_GRADE), learnerSetup: { version: 1 } })
    expect(readFirstQuiz('u1')).toBe(FIRST_QUIZ.WAITING)
  })

  it('"Do this later" saves the grade, goes Home and keeps the quiz waiting', async () => {
    mount()
    fireEvent.click(later())
    expect(await screen.findByText('HOME')).toBeInTheDocument()
    expect(mockUpdate.mock.calls[0][0].grade).toBe(String(OPEN_GRADE))
    expect(readFirstQuiz('u1')).toBe(FIRST_QUIZ.WAITING)
  })

  it('a learner already in an open grade saves and goes Home, with no quiz', async () => {
    mockProfile = { id: 'l1', role: 'learner', grade: String(OPEN_GRADE) }
    mount()
    expect(screen.queryByRole('button', { name: 'Do this later' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('HOME')).toBeInTheDocument()
    expect(readFirstQuiz('u1')).toBeNull()
  })

  it('a failed save says so and offers the button again — it never strands the child', async () => {
    mockUpdate.mockRejectedValue(new Error('offline'))
    mount()
    fireEvent.click(start())

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t save/i))
    expect(start()).toBeEnabled()
    expect(later()).toBeEnabled()
    expect(screen.queryByText(/QUIZ/)).toBeNull()
    expect(readFirstQuiz('u1')).toBeNull()
  })

  it('carries no learner chrome — setup is not somewhere you tab away from', () => {
    const { container } = mount()
    expect(container.querySelector('.lhx-nav')).toBeNull()
    expect(container.querySelector('.lhx-topbar')).toBeNull()
  })

  it.each(['zed', 'notifications', 'subjects'])('an old link to the %s screen opens the grade question', (step) => {
    mount(`/setup?step=${step}`)
    expect(screen.getByRole('heading', { name: /what grade are you in/i })).toBeInTheDocument()
  })

  it('saves a Grade 12 learner in Grade 12, though there is no Grade 12 work yet', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /another grade/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Grade 12' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Grade 12' }))
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument())
    expect(mockUpdate.mock.calls[0][0].grade).toBe('12')
  })

  it('leaves no set-up screen behind the quiz', async () => {
    window.history.replaceState(null, '', '/setup')
    render(
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/setup" element={<LearnerSetupPage />} />
          <Route path="/daily" element={<Quiz />} />
        </Routes>
      </BrowserRouter>,
    )
    fireEvent.click(start())
    await screen.findByText('QUIZ?first=1')
    expect(window.history.state.idx).toBe(0)
  })

  it('changing grade from the coming soon screen leaves one Home in the history, not two', async () => {
    resetNavHistory()
    mockProfile = { id: 'l1', role: 'learner', grade: '5' }
    window.history.replaceState(null, '', '/dashboard')
    render(
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/setup" element={<LearnerSetupPage />} />
          <Route path="/dashboard" element={<Link to="/setup?step=grade">Change my grade</Link>} />
        </Routes>
      </BrowserRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Change my grade' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Grade 7' }))
    fireEvent.click(later())
    await screen.findByRole('link', { name: 'Change my grade' })
    expect(window.history.state.idx).toBe(0)
  })

  it('offers a way out only to a learner who already has a grade', () => {
    const first = mount()
    expect(screen.queryByRole('button', { name: /^back/i })).toBeNull()
    first.unmount()
    mockProfile = { id: 'l1', role: 'learner', grade: '5' }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }))
    expect(screen.getByText('HOME')).toBeInTheDocument()
    expect(mockUpdate).not.toHaveBeenCalled()
  })
})
