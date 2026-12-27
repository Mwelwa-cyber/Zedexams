import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import StudioGate from './StudioGate'
import { useAuth } from '../../contexts/AuthContext'

// StudioGate is the route-level gate for the teacher generator studios.
// The rule is opensStudio in the real plan catalogue: teachers on Free or on the
// Free starter open the studios that hold their own work; the rest render
// <LockedStudio> (sample + paywall) so the real studio and its paid generation
// calls never mount. Pro/Max/admin get every studio unchanged. A regression
// either exposes a locked studio to a free teacher or blocks a paying one.

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('./LockedStudio', () => ({
  default: (props) => <div data-testid="locked-studio" data-tool={props.tool} />,
}))
// The soft usage reminder needs router + usage-meter context — its own spec
// covers it; here it's a marker so the gate's contract stays the focus.
vi.mock('../../features/subscription', () => ({
  UsageReminderBanner: (props) => <div data-testid="usage-reminder" data-tool={props.tool} />,
  StudioAllowanceLine: (props) => <div data-testid="studio-allowance" data-tool={props.tool} />,
}))

const later = new Date(Date.now() + 86400000)
const PLANS = {
  free: {},
  starter: { teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null },
  oldTrial: { teacherPlan: 'trial', teacherTrialEndsAt: later },
  pro: { teacherPlan: 'pro', teacherPlanExpiresAt: later },
  max: { teacherPlan: 'max', teacherPlanExpiresAt: later },
}
const on = (plan) => useAuth.mockReturnValue({ userProfile: { role: 'teacher', ...PLANS[plan] } })

beforeEach(() => {
  vi.clearAllMocks()
  on('free')
})

describe('StudioGate', () => {
  it('renders the real studio for a Pro teacher', () => {
    on('pro')
    render(<StudioGate tool="rubric"><div data-testid="studio" /></StudioGate>)
    expect(screen.getByTestId('studio')).toBeInTheDocument()
    expect(screen.queryByTestId('locked-studio')).not.toBeInTheDocument()
  })

  it('renders the real studio for a Max teacher', () => {
    on('max')
    render(<StudioGate tool="exam-paper"><div data-testid="studio" /></StudioGate>)
    expect(screen.getByTestId('studio')).toBeInTheDocument()
  })

  it.each(['free', 'starter'])('opens the studios that hold a teacher\'s own work (%s)', (plan) => {
    on(plan)
    for (const tool of ['lesson_plan', 'assessment', 'scheme_of_work', 'worksheet', 'homework']) {
      const { unmount } = render(
        <StudioGate tool={tool}><div data-testid={`studio-${tool}`} /></StudioGate>,
      )
      expect(screen.getByTestId(`studio-${tool}`)).toBeInTheDocument()
      expect(screen.queryByTestId('locked-studio')).not.toBeInTheDocument()
      unmount()
    }
  })

  it.each(['free', 'starter'])('locks the other studios and passes the tool through (%s)', async (plan) => {
    on(plan)
    render(<StudioGate tool="exam-paper"><div data-testid="studio" /></StudioGate>)

    const locked = await screen.findByTestId('locked-studio')
    expect(locked).toHaveAttribute('data-tool', 'exam-paper')
    // The real studio must NOT mount (no paid generation calls fire).
    expect(screen.queryByTestId('studio')).not.toBeInTheDocument()
  })

  it('locks tools absent from the catalogue (client-side Pro utilities)', async () => {
    on('free')
    render(<StudioGate tool="weekly_forecast"><div data-testid="studio" /></StudioGate>)
    expect(await screen.findByTestId('locked-studio')).toBeInTheDocument()
  })

  it('an old 3-day trial still running keeps every studio', () => {
    on('oldTrial')
    render(<StudioGate tool="weekly_forecast"><div data-testid="studio" /></StudioGate>)
    expect(screen.getByTestId('studio')).toBeInTheDocument()
  })

  it('mounts the always-on allowance line for an open studio', () => {
    on('pro')
    render(<StudioGate tool="scheme_of_work"><div data-testid="studio" /></StudioGate>)
    expect(screen.getByTestId('studio-allowance')).toHaveAttribute('data-tool', 'scheme_of_work')
  })
})
