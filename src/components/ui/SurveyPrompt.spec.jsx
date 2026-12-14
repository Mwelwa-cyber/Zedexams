/**
 * Behaviour tests for SurveyPrompt — the in-app survey pop-up. It must wait
 * for three minutes of use, stay off quiz screens, send answers once, and
 * show a survey at most twice.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CONSENT_ACCEPTED, setConsent } from '../../utils/analyticsConsent'
import { SURVEY_EVENTS, SURVEY_REPEAT_GAP_MS, seenStorageKey } from '../../shared/utils/surveyCore'

const mockAuth = { currentUser: null, isLearner: false, isTeacher: false, isAdmin: false }
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

const mockCapture = vi.fn()
vi.mock('../../utils/analytics', () => ({ capture: (...args) => mockCapture(...args) }))

const mockList = vi.fn()
const mockAnswered = vi.fn()
const mockSubmit = vi.fn()
vi.mock('../../services/surveys', () => ({
  listActiveSurveys: (...a) => mockList(...a),
  hasAnswered: (...a) => mockAnswered(...a),
  submitSurveyResponse: (...a) => mockSubmit(...a),
}))

import SurveyPrompt from './SurveyPrompt'

const SURVEY = {
  id: 'sv1',
  title: 'How are you finding ZedExams?',
  intro: 'Two quick questions.',
  audience: 'both',
  status: 'active',
  createdAt: 1,
  questions: [
    { id: 'q1', type: 'rating', text: 'How are you finding ZedExams?' },
    { id: 'q2', type: 'text', text: 'What should we improve?' },
  ],
}

function renderAt(path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SurveyPrompt />
    </MemoryRouter>,
  )
}

async function useAppFor(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('SurveyPrompt', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    localStorage.clear()
    setConsent(CONSENT_ACCEPTED)
    mockCapture.mockClear()
    mockList.mockReset().mockResolvedValue([SURVEY])
    mockAnswered.mockReset().mockResolvedValue(false)
    mockSubmit.mockReset().mockResolvedValue({})
    Object.assign(mockAuth, { currentUser: { uid: 'u1' }, isLearner: true, isTeacher: false, isAdmin: false })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not appear on opening the app, only after three minutes of use', async () => {
    renderAt()
    await useAppFor(2 * 60 * 1000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockList).not.toHaveBeenCalled()
    await useAppFor(70 * 1000)
    expect(screen.getByRole('dialog', { name: SURVEY.title })).toBeInTheDocument()
    expect(mockCapture).toHaveBeenCalledWith(SURVEY_EVENTS.shown, { role: 'learner' })
  })

  it('never opens over a quiz', async () => {
    renderAt('/quiz/abc')
    await useAppFor(10 * 60 * 1000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('is never shown to admins', async () => {
    Object.assign(mockAuth, { isAdmin: true, isTeacher: true })
    renderAt()
    await useAppFor(10 * 60 * 1000)
    expect(mockList).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('skips a survey this account already answered on another device', async () => {
    mockAnswered.mockResolvedValue(true)
    renderAt()
    await useAppFor(4 * 60 * 1000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(seenStorageKey('u1', 'sv1'))).done).toBe(true)
  })

  it('sends the answers, thanks them, and is never shown again', async () => {
    renderAt()
    await useAppFor(4 * 60 * 1000)
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Good' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'What should we improve?' }), { target: { value: 'More videos' } })
    await act(async () => { fireEvent.click(send) })
    expect(mockSubmit).toHaveBeenCalledWith({
      survey: SURVEY, uid: 'u1', role: 'learner', answers: { q1: 4, q2: 'More videos' },
    })
    expect(screen.getByRole('dialog', { name: 'Thank you!' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(seenStorageKey('u1', 'sv1'))).done).toBe(true)
  })

  it('says so when the answers could not be sent', async () => {
    mockSubmit.mockRejectedValue(new Error('offline'))
    renderAt()
    await useAppFor(4 * 60 * 1000)
    fireEvent.click(screen.getByRole('radio', { name: 'Okay' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('could not send')
  })

  it('"Not now" closes it; it comes back at most once, on a later visit', async () => {
    const first = renderAt()
    await useAppFor(4 * 60 * 1000)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockCapture).toHaveBeenCalledWith(SURVEY_EVENTS.dismissed, { role: 'learner' })
    first.unmount()

    // Same day, a new visit: not yet.
    const sameDay = renderAt()
    await useAppFor(4 * 60 * 1000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    sameDay.unmount()

    // A later visit: the second and last showing.
    vi.setSystemTime(Date.now() + SURVEY_REPEAT_GAP_MS)
    const later = renderAt()
    await useAppFor(4 * 60 * 1000)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    later.unmount()

    vi.setSystemTime(Date.now() + 5 * SURVEY_REPEAT_GAP_MS)
    renderAt()
    await useAppFor(4 * 60 * 1000)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(seenStorageKey('u1', 'sv1'))).shows).toBe(2)
  })
})
