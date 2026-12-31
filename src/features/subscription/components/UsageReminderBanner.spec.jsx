import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import UsageReminderBanner from './UsageReminderBanner'
import { useTeacherUsage } from '../../../hooks/useTeacherUsage'
import { capture } from '../../../utils/analytics'
import { popupHadItsTurn } from '../lib/usageLimitPopup'

// The soft reminder: fires near a limit, never blocks, dismiss sticks for
// the day, and "View plans" leads to the pricing page.

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' } }),
}))
// useTeacherUsage imports firebase/config — mock the hook, keep the real
// pure maps in sync by redefining only what the banner reads.
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: vi.fn(),
  TOOL_TO_FEATURE: { lesson_plan: 'plans', scheme_of_work: 'schemes', worksheet: 'worksheets' },
  FEATURE_LABELS: { plans: 'lesson plans', schemes: 'schemes of work', worksheets: 'worksheets' },
}))

// Its own spec is UsageLimitPopup.spec.jsx; here only when it is asked for.
const popup = vi.hoisted(() => vi.fn(() => null))
vi.mock('./UsageLimitPopup', () => ({ default: popup }))

const navigateSpy = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigateSpy,
}))

function setUsage(overrides = {}) {
  useTeacherUsage.mockReturnValue({
    data: {
      plan: 'free',
      used: { plans: 0, schemes: 0, worksheets: 0 },
      caps: { plans: 2, schemes: 25, worksheets: 25 },
      daily: 2,
      today: 0,
      credits: 0,
      ...overrides,
    },
  })
}

function renderBanner(props = {}) {
  return render(
    <MemoryRouter>
      <UsageReminderBanner {...props} />
    </MemoryRouter>,
  )
}

describe('UsageReminderBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('renders nothing below the threshold', () => {
    setUsage()
    renderBanner()
    expect(screen.queryByRole('status')).toBeNull()
    expect(capture).not.toHaveBeenCalled()
  })

  it('shows the near-limit reminder with View plans and a labelled dismiss', () => {
    setUsage({ used: { plans: 1, worksheets: 0 }, daily: 10 })
    renderBanner()
    expect(screen.getByText('Lesson plans: 1 left this month')).toBeInTheDocument()
    expect(screen.getByText(/A higher plan gives you more each month/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View plans' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss reminder' })).toBeInTheDocument()
    expect(capture).toHaveBeenCalledWith('usage_reminder_shown', {
      scope: 'monthly:plans',
      tool: null,
      remaining: 1,
    })
  })

  it('View plans navigates to /pricing', () => {
    setUsage({ used: { plans: 1, worksheets: 0 }, daily: 10 })
    renderBanner()
    fireEvent.click(screen.getByRole('button', { name: 'View plans' }))
    expect(navigateSpy).toHaveBeenCalledWith('/pricing')
    expect(capture).toHaveBeenCalledWith('usage_reminder_view_plans', expect.anything())
  })

  it('a dismissal lasts the day, also in a new tab, and it may show again tomorrow', () => {
    setUsage({ used: { plans: 1, worksheets: 0 }, daily: 10 })
    const { unmount } = renderBanner()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss reminder' }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(capture).toHaveBeenCalledWith('usage_reminder_dismissed', expect.anything())
    unmount()
    sessionStorage.clear() // a new tab
    const again = renderBanner()
    expect(screen.queryByRole('status')).toBeNull()
    again.unmount()
    vi.useFakeTimers({ now: Date.now() + 24 * 60 * 60 * 1000 })
    renderBanner()
    expect(screen.getByRole('status')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('a different binding constraint may still appear after a dismissal', () => {
    setUsage({ used: { plans: 1, worksheets: 0 }, daily: 10 })
    const { unmount } = renderBanner()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss reminder' }))
    unmount()
    setUsage({ used: { plans: 1, schemes: 24 }, daily: 10 }) // schemes now at 96%
    renderBanner()
    expect(screen.getByText(/Schemes of work: 1 left/)).toBeInTheDocument()
  })

  it('studio variant watches only its own tool', () => {
    setUsage({ used: { plans: 0, schemes: 24 }, daily: 10 })
    renderBanner({ tool: 'lesson_plan' })
    expect(screen.queryByRole('status')).toBeNull()
    renderBanner({ tool: 'scheme_of_work' })
    expect(screen.getByText(/Schemes of work: 1 left/)).toBeInTheDocument()
  })

  it('never warns about a removed tool, or in a studio that makes nothing with AI', () => {
    setUsage({ used: { plans: 0, schemes: 0, worksheets: 24 }, daily: 10, today: 0 })
    const { unmount } = renderBanner()
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    setUsage({ daily: 10, today: 9 })
    renderBanner({ tool: 'mark_schedule' })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('asks for the pop-up about the same limit, and not once the strip was closed', async () => {
    setUsage({ plan: 'pro', used: { plans: 35 }, caps: { plans: 40 }, daily: 10 })
    renderBanner({ tool: 'lesson_plan' })
    await waitFor(() => expect(popup).toHaveBeenCalled())
    const props = popup.mock.calls.at(-1)[0]
    expect(props).toMatchObject({ paying: true, reminder: { scope: 'monthly:plans', remaining: 5 } })
    expect(popupHadItsTurn(props.limitKey)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss reminder' }))
    expect(popupHadItsTurn(props.limitKey)).toBe(true)
  })

  it('has no View plans for a Max teacher, who has the highest', () => {
    setUsage({ plan: 'max', used: { plans: 195 }, caps: { plans: 200 }, daily: 30 })
    renderBanner({ tool: 'lesson_plan' })
    expect(screen.getByText('Lesson plans: 5 left this month')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View plans' })).toBeNull()
  })

  it('renders nothing while usage has not loaded', () => {
    useTeacherUsage.mockReturnValue({ data: null })
    renderBanner()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
