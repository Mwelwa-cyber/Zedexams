/**
 * UsageLimitPopup — a teacher's own AI allowance is nearly used (owner request,
 * 2026-12-31): the right words, once for each limit, and never over work.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The entitlements service brings both of these, and with them Firebase.
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' } }) }))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => ({ data: null, loading: false, error: null }),
  TOOL_TO_FEATURE: { lesson_plan: 'plans' },
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => navigate }))

import { interruptionBudget } from '../../../services/entitlements'
import { holdPopupTurn } from '../../../shared/utils/popupsWaiting'
import { limitKey } from '../lib/usageLimitPopup'
import UsageLimitPopup from './UsageLimitPopup'

const reminder = {
  scope: 'monthly:plans', kind: 'monthly', used: 32, cap: 40, remaining: 8, upgrade: true,
  title: 'Lesson plans: 8 left this month', body: 'You have used 32 of 40. The count starts again on 1 January.',
}
const daily = { ...reminder, scope: 'daily', kind: 'daily', used: 8, cap: 10, remaining: 2, title: 'You can make 2 more with AI today' }

const show = (props = {}) => {
  const r = props.reminder || reminder
  return render(
    <MemoryRouter>
      <input aria-label="topic" />
      <UsageLimitPopup reminder={r} limitKey={limitKey('u1', r)} paying {...props} />
    </MemoryRouter>,
  )
}
const later = (ms) => act(() => { vi.advanceTimersByTime(ms) })
const popup = () => screen.queryByRole('dialog')

beforeEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  localStorage.clear()
  interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
})

describe('UsageLimitPopup', () => {
  it('says what is left and when it starts again, and closes with one press', async () => {
    show()
    expect(popup()).toHaveAccessibleName('Lesson plans: 8 left this month')
    expect(screen.getByText(/starts again on 1 January/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(popup()).toBeNull()
  })

  it('shows once for each limit: not again this month, but for the day, and next month', () => {
    show().unmount()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    const again = show()
    expect(popup()).toBeNull()
    again.unmount()
    show({ reminder: daily }).unmount()
    expect(limitKey('u1', daily, { now: new Date('2026-12-31T10:00:00Z') })).not.toBe(limitKey('u1', daily, { now: new Date('2027-01-01T10:00:00Z') }))
    expect(limitKey('u1', reminder, { now: new Date('2026-12-02T10:00:00Z') })).toBe(limitKey('u1', reminder, { now: new Date('2026-12-31T10:00:00Z') }))
    expect(limitKey('u1', reminder)).not.toBe(limitKey('u1', { ...reminder, cap: 200 }))
  })

  it('offers plans only where a higher one raises this limit', async () => {
    const first = show({ reminder: { ...reminder, upgrade: false } })
    expect(popup()).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'View plans' })).toBeNull()
    first.unmount()
    localStorage.clear()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    show()
    await userEvent.click(screen.getByRole('button', { name: 'View plans' }))
    expect(navigate).toHaveBeenCalledWith('/pricing')
    expect(popup()).toBeNull()
  })

  it('waits until the AI has finished writing', () => {
    vi.useFakeTimers()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    const done = interruptionBudget.pushContext('ai_generating')
    show()
    later(20_000)
    expect(popup()).toBeNull()
    act(() => done())
    later(5_000)
    expect(popup()).not.toBeNull()
  })

  it('never opens over something typed, until the AI has made something of it', () => {
    vi.useFakeTimers()
    const start = Date.now()
    interruptionBudget.__reset({ appOpenAt: start }) // the first ten seconds
    show()
    act(() => { screen.getByLabelText('topic').dispatchEvent(new Event('input', { bubbles: true })) })
    later(60_000)
    expect(popup()).toBeNull()
    const done = interruptionBudget.pushContext('ai_generating')
    act(() => done())
    later(5_000)
    expect(popup()).not.toBeNull()
  })

  it('lets another pop-up go first, and stays off an open dialog', () => {
    vi.useFakeTimers()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    const release = holdPopupTurn('plan-ending')
    const other = document.body.appendChild(document.createElement('div'))
    other.setAttribute('aria-modal', 'true')
    show()
    expect(popup()).toBeNull()
    release()
    later(5_000)
    expect(popup()).toBeNull()
    other.remove()
    later(5_000)
    expect(popup()).not.toBeNull()
  })

  it('leaves a brand new free teacher alone', () => {
    show({ paying: false })
    expect(popup()).toBeNull()
  })
})
