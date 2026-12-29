/**
 * WinUpgradeHost — the upgrade pop-up after a win: only for a learner on the
 * free plan, only after a win, only once they have left the page they won on,
 * and never on top of something else.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'

let mockProfile = null
let mockPaid = false
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1' },
    userProfile: mockProfile,
    isLearner: mockProfile?.role === 'learner',
    canAccessFullContent: mockPaid,
  }),
}))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => ({ data: null, loading: false, error: null }),
  TOOL_TO_FEATURE: { lesson_plan: 'plans' },
}))
let mockConsent = true
vi.mock('../../../shared/hooks/useConsentAnswered', () => ({ default: () => mockConsent }))
const capture = vi.fn()
vi.mock('../../../utils/analytics', () => ({ capture: (...a) => capture(...a) }))
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => false }))

import { TIER, interruptionBudget, unlockSheet } from '../../../services/entitlements'
import { WIN, publishLearnerWin, resetLearnerWins } from '../../../shared/utils/learnerWins'
import { popupIsWaiting } from '../../../shared/utils/popupsWaiting'
import { SHOWN_KEY, markShown, resolvePlanEnding } from '../lib/planEndingReminder'
import WinUpgradeHost from './WinUpgradeHost'

const DAY = 864e5
let go = null
function Nav() {
  go = useNavigate()
  return null
}
const mount = (path = '/results/r1') => render(
  <MemoryRouter initialEntries={[path]}>
    <Nav />
    <WinUpgradeHost />
  </MemoryRouter>,
)
const win = (event = WIN.QUIZ, streak = 1) => act(() => { publishLearnerWin({ event, streak }) })
const visit = (path) => act(() => { go(path) })
const wait = (ms) => act(() => { vi.advanceTimersByTime(ms) })
const popup = () => screen.queryByRole('dialog')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  resetLearnerWins()
  unlockSheet.close()
  localStorage.removeItem(SHOWN_KEY)
  interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
  interruptionBudget.hydrate({ sessions: 20, firstSeenAt: new Date(Date.now() - 30 * DAY).toISOString() })
  mockProfile = { role: 'learner' }
  mockPaid = false
  mockConsent = true
  capture.mockClear()
})
afterEach(() => { vi.useRealTimers() })

describe('after a win', () => {
  it('opens once the learner has left their results for Home', () => {
    mount()
    win()
    wait(30_000)
    expect(popup()).toBeNull()
    visit('/dashboard')
    wait(5000)
    expect(popup()).toBeInTheDocument()
    expect(screen.getByRole('heading')).toHaveTextContent('You finished a quiz!')
    expect(capture).toHaveBeenCalledWith('paywall_shown', expect.objectContaining({ trigger: 'quiz_completed', gate: 'AFTER_WIN' }))
  })

  it('says it is next while it waits, so Home asks nothing first', () => {
    mount()
    expect(popupIsWaiting()).toBe(false)
    win()
    visit('/dashboard')
    expect(popup()).toBeNull()
    expect(popupIsWaiting()).toBe(true)
    wait(12_000)
    expect(popup()).toBeInTheDocument()
    expect(popupIsWaiting()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }))
    expect(popupIsWaiting()).toBe(false)
  })

  it('names the streak', () => {
    mount('/games/play/g1')
    win(WIN.STREAK, 5)
    visit('/games')
    wait(12_000)
    expect(screen.getByRole('heading')).toHaveTextContent('5 days in a row!')
  })

  it('See plans opens the plan sheet and closes the pop-up', () => {
    mount()
    win()
    visit('/dashboard')
    wait(12_000)
    let request = null
    const stop = unlockSheet.subscribe((r) => { request = r })
    fireEvent.click(screen.getByRole('button', { name: 'See plans' }))
    stop()
    expect(request).toMatchObject({ gate: 'AFTER_WIN' })
    expect(popup()).toBeNull()
  })

  it('closing it keeps the next win quiet, for a day', () => {
    mount()
    win()
    visit('/dashboard')
    wait(12_000)
    fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }))
    expect(popup()).toBeNull()
    visit('/results/r2')
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })
})

describe('stays away', () => {
  it('with no win, whatever page is opened', () => {
    mount('/dashboard')
    visit('/notes')
    wait(60_000)
    expect(popup()).toBeNull()
  })

  it('on the page the win was earned on', () => {
    mount('/dashboard')
    win()
    wait(60_000)
    expect(popup()).toBeNull()
  })

  it('when the next page is another quiz', () => {
    mount()
    win()
    visit('/quiz/b')
    wait(60_000)
    expect(popup()).toBeNull()
  })

  it('when the win is long past', () => {
    mount()
    win()
    wait(11 * 60_000)
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })

  it.each([
    ['a paying learner', { role: 'learner', premium: true, subscriptionExpiry: new Date(Date.now() + 90 * DAY) }, true],
    ['a paid flag with no end date', { role: 'learner', premium: true }, false],
    ['a teacher', { role: 'teacher' }, false],
  ])('for %s', (_who, profile, paid) => {
    mockProfile = profile
    mockPaid = paid
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })

  it('until the cookie banner is answered', () => {
    mockConsent = false
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })

  it('while another pop-up is open, then takes its turn', () => {
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.appendChild(other)
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(screen.queryByText('You finished a quiz!')).toBeNull()
    other.remove()
    wait(5000)
    expect(screen.getByText('You finished a quiz!')).toBeInTheDocument()
  })

  it('once a full-screen pop-up has been shown in this session', () => {
    interruptionBudget.recordShown({ tier: TIER.FULL_SCREEN })
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })
})

describe('a new account', () => {
  const madeAgo = (ms) => { mockProfile = { role: 'learner', createdAt: new Date(Date.now() - ms) } }

  it('is asked nothing on its first day', () => {
    madeAgo(DAY / 24)
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
    expect(capture).not.toHaveBeenCalledWith('paywall_shown', expect.anything())
  })

  it('is asked after a win on a later day', () => {
    madeAgo(2 * DAY)
    mount()
    win()
    visit('/dashboard')
    wait(12_000)
    expect(popup()).toBeInTheDocument()
  })
})

describe('a learner whose plan has ended', () => {
  const ended = () => ({
    role: 'learner', premium: true, subscriptionPlan: 'monthly', subscriptionExpiry: new Date(Date.now() - 5 * DAY),
  })

  it('gives way to "Your subscription has expired" while that is still to show', () => {
    mockProfile = ended()
    mount()
    win()
    visit('/dashboard')
    wait(30_000)
    expect(popup()).toBeNull()
  })

  it('is asked once that one has had its turn today', () => {
    mockProfile = ended()
    markShown(resolvePlanEnding(mockProfile).key)
    mount()
    win()
    visit('/dashboard')
    wait(12_000)
    expect(popup()).toBeInTheDocument()
  })
})
