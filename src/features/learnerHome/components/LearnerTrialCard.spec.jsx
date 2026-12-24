/**
 * LearnerTrialCard — where the trial offer may show, and when it goes quiet.
 *
 * The offer used to sit at the top of every learner page and pushed the page
 * itself off a small phone. Home draws it, under Continue (its place on the page
 * is LearnerHomePage.spec's); a running or just-ended trial is one line on every
 * page, drawn by the shell.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
let mockAuth
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

import LearnerTrialCard, { LearnerTrialOffer, OFFER_HIDDEN_KEY } from './LearnerTrialCard'
import { WELCOME_STORAGE_KEYS } from '../../../shared/utils/welcomeFirstWinCore'

const DAY = 24 * 3600 * 1000
const NOW = new Date(2026, 11, 23, 9, 0, 0)
const OLD = new Date(NOW.getTime() - 90 * DAY)
const learner = (extra = {}) => ({ role: 'learner', grade: '7', createdAt: OLD, ...extra })

function renderAt(path, profile = learner()) {
  mockAuth = { currentUser: { uid: 'u1' }, userProfile: profile }
  return render(<MemoryRouter initialEntries={[path]}><LearnerTrialCard /></MemoryRouter>)
}
function renderHome(profile = learner()) {
  mockAuth = { currentUser: { uid: 'u1' }, userProfile: profile }
  return render(<MemoryRouter initialEntries={['/dashboard']}><LearnerTrialOffer /></MemoryRouter>)
}
const offer = () => screen.queryByText(/Try everything free/)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('the offer', () => {
  it('shows on Home', () => {
    renderHome()
    expect(offer()).toBeInTheDocument()
  })

  it.each(['/dashboard', '/notes', '/progress', '/games', '/papers', '/take-quiz', '/settings', '/focus', '/my-subscription'])('never at the top of the page, on %s', (path) => {
    renderAt(path)
    expect(offer()).toBeNull()
  })

  it('not to a learner whose grade has not opened: the one trial would be wasted', () => {
    renderHome(learner({ grade: '5' }))
    expect(offer()).toBeNull()
  })

  it('waits until a new learner has answered the welcome pop-up', () => {
    const fresh = learner({ createdAt: new Date(NOW.getTime() - 3600 * 1000) })
    const { unmount } = renderHome(fresh)
    expect(offer()).toBeNull()
    unmount()
    localStorage.setItem(WELCOME_STORAGE_KEYS.learner, 'dismissed')
    renderHome(fresh)
    expect(offer()).toBeInTheDocument()
  })

  it('"Not now" hides it for the day, and a second one for a week', () => {
    const at = (days) => vi.setSystemTime(new Date(NOW.getTime() + days * DAY))
    const sees = (days) => { at(days); const v = renderHome(); const on = !!offer(); v.unmount(); return on }
    let view = renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(offer()).toBeNull()
    view.unmount()
    expect(sees(0.5)).toBe(false)
    expect(sees(1)).toBe(true)
    at(1)
    view = renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    view.unmount()
    expect(sees(2)).toBe(false)
    expect(sees(7)).toBe(false)
    expect(sees(8.1)).toBe(true)
  })

  it('a damaged saved value never hides it for good', () => {
    localStorage.setItem(OFFER_HIDDEN_KEY, '2026-12-23')
    renderHome()
    expect(offer()).toBeInTheDocument()
  })
})

describe('a running or just-ended trial is one line on every page', () => {
  it('Home does not say it a second time', () => {
    renderHome(learner({ learnerTrialStartedAt: NOW, learnerTrialEndsAt: new Date(NOW.getTime() + 5 * 3600 * 1000) }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(offer()).toBeNull()
  })

  it('says the time left', () => {
    renderAt('/notes', learner({ learnerTrialStartedAt: NOW, learnerTrialEndsAt: new Date(NOW.getTime() + 5 * 3600 * 1000) }))
    expect(screen.getByRole('status')).toHaveTextContent('Free trial: 5 hours left')
    expect(screen.getByRole('button', { name: 'See plans' })).toBeInTheDocument()
  })

  it('says it ended and that nothing was charged, until it is closed', () => {
    const ended = learner({ learnerTrialStartedAt: OLD, learnerTrialEndsAt: new Date(NOW.getTime() - 3600 * 1000) })
    const { unmount } = renderAt('/progress', ended)
    expect(screen.getByRole('status')).toHaveTextContent(/Your free trial has ended.*Nothing was charged/)
    fireEvent.click(screen.getByRole('button', { name: 'Keep using free' }))
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    renderAt('/dashboard', ended)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
