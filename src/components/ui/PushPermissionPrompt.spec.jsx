/**
 * Tests for the push opt-in card: audience variants, the relaxed learner gate,
 * and honest accept feedback (success only when a token actually mints, mirroring
 * the settings panels / requestPushPermission's 'error' contract).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import PushPermissionPrompt from './PushPermissionPrompt'

const h = vi.hoisted(() => ({
  // Promises, as the real module answers: compared as plain values they hid the
  // card for everybody.
  isPushSupported: vi.fn(async () => true),
  pushPermission: vi.fn(async () => 'default'),
  requestPushPermission: vi.fn(async () => 'granted'),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  currentUser: { uid: 'u1' },
}))

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: h.currentUser }) }))
vi.mock('../../shared/components/Toast', () => ({ useToast: () => h.toast }))
vi.mock('../../services/notifications/fcm', () => ({
  isPushSupported: () => h.isPushSupported(),
  pushPermission: () => h.pushPermission(),
  requestPushPermission: (...args) => h.requestPushPermission(...args),
  refreshTokenIfGranted: vi.fn(),
}))

describe('PushPermissionPrompt', () => {
  beforeEach(() => {
    h.isPushSupported.mockResolvedValue(true)
    h.pushPermission.mockReset().mockResolvedValue('default')
    h.requestPushPermission.mockReset().mockResolvedValue('granted')
    h.toast.success.mockReset()
    h.toast.error.mockReset()
    h.currentUser = { uid: 'u1' }
    try { localStorage.clear() } catch { /* jsdom */ }
  })

  it('shows the teacher opt-in with teacher copy', async () => {
    render(<PushPermissionPrompt variant="teacher" />)
    expect(await screen.findByText('Get notified on this device')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enable notifications' })).toBeInTheDocument()
  })

  it('hides the learner prompt below a 1-day streak', async () => {
    const { container } = render(<PushPermissionPrompt variant="learner" streak={0} />)
    await act(async () => {})
    expect(container.firstChild).toBeNull()
  })

  it('shows the learner prompt at streak ≥ 1 (newer learners get asked)', async () => {
    render(<PushPermissionPrompt variant="learner" streak={1} />)
    expect(await screen.findByText(/^Blop can remind you/)).toBeInTheDocument()
    expect(await screen.findByText('Want a friendly daily nudge?')).toBeInTheDocument()
  })

  it('hides when permission was already decided', async () => {
    h.pushPermission.mockResolvedValue('granted')
    const { container } = render(<PushPermissionPrompt variant="teacher" />)
    await act(async () => {})
    expect(h.pushPermission).toHaveBeenCalled()
    expect(container.firstChild).toBeNull()
  })

  it('hides when push is unsupported', async () => {
    h.isPushSupported.mockResolvedValue(false)
    const { container } = render(<PushPermissionPrompt variant="teacher" />)
    await act(async () => {})
    expect(h.pushPermission).toHaveBeenCalled()
    expect(container.firstChild).toBeNull()
  })

  it('reports success only when a token mints (granted)', async () => {
    h.requestPushPermission.mockResolvedValue('granted')
    render(<PushPermissionPrompt variant="teacher" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enable notifications' }))
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledTimes(1))
    expect(h.toast.error).not.toHaveBeenCalled()
  })

  it('reports an honest failure when no token mints (error)', async () => {
    h.requestPushPermission.mockResolvedValue('error')
    render(<PushPermissionPrompt variant="teacher" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Enable notifications' }))
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledTimes(1))
    expect(h.toast.success).not.toHaveBeenCalled()
  })

  it('dismisses without asking and stays hidden on remount (per-variant seen flag)', async () => {
    const { container, rerender } = render(<PushPermissionPrompt variant="teacher" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(container.firstChild).toBeNull())
    expect(h.requestPushPermission).not.toHaveBeenCalled()

    rerender(<PushPermissionPrompt variant="teacher" />)
    await waitFor(() => expect(container.firstChild).toBeNull())
  })

  it('shows the admin opt-in with admin copy', async () => {
    render(<PushPermissionPrompt variant="admin" />)
    expect(await screen.findByText('Get admin alerts on this device')).toBeInTheDocument()
    expect(screen.getByText(/reports a problem or suggests a feature/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enable notifications' }))
    await waitFor(() => expect(h.requestPushPermission).toHaveBeenCalledWith('u1'))
  })

  it('dismissing on the teacher dashboard does not hide the admin prompt', async () => {
    const first = render(<PushPermissionPrompt variant="teacher" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(first.container.firstChild).toBeNull())
    first.unmount()

    render(<PushPermissionPrompt variant="admin" />)
    expect(await screen.findByText('Get admin alerts on this device')).toBeInTheDocument()
  })

  it('teacher copy promises nothing the product no longer does', async () => {
    // There is no learner↔teacher link, so learners cannot submit work to a teacher.
    render(<PushPermissionPrompt variant="teacher" />)
    await screen.findByText('Get notified on this device')
    expect(screen.queryByText(/learners submit/i)).not.toBeInTheDocument()
  })

  it('buttons carry the classes that survive the .tdv2 button reset', async () => {
    render(<PushPermissionPrompt variant="teacher" />)
    const accept = await screen.findByRole('button', { name: 'Enable notifications' })
    const later = screen.getByRole('button', { name: 'Not now' })
    expect(accept.closest('section')).toHaveClass('push-optin')
    expect(accept).toHaveClass('push-optin-btn', 'push-optin-btn--primary')
    expect(later).toHaveClass('push-optin-btn', 'push-optin-btn--secondary')
  })
})
