/**
 * Behaviour tests for StudioFeedbackPrompt — the small card that asks a
 * teacher how a studio item turned out. It must wait about a minute after the
 * item is made, show once per tool, stay away from learners and admins, and
 * send the rating once.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CONSENT_ACCEPTED, setConsent } from '../../../utils/analyticsConsent'
import { askedStorageKey, pendingStorageKey, STUDIO_FEEDBACK_EVENTS } from '../lib/studioFeedbackCore'

const mockAuth = { currentUser: { uid: 't1' }, isTeacher: true, isAdmin: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
vi.mock('firebase/app', () => ({ getApps: () => [{}], getApp: () => ({}) }))
vi.mock('firebase/auth', () => ({ getAuth: () => ({ get currentUser() { return mockAuth.currentUser } }) }))

const mockCapture = vi.fn()
vi.mock('../../../utils/analytics', () => ({ capture: (...a) => mockCapture(...a) }))

const mockHasSent = vi.fn()
const mockSend = vi.fn()
vi.mock('../services/studioFeedbackService', () => ({
  hasSentStudioFeedback: (...a) => mockHasSent(...a),
  sendStudioFeedback: (...a) => mockSend(...a),
}))

import StudioFeedbackPrompt from './StudioFeedbackPrompt'
import { noteStudioItemMade } from '../lib/studioFeedbackStore'

function renderAt(path = '/teacher/lesson-plans/new') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StudioFeedbackPrompt />
    </MemoryRouter>,
  )
}

async function wait(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('StudioFeedbackPrompt', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    localStorage.clear()
    setConsent(CONSENT_ACCEPTED)
    mockCapture.mockClear()
    mockHasSent.mockReset().mockResolvedValue(false)
    mockSend.mockReset().mockResolvedValue({})
    mockAuth.currentUser = { uid: 't1' }
    mockAuth.isTeacher = true
    mockAuth.isAdmin = false
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits about a minute after the lesson plan is made, then shows a small card', async () => {
    renderAt()
    noteStudioItemMade('lesson_plan')
    await wait(50_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
    await wait(12_000)
    expect(screen.getByTestId('studio-feedback-prompt')).toBeInTheDocument()
    expect(screen.getByText('How was this lesson plan?')).toBeInTheDocument()
    // A corner card: not a modal over the plan.
    expect(screen.getByTestId('studio-feedback-prompt').getAttribute('aria-modal')).toBeNull()
    expect(mockCapture).toHaveBeenCalledWith(STUDIO_FEEDBACK_EVENTS.shown, { tool: 'lesson_plan' })
  })

  it('sends the rating and comment once, then thanks the teacher', async () => {
    renderAt()
    noteStudioItemMade('scheme_of_work')
    await wait(62_000)
    fireEvent.click(screen.getByRole('radio', { name: 'Good' }))
    fireEvent.change(screen.getByLabelText('Anything we should improve? (optional)'), { target: { value: 'More weeks' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })) })
    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(mockSend.mock.calls[0][0]).toMatchObject({
      uid: 't1', tool: 'scheme_of_work', rating: 4, comment: 'More weeks',
    })
    expect(screen.getByText('Thank you! This helps us improve the studio.')).toBeInTheDocument()
  })

  it('closing it counts as asked: the same tool never asks again', async () => {
    const { unmount } = renderAt()
    noteStudioItemMade('lesson_plan')
    await wait(62_000)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
    expect(localStorage.getItem(askedStorageKey('t1', 'lesson_plan'))).toBe('1')
    unmount()

    renderAt()
    noteStudioItemMade('lesson_plan')
    await wait(120_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
  })

  it('a teacher who left before the minute sees it a few seconds into the next visit', async () => {
    localStorage.setItem(pendingStorageKey('t1'), JSON.stringify({ notes: Date.now() - 10 * 60_000 }))
    renderAt('/teacher/library')
    await wait(2_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
    await wait(6_000)
    expect(screen.getByText('How were these notes?')).toBeInTheDocument()
  })

  it('stays off pages outside the teacher area', async () => {
    renderAt('/pricing')
    noteStudioItemMade('lesson_plan')
    await wait(120_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
  })

  it('never shows to learners or admins', async () => {
    mockAuth.isTeacher = false
    renderAt()
    noteStudioItemMade('lesson_plan')
    await wait(120_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()

    mockAuth.isTeacher = true
    mockAuth.isAdmin = true
    renderAt()
    await wait(120_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
  })

  it('does not ask when this teacher already rated the tool on another device', async () => {
    mockHasSent.mockResolvedValue(true)
    renderAt()
    noteStudioItemMade('worksheet')
    await wait(62_000)
    expect(screen.queryByTestId('studio-feedback-prompt')).toBeNull()
    expect(localStorage.getItem(askedStorageKey('t1', 'worksheet'))).toBe('1')
  })

  it('says so when the rating could not be sent', async () => {
    mockSend.mockRejectedValue(new Error('offline'))
    renderAt()
    noteStudioItemMade('homework')
    await wait(62_000)
    fireEvent.click(screen.getByRole('radio', { name: 'Okay' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('We could not send that.')
  })
})
