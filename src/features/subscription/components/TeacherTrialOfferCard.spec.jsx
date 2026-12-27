import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// Never touches Firebase/network — the callable is mocked at its call site
// (activateExistingTeacherTrialOffer), and useAuth is a plain mock.
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('react-router-dom', () => ({ useNavigate: () => navigateMock }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
const usage = vi.hoisted(() => ({ data: null }))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: (uid) => ({ data: uid ? usage.data : null }),
  TOOL_TO_FEATURE: { lesson_plan: 'plans', scheme_of_work: 'schemes', assessment: 'assessments' },
}))
vi.mock('../services/existingTeacherTrialOfferService', () => ({
  activateExistingTeacherTrialOffer: vi.fn(),
}))

const navigateMock = vi.fn()

import { useAuth } from '../../../contexts/AuthContext'
import { activateExistingTeacherTrialOffer } from '../services/existingTeacherTrialOfferService'
import TeacherTrialOfferCard from './TeacherTrialOfferCard.jsx'

function profile(overrides = {}) {
  return { role: 'teacher', displayName: 'Bwalya Chanda', ...overrides }
}

beforeEach(() => {
  navigateMock.mockClear()
  activateExistingTeacherTrialOffer.mockReset()
  usage.data = null
  try { sessionStorage.clear() } catch { /* ignore */ }
})

describe('TeacherTrialOfferCard — visibility', () => {
  it('an eligible existing teacher sees the offer', () => {
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    render(<TeacherTrialOfferCard />)
    expect(screen.getByText('Try ZedExams free')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Start free/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Maybe Later' })).toBeInTheDocument()
    expect(screen.getByText(/2 lesson plans, 1 scheme of work and 1 test paper/)).toBeInTheDocument()
    expect(screen.getByText(/No days are counted/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/trial|\d+ days/i)
  })

  it('promises only tools a teacher can open', async () => {
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    const { container } = render(<TeacherTrialOfferCard />)
    expect(container).not.toHaveTextContent(/worksheet|homework|notes/i)
    fireEvent.click(screen.getByRole('button', { name: /Start free/ }))
    expect(screen.getByText('Lesson plans')).toBeInTheDocument()
    expect(screen.getByText('Lesson plans').parentElement).toHaveTextContent('2')
    expect(screen.getByText('Scheme of work (full term)').parentElement).toHaveTextContent('1')
    expect(screen.getByText('Test paper with its marking key').parentElement).toHaveTextContent('1')
    expect(container).not.toHaveTextContent(/worksheet|homework|teacher notes|slides|generation|SBA|trial/i)
  })

  it('a teacher whose old 3-day trial is over is offered the free papers once', () => {
    const past = { toDate: () => new Date(Date.now() - 86400000) }
    useAuth.mockReturnValue({ userProfile: profile({ teacherPlan: 'trial', teacherTrialStartedAt: past, teacherTrialEndsAt: past, teacherTrialOffer: { status: 'active' } }) })
    render(<TeacherTrialOfferCard />)
    expect(screen.getByRole('button', { name: /Start free/ })).toBeInTheDocument()
  })

  it('a teacher who has had the free papers is not offered them again', () => {
    const past = { toDate: () => new Date(Date.now() - 86400000) }
    useAuth.mockReturnValue({ userProfile: profile({ teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialStartedAt: past, teacherTrialEndsAt: past }) })
    expect(render(<TeacherTrialOfferCard />).container).toBeEmptyDOMElement()
  })

  it('an ineligible teacher (no offer on record) sees nothing', () => {
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'ineligible' } }) })
    const { container } = render(<TeacherTrialOfferCard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('a teacher shut out at signup because of a colleague is offered it, once per teacher', () => {
    // The old one-per-school rule left these teachers with no offer stamp.
    useAuth.mockReturnValue({ userProfile: profile() })
    render(<TeacherTrialOfferCard />)
    fireEvent.click(screen.getByRole('button', { name: /start free/i }))
    expect(screen.getByText(/Once per teacher\./)).toBeInTheDocument()
    expect(screen.queryByText(/per school/)).toBeNull()
  })

  it('a paid Pro subscriber never sees the offer, even with a stale available flag', () => {
    useAuth.mockReturnValue({
      userProfile: profile({
        teacherTrialOffer: { status: 'available' },
        teacherPlan: 'pro',
        teacherPlanExpiresAt: { toDate: () => new Date(Date.now() + 30 * 86400000) },
      }),
    })
    const { container } = render(<TeacherTrialOfferCard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('learners and admins never see anything, whatever their profile carries', () => {
    useAuth.mockReturnValue({ userProfile: { role: 'learner', teacherTrialOffer: { status: 'available' } } })
    expect(render(<TeacherTrialOfferCard />).container).toBeEmptyDOMElement()
    useAuth.mockReturnValue({ userProfile: { role: 'admin', teacherTrialOffer: { status: 'available' } } })
    expect(render(<TeacherTrialOfferCard />).container).toBeEmptyDOMElement()
  })

  it('a teacher on an old 3-day trial still running sees the active card, not the offer', () => {
    useAuth.mockReturnValue({
      userProfile: profile({
        teacherPlan: 'trial',
        teacherTrialEndsAt: { toDate: () => new Date(Date.now() + 3 * 86400000) },
      }),
    })
    render(<TeacherTrialOfferCard />)
    expect(screen.getByText('Teacher Pro Trial')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start free/ })).not.toBeInTheDocument()
  })
})

describe('TeacherTrialOfferCard — Maybe Later', () => {
  it('dismisses the card without calling the activation callable', async () => {
    const user = userEvent.setup()
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    const { rerender } = render(<TeacherTrialOfferCard />)
    await user.click(screen.getByRole('button', { name: 'Maybe Later' }))
    expect(activateExistingTeacherTrialOffer).not.toHaveBeenCalled()
    rerender(<TeacherTrialOfferCard />)
    expect(screen.queryByText('Try ZedExams free')).not.toBeInTheDocument()
  })

  it('is not dismissible on My Subscription (dismissible=false) — no Maybe Later button at all', () => {
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    render(<TeacherTrialOfferCard dismissible={false} />)
    expect(screen.queryByRole('button', { name: 'Maybe Later' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Start free/ })).toBeInTheDocument()
  })
})

describe('TeacherTrialOfferCard — activation', () => {
  it('disables the button, shows a loading state, then a success confirmation', async () => {
    const user = userEvent.setup()
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    let resolveCall
    activateExistingTeacherTrialOffer.mockReturnValue(new Promise((resolve) => { resolveCall = resolve }))

    render(<TeacherTrialOfferCard />)
    // The offer opens a confirm step; nothing is called until it is confirmed.
    await user.click(screen.getByRole('button', { name: /Start free/ }))
    expect(activateExistingTeacherTrialOffer).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Start now/ }))

    expect(screen.getByRole('button', { name: /Starting/ })).toBeDisabled()
    expect(activateExistingTeacherTrialOffer).toHaveBeenCalledTimes(1)

    resolveCall({
      ok: true, alreadyActive: false, teacherPlan: 'trial',
      teacherTrialKind: 'papers', teacherTrialEndsAtMs: null,
    })

    await waitFor(() => expect(screen.getByText('Your Free starter is ready!')).toBeInTheDocument())
    expect(screen.getByText('Free starter')).toBeInTheDocument()
    expect(screen.queryByText(/day/)).not.toBeInTheDocument()
  })

  it('a failed activation shows an error and never displays a false active state', async () => {
    const user = userEvent.setup()
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    activateExistingTeacherTrialOffer.mockRejectedValue(
      Object.assign(new Error("You've already used a Teacher Pro trial on this account."), { code: 'failed-precondition' }),
    )

    render(<TeacherTrialOfferCard />)
    await user.click(screen.getByRole('button', { name: /Start free/ }))
    await user.click(screen.getByRole('button', { name: /Start now/ }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/already used a Teacher Pro trial/))
    expect(screen.queryByText(/is ready!/)).not.toBeInTheDocument()
    // The button is re-enabled for a retry, never stuck disabled.
    expect(screen.getByRole('button', { name: /Start now/ })).toBeEnabled()
  })

  it('repeated/concurrent taps only call the backend once (button disables synchronously)', async () => {
    const user = userEvent.setup()
    useAuth.mockReturnValue({ userProfile: profile({ teacherTrialOffer: { status: 'available' } }) })
    activateExistingTeacherTrialOffer.mockReturnValue(new Promise(() => {})) // never resolves within the test

    render(<TeacherTrialOfferCard />)
    await user.click(screen.getByRole('button', { name: /Start free/ }))
    const btn = screen.getByRole('button', { name: /Start now/ })
    await user.click(btn)
    // Button is now disabled — a second click cannot fire a second call.
    expect(btn).toBeDisabled()
    expect(activateExistingTeacherTrialOffer).toHaveBeenCalledTimes(1)
  })
})

describe('TeacherTrialOfferCard — the running starter', () => {
  const starter = (ends = null) => profile({ teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: ends && { toDate: () => ends } })

  it('counts the papers left, not days', () => {
    usage.data = { total: true, used: { plans: 1, schemes: 1, assessments: 0 } }
    useAuth.mockReturnValue({ currentUser: { uid: 't1' }, userProfile: starter() })
    const { container, unmount } = render(<TeacherTrialOfferCard />)
    expect(screen.getByText('2 of 4 papers left')).toBeInTheDocument()
    expect(container).not.toHaveTextContent(/day|trial/i)
    unmount()
    render(<TeacherTrialOfferCard compact />)
    expect(screen.getByText('2 of 4 papers left')).toBeInTheDocument()
  })

  it('after the last paper it says how long the downloads stay', () => {
    usage.data = { total: true, used: { plans: 2, schemes: 1, assessments: 1 } }
    useAuth.mockReturnValue({ currentUser: { uid: 't1' }, userProfile: starter(new Date(Date.now() + 6.5 * 86400000)) })
    render(<TeacherTrialOfferCard />)
    expect(screen.getByText('Downloads open for 7 days')).toBeInTheDocument()
    expect(screen.getByText(/made all your free papers/)).toBeInTheDocument()
  })
})

describe('TeacherTrialOfferCard — an old 3-day trial still running', () => {
  it('shows the correct days remaining and expiry date from the exact server timestamp', () => {
    const expiresAt = new Date(Date.now() + 4.4 * 86400000) // rounds up to 5 days
    useAuth.mockReturnValue({
      userProfile: profile({ teacherPlan: 'trial', teacherTrialEndsAt: { toDate: () => expiresAt } }),
    })
    render(<TeacherTrialOfferCard />)
    expect(screen.getByText('5 days left')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Explore Pro tools/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Upgrade to Teacher Pro/ })).toBeInTheDocument()
  })

  it('a lapsed trial whose teacher has paid before shows nothing here', () => {
    useAuth.mockReturnValue({
      userProfile: profile({
        teacherPlan: 'trial',
        teacherPlanActivatedAt: { toDate: () => new Date(Date.now() - 30 * 86400000) },
        teacherTrialEndsAt: { toDate: () => new Date(Date.now() - 86400000) },
      }),
    })
    const { container } = render(<TeacherTrialOfferCard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('hideActive suppresses the active body (My Subscription already shows it elsewhere)', () => {
    useAuth.mockReturnValue({
      userProfile: profile({ teacherPlan: 'trial', teacherTrialEndsAt: { toDate: () => new Date(Date.now() + 86400000) } }),
    })
    const { container } = render(<TeacherTrialOfferCard hideActive />)
    expect(container).toBeEmptyDOMElement()
  })
})
