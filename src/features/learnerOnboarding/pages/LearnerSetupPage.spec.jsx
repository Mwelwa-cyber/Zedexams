/**
 * The setup wizard's behaviour. The rules are unit-tested under plain node
 * (scripts/test-setup-wizard.mjs); what needs a DOM is the wiring — that the
 * subject list really re-derives from the grade the learner just tapped, that
 * the progress bar fills, and that the one profile write carries what the
 * two screens collected.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter, Link, MemoryRouter, Routes, Route } from 'react-router-dom'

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
import { GRADES, LEARNER_GRADES } from '../../../config/curriculum'

// The grade this spec drives the wizard with: whichever one is open first.
// Hard-coding a grade here is how the spec broke when the rollout narrowed.
const OPEN_GRADE = LEARNER_GRADES[0]

function mount(at = '/setup') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/setup" element={<LearnerSetupPage />} />
        <Route path="/dashboard" element={<div>HOME</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const cont = () => screen.getByRole('button', { name: /^continue$/i })
const start = () => screen.getByRole('button', { name: /^start learning$/i })

beforeEach(() => {
  mockUpdate.mockReset().mockResolvedValue(undefined)
  mockProfile = { id: 'l1', role: 'learner', grade: '' }
  resetNavHistory()
  window.history.replaceState(null, '', '/')
})

describe('LearnerSetupPage', () => {
  it('opens on the only open grade, already picked, for a learner with no grade', () => {
    mount()
    expect(screen.getByRole('heading', { name: /what grade are you in/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'true')
    expect(cont()).toBeEnabled()
  })

  it('never picks a grade for a learner whose own grade is waiting to open', () => {
    mockProfile = { id: 'l1', role: 'learner', grade: '5' }
    mount()
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Grade 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^continue$/i })).toBeNull()
  })

  it('"I’m in another grade" saves the real grade and skips the subjects', async () => {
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

  it('fills one more progress mark per step', () => {
    const { container } = mount()
    const on = () => container.querySelectorAll('.lhx-ob-step.is-on').length
    expect(container.querySelectorAll('.lhx-ob-step')).toHaveLength(2)
    expect(on()).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    expect(on()).toBe(2)
  })

  it('derives the subject chips from the grade that was just picked', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    // The seven Grade 7 subjects, from the same accessor Home reads.
    expect(screen.getByRole('button', { name: /Integrated Science/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Home Economics/ })).toBeInTheDocument()
    // Not a subject a Grade 7 sits.
    expect(screen.queryByRole('button', { name: /Cinyanja/ })).toBeNull()
  })

  it('lets a learner continue without picking any subject', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    expect(start()).toBeEnabled()
  })

  it('asks two things, writes once, then lands Home', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: `Grade ${OPEN_GRADE}` }))
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /English/ }))
    fireEvent.click(start())

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    const patch = mockUpdate.mock.calls[0][0]
    expect(patch.grade).toBe(String(OPEN_GRADE))
    expect(patch.learnerSubjects).toEqual(['english'])
    // Reminders are not asked here and nothing is recorded about them.
    expect('notificationPrefs' in patch).toBe(false)
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument())
  })

  it('asks for the school beside the grade, and saves it with the rest', async () => {
    // Moved here from the sign-up form (2026-12-20). Optional.
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.change(screen.getByLabelText(/your school/i), { target: { value: ' Lusaka Academy ' } })
    fireEvent.click(cont())
    fireEvent.click(start())

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect(mockUpdate.mock.calls[0][0].school).toBe('Lusaka Academy')
  })

  it('writes no school when the learner skips it', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    fireEvent.click(start())

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect('school' in mockUpdate.mock.calls[0][0]).toBe(false)
  })

  it('picking every subject stores "no narrowing" rather than freezing the list', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    for (const b of screen.getAllByRole('button', { pressed: false })) {
      if (b.className.includes('lhx-ob-subject')) fireEvent.click(b)
    }
    fireEvent.click(start())

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    // Empty = every subject the grade takes, so a later curriculum change is
    // picked up instead of being frozen at today's catalogue.
    expect(mockUpdate.mock.calls[0][0].learnerSubjects).toEqual([])
  })

  it('a failed save says so and offers the button again — it never strands the child', async () => {
    mockUpdate.mockRejectedValue(new Error('offline'))
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    fireEvent.click(start())

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t save/i))
    expect(start()).toBeEnabled()
    expect(screen.queryByText('HOME')).toBeNull()
  })

  it('carries no learner chrome — setup is not somewhere you tab away from', () => {
    const { container } = mount()
    expect(container.querySelector('.lhx-nav')).toBeNull()
    expect(container.querySelector('.lhx-topbar')).toBeNull()
  })

  it.each(['zed', 'notifications'])('an old link to the %s screen opens the first question', (step) => {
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

  it('leaves no set-up screen behind Home, whichever way the learner went through it', async () => {
    resetNavHistory()
    window.history.replaceState(null, '', '/setup')
    render(
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/setup" element={<LearnerSetupPage />} />
          <Route path="/dashboard" element={<div>HOME</div>} />
        </Routes>
      </BrowserRouter>,
    )
    fireEvent.click(cont())
    fireEvent.click(await screen.findByRole('button', { name: /^back$/i }))
    await screen.findByRole('heading', { name: /what grade/i })
    expect(window.history.state.idx).toBe(0)
    fireEvent.click(cont())
    fireEvent.click(await screen.findByRole('button', { name: /^start learning$/i }))
    await screen.findByText('HOME')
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
    fireEvent.click(cont())
    fireEvent.click(await screen.findByRole('button', { name: /^start learning$/i }))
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
