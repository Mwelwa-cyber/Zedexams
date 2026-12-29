/**
 * Behaviour tests for WelcomeFirstWin — the one-time welcome sheet a NEW
 * learner sees on Home, with one button to Today's Quiz.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { WELCOME_EVENTS, WELCOME_STORAGE_KEYS } from '../../../shared/utils/welcomeFirstWinCore'
import { markFirstQuizWaiting } from '../../../shared/utils/firstQuiz'
import { CONSENT_ACCEPTED, clearConsent, setConsent } from '../../../utils/analyticsConsent'

const DAY = 24 * 60 * 60 * 1000
const mockAuth = { userProfile: null, currentUser: null }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

const mockCapture = vi.fn()
vi.mock('../../../utils/analytics', () => ({ capture: (...args) => mockCapture(...args) }))

import WelcomeFirstWin from './WelcomeFirstWin'

function renderSheet() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<WelcomeFirstWin />} />
        <Route path="/daily" element={<p>Daily quiz page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

function asLearner({ createdAt }) {
  mockAuth.userProfile = { id: 'l1', role: 'learner', displayName: 'Lydia Mwansa', createdAt }
  mockAuth.currentUser = { uid: 'l1', metadata: {} }
}

describe('WelcomeFirstWin', () => {
  beforeEach(() => {
    localStorage.clear()
    // The cookie banner is answered in every case but the one that tests the wait.
    setConsent(CONSENT_ACCEPTED)
    mockCapture.mockClear()
  })

  it('waits for the cookie banner to be answered, then shows', async () => {
    clearConsent()
    asLearner({ createdAt: { toMillis: () => Date.now() - DAY } })
    renderSheet()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() => setConsent(CONSENT_ACCEPTED))
    expect(await screen.findByRole('dialog', { name: 'Welcome to ZedExams, Lydia!' })).toBeInTheDocument()
  })

  it('stays away from a learner whose set-up already led into the first quiz', () => {
    markFirstQuizWaiting('l1')
    asLearner({ createdAt: { toMillis: () => Date.now() - DAY } })
    renderSheet()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('greets a new learner by name and records that it was shown', () => {
    asLearner({ createdAt: { toMillis: () => Date.now() - DAY } })
    renderSheet()
    expect(screen.getByRole('dialog', { name: 'Welcome to ZedExams, Lydia!' })).toBeInTheDocument()
    expect(screen.getByRole('dialog').querySelector('.blop-friend')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play today’s quiz' })).toHaveFocus()
    expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.shown, { role: 'learner' })
  })

  it('the one button opens Today’s Quiz and never shows the sheet again', async () => {
    const user = userEvent.setup()
    asLearner({ createdAt: { toMillis: () => Date.now() - DAY } })
    renderSheet()
    await user.click(screen.getByRole('button', { name: 'Play today’s quiz' }))
    expect(screen.getByText('Daily quiz page')).toBeInTheDocument()
    expect(localStorage.getItem(WELCOME_STORAGE_KEYS.learner)).toBe('started')
    expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.started, { role: 'learner' })
  })

  it('"I’ll look around first" and Escape both close it for good', async () => {
    const user = userEvent.setup()
    asLearner({ createdAt: { toMillis: () => Date.now() - DAY } })
    const { unmount } = renderSheet()
    await user.click(screen.getByRole('button', { name: 'I’ll look around first' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem(WELCOME_STORAGE_KEYS.learner)).toBe('dismissed')
    expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.dismissed, { role: 'learner' })
    unmount()

    renderSheet()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    localStorage.clear()
    setConsent(CONSENT_ACCEPTED)
    const second = renderSheet()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    second.unmount()
  })

  it('stays away from an account older than two weeks, or of unknown age', () => {
    asLearner({ createdAt: { toMillis: () => Date.now() - 30 * DAY } })
    const { unmount } = renderSheet()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    asLearner({ createdAt: null })
    renderSheet()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockCapture).not.toHaveBeenCalled()
  })
})
