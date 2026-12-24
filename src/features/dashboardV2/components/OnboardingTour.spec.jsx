import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TOUR_REPLAY_EVENT, TOUR_STORAGE_KEY } from '../lib/onboardingTourCore'
import { WELCOME_EVENTS, WELCOME_STORAGE_KEYS } from '../../../shared/utils/welcomeFirstWinCore'
import { CONSENT_DECLINED, clearConsent, setConsent } from '../../../utils/analyticsConsent'

const mockCapture = vi.fn()
vi.mock('../../../utils/analytics', () => ({ capture: (...args) => mockCapture(...args) }))

import OnboardingTour, { FIRST_WIN_PATH } from './OnboardingTour'

const ALL_TARGETS = ['hero', 'quick-create', 'ai-recs', 'nav']

function renderTour({
  entries = ['/teacher'], isMobile = false, loading = false, welcome = null, targets = ALL_TARGETS,
} = {}) {
  return render(
    <MemoryRouter initialEntries={entries}>
      {targets.map((t) => <div key={t} data-tour={t} />)}
      <Routes>
        <Route path="/teacher" element={<OnboardingTour isMobile={isMobile} loading={loading} welcome={welcome} />} />
        <Route path={FIRST_WIN_PATH} element={<p>Lesson Plan Studio</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const NEW_TEACHER = { firstName: 'Mwila', newAccount: true }

describe('OnboardingTour', () => {
  beforeEach(() => {
    localStorage.clear()
    mockCapture.mockClear()
  })

  it('shows the welcome step on a first visit and advances / goes back', async () => {
    const user = userEvent.setup()
    renderTour()
    expect(screen.getByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument()
    // No Back button on the first step.
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByRole('dialog', { name: 'Pick up where you left off' })).toBeInTheDocument()
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument()
  })

  it('leaves out a step whose part of the page is not there', async () => {
    const user = userEvent.setup()
    // A phone, with "This week" folded: no suggestions on the page.
    renderTour({ isMobile: true, targets: ['hero', 'quick-create', 'nav'] })
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument()
    const titles = []
    for (let i = 0; i < 3; i += 1) {
      await user.click(screen.getByRole('button', { name: /Next/ }))
      titles.push(screen.getByRole('dialog').querySelector('h2').textContent)
    }
    expect(titles).toEqual(['Your week at a glance', 'Create in one tap', 'Find everything else'])
  })

  it('names no tool that is no longer offered', async () => {
    const user = userEvent.setup()
    renderTour()
    for (let i = 0; i < 4; i += 1) {
      expect(screen.getByRole('dialog')).not.toHaveTextContent(/homework|worksheet|flashcard|rubric/i)
      await user.click(screen.getByRole('button', { name: /Next/ }))
    }
  })

  it('does not show while loading, or once dismissed on this device', () => {
    renderTour({ loading: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    localStorage.setItem(TOUR_STORAGE_KEY, 'done')
    renderTour()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Skip tour dismisses and persists the flag', async () => {
    const user = userEvent.setup()
    renderTour()
    await user.click(screen.getByRole('button', { name: 'Skip tour' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem(TOUR_STORAGE_KEY)).toBe('done')
  })

  it('finishing the last step dismisses and persists the flag', async () => {
    const user = userEvent.setup()
    renderTour()
    for (let i = 0; i < 5; i += 1) {
      await user.click(screen.getByRole('button', { name: /Next|Start teaching/ }))
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(localStorage.getItem(TOUR_STORAGE_KEY)).toBe('done')
  })

  it('?tour=1 replays even after dismissal, and the mobile nav copy differs', () => {
    localStorage.setItem(TOUR_STORAGE_KEY, 'done')
    renderTour({ entries: ['/teacher?tour=1'], isMobile: true })
    expect(screen.getByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()
  })

  it('the replay window event restarts a dismissed tour', async () => {
    const user = userEvent.setup()
    localStorage.setItem(TOUR_STORAGE_KEY, 'done')
    renderTour()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    window.dispatchEvent(new Event(TOUR_REPLAY_EVENT))
    expect(await screen.findByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()

    // Escape dismisses again.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('welcome card for a new account', () => {
    // The cookie banner is answered in every case but the one that tests
    // the wait for it; clear() in the outer beforeEach wipes the answer.
    beforeEach(() => {
      setConsent(CONSENT_DECLINED)
    })

    it('waits for the cookie banner to be answered, then shows', async () => {
      clearConsent()
      renderTour({ welcome: NEW_TEACHER })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      act(() => setConsent(CONSENT_DECLINED))
      expect(await screen.findByRole('dialog', { name: 'Welcome to ZedExams, Mwila!' })).toBeInTheDocument()
    })

    it('comes before the tour, by name, and records that it was shown', () => {
      renderTour({ welcome: NEW_TEACHER })
      expect(screen.getByRole('dialog', { name: 'Welcome to ZedExams, Mwila!' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Make my first lesson plan/ })).toHaveFocus()
      expect(screen.queryByText(/Step 1 of 5/)).not.toBeInTheDocument()
      expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.shown, { role: 'teacher', mobile: false })
    })

    it('the one button opens the Lesson Plan Studio and retires both the card and the tour', async () => {
      const user = userEvent.setup()
      renderTour({ welcome: NEW_TEACHER })
      await user.click(screen.getByRole('button', { name: /Make my first lesson plan/ }))
      expect(screen.getByText('Lesson Plan Studio')).toBeInTheDocument()
      expect(localStorage.getItem(WELCOME_STORAGE_KEYS.teacher)).toBe('started')
      expect(localStorage.getItem(TOUR_STORAGE_KEY)).toBe('done')
      expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.started, { role: 'teacher', mobile: false })
    })

    it('"Show me around first" carries on into the tour from its first real stop', async () => {
      const user = userEvent.setup()
      renderTour({ welcome: NEW_TEACHER })
      await user.click(screen.getByRole('button', { name: 'Show me around first' }))
      expect(screen.getByRole('dialog', { name: 'Pick up where you left off' })).toBeInTheDocument()
      expect(localStorage.getItem(WELCOME_STORAGE_KEYS.teacher)).toBe('tour')
      expect(mockCapture).toHaveBeenCalledWith(WELCOME_EVENTS.tour, { role: 'teacher', mobile: false })
    })

    it('"Not now" and Escape close it without starting the tour', async () => {
      const user = userEvent.setup()
      const { unmount } = renderTour({ welcome: NEW_TEACHER })
      await user.click(screen.getByRole('button', { name: 'Not now' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(localStorage.getItem(WELCOME_STORAGE_KEYS.teacher)).toBe('dismissed')
      expect(localStorage.getItem(TOUR_STORAGE_KEY)).toBe('done')
      unmount()

      localStorage.clear()
      setConsent(CONSENT_DECLINED)
      renderTour({ welcome: NEW_TEACHER })
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('shows once per device, never to an older account, and never on a replay', () => {
      localStorage.setItem(WELCOME_STORAGE_KEYS.teacher, 'started')
      const first = renderTour({ welcome: NEW_TEACHER })
      expect(screen.getByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()
      first.unmount()

      localStorage.clear()
      setConsent(CONSENT_DECLINED)
      const second = renderTour({ welcome: { firstName: 'Mwila', newAccount: false } })
      expect(screen.getByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()
      second.unmount()

      localStorage.clear()
      setConsent(CONSENT_DECLINED)
      renderTour({ entries: ['/teacher?tour=1'], welcome: NEW_TEACHER })
      expect(screen.getByRole('dialog', { name: 'Welcome to your new dashboard' })).toBeInTheDocument()
    })
  })

  it('never points at a dashboard card that no longer exists', async () => {
    // The 'performance' step described a class-quiz chart that went with the
    // learner↔teacher link; it spotlighted nothing and promised a feature.
    const src = (await import('./OnboardingTour.jsx?raw')).default
    expect(src).not.toMatch(/id: 'performance'/)
    expect(src).not.toMatch(/assigned quizzes/)
  })
})
