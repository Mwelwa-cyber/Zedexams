/**
 * The setup wizard's behaviour. The rules are unit-tested under plain node
 * (scripts/test-setup-wizard.mjs); what needs a DOM is the wiring — that the
 * subject list really re-derives from the grade the learner just tapped, that
 * the progress bar fills, and that the one profile write carries what the
 * four screens collected.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockUpdate = vi.fn()
let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile, updateProfileFields: mockUpdate, isLearner: true }),
}))

const mockRequestPush = vi.fn().mockResolvedValue('granted')
vi.mock('../../../services/notifications/fcm', () => ({
  requestPushPermission: (...a) => mockRequestPush(...a),
}))

import LearnerSetupPage from './LearnerSetupPage'
import { GRADES, LEARNER_GRADES } from '../../../config/curriculum'

// The grade this spec drives the wizard with: whichever one is open first.
// Hard-coding a grade here is how the spec broke when the rollout narrowed.
const OPEN_GRADE = LEARNER_GRADES[0]

function mount() {
  return render(
    <MemoryRouter initialEntries={['/setup']}>
      <Routes>
        <Route path="/setup" element={<LearnerSetupPage />} />
        <Route path="/dashboard" element={<div>HOME</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const cont = () => screen.getByRole('button', { name: /^continue$/i })

beforeEach(() => {
  mockUpdate.mockReset().mockResolvedValue(undefined)
  mockProfile = { id: 'l1', role: 'learner', grade: '' }
})

describe('LearnerSetupPage', () => {
  it('centres Zed’s picture, which is a block that text-align does not move', () => {
    // As text: jsdom applies no stylesheet.
    const css = readFileSync('src/features/learnerOnboarding/onboarding.css', 'utf8')
    expect(/\.lhx-ob-hero img \{([^}]*)\}/.exec(css)[1]).toMatch(/margin-inline: auto;/)
  })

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

  it('"I’m in another grade" saves the real grade and skips the other steps', async () => {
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

  it('fills one more progress dot per step', () => {
    const { container } = mount()
    const on = () => container.querySelectorAll('.lhx-ob-step.is-on').length
    expect(container.querySelectorAll('.lhx-ob-step')).toHaveLength(4)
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
    expect(cont()).toBeEnabled()
  })

  it('walks all four screens and writes once, then lands Home', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: `Grade ${OPEN_GRADE}` }))
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /English/ }))
    fireEvent.click(cont())
    expect(screen.getByRole('heading', { name: /meet zed/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    expect(screen.getByRole('heading', { name: /stay on track/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /yes, remind me/i }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    const patch = mockUpdate.mock.calls[0][0]
    expect(patch.grade).toBe(String(OPEN_GRADE))
    expect(patch.learnerSubjects).toEqual(['english'])
    expect(patch.notificationPrefs.categories.learning).toBe(true)
    expect(patch.notificationPrefs.channels.push).toBe(true)
    await waitFor(() => expect(screen.getByText('HOME')).toBeInTheDocument())
  })

  it('asks for the school beside the grade, and saves it with the rest', async () => {
    // Moved here from the sign-up form (2026-12-20). Optional.
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.change(screen.getByLabelText(/your school/i), { target: { value: ' Lusaka Academy ' } })
    fireEvent.click(cont())
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect(mockUpdate.mock.calls[0][0].school).toBe('Lusaka Academy')
  })

  it('writes no school when the learner skips it', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect('school' in mockUpdate.mock.calls[0][0]).toBe(false)
  })

  it('"Not now" still completes setup — it answers the question, it does not skip it', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    const patch = mockUpdate.mock.calls[0][0]
    expect(patch.grade).toBe('7')
    expect(patch.notificationPrefs.channels.push).toBe(false)
  })

  it('picking every subject stores "no narrowing" rather than freezing the list', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Grade 7' }))
    fireEvent.click(cont())
    for (const b of screen.getAllByRole('button', { pressed: false })) {
      if (b.className.includes('lhx-ob-subject')) fireEvent.click(b)
    }
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /not now/i }))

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
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /yes, remind me/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t save/i))
    expect(screen.getByRole('button', { name: /yes, remind me/i })).toBeEnabled()
    expect(screen.queryByText('HOME')).toBeNull()
  })

  it('carries no learner chrome — setup is not somewhere you tab away from', () => {
    const { container } = mount()
    expect(container.querySelector('.lhx-nav')).toBeNull()
    expect(container.querySelector('.lhx-topbar')).toBeNull()
  })

  it('"Yes, remind me" asks the device for push, and a refusal keeps push off', async () => {
    mockRequestPush.mockResolvedValueOnce('denied')
    mount()
    fireEvent.click(screen.getByRole('button', { name: `Grade ${OPEN_GRADE}` }))
    fireEvent.click(cont())
    fireEvent.click(cont())
    fireEvent.click(screen.getByRole('button', { name: /nice to meet you/i }))
    fireEvent.click(screen.getByRole('button', { name: /yes, remind me/i }))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalled())
    expect(mockRequestPush).toHaveBeenCalledWith('u1')
    const patch = mockUpdate.mock.calls.at(-1)[0]
    expect(patch.notificationPrefs.categories.learning).toBe(true)
    expect(patch.notificationPrefs.channels.push).toBe(false)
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
