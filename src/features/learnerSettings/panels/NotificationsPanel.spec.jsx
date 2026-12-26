/**
 * NotificationsPanel.spec — the push row says what THIS device can do.
 *
 * The two device checks return promises. Read as plain values they were always
 * "true", so a phone that cannot get push still offered the switch, and one
 * where push is blocked never said so.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const updateProfileFields = vi.fn().mockResolvedValue(undefined)
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1' },
    userProfile: { id: 'u1', notificationPrefs: { channels: { push: false } } },
    updateProfileFields,
  }),
}))
const isPushSupported = vi.fn()
const pushPermission = vi.fn()
const requestPushPermission = vi.fn()
const refreshTokenIfGranted = vi.fn()
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: () => isPushSupported(),
  pushPermission: () => pushPermission(),
  requestPushPermission: (...a) => requestPushPermission(...a),
  refreshTokenIfGranted: (...a) => refreshTokenIfGranted(...a),
}))
const app = vi.hoisted(() => ({ native: false, plugins: {} }))
vi.mock('../../../utils/runtime', async (real) => ({
  ...(await real()),
  isNativePlatform: () => app.native,
  nativePlugin: (name) => app.plugins[name] || null,
}))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

import NotificationsPanel from './NotificationsPanel'
import { SettingsSaveProvider } from '../components/SaveContext'

const section = { id: 'notifications', label: 'Notifications', icon: () => null, tone: 'orange' }
const renderPanel = () => render(
  <MemoryRouter><SettingsSaveProvider><NotificationsPanel section={section} /></SettingsSaveProvider></MemoryRouter>,
)
const pushSwitch = () => screen.getByRole('switch', { name: /Push notifications/ })

beforeEach(() => {
  isPushSupported.mockResolvedValue(true)
  pushPermission.mockResolvedValue('default')
  requestPushPermission.mockReset()
  refreshTokenIfGranted.mockReset()
  updateProfileFields.mockClear()
  app.native = false
  app.plugins = {}
  localStorage.clear()
})

describe('NotificationsPanel push row', () => {
  it('turns the switch off for good on a device without push', async () => {
    isPushSupported.mockResolvedValue(false)
    renderPanel()
    expect(await screen.findByText('Not available on this device.')).toBeInTheDocument()
    expect(pushSwitch()).toBeDisabled()
  })

  it('says when the browser has blocked notifications', async () => {
    pushPermission.mockResolvedValue('denied')
    renderPanel()
    expect(await screen.findByText(/Blocked. Allow notifications/)).toBeInTheDocument()
  })

  it('works on a device that has push, and re-reads the permission after asking', async () => {
    renderPanel()
    await waitFor(() => expect(pushSwitch()).toBeEnabled())
    pushPermission.mockResolvedValue('denied')
    requestPushPermission.mockResolvedValue('denied')
    fireEvent.click(pushSwitch())
    expect(pushSwitch()).toHaveAttribute('aria-checked', 'true')
    expect(await screen.findByText(/Blocked. Allow notifications/)).toBeInTheDocument()
    expect(pushSwitch()).toHaveAttribute('aria-checked', 'false')
  })

  it('saves nothing when the phone says no, so it never reads as saved', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderPanel()
      await waitFor(() => expect(pushSwitch()).toBeEnabled())
      requestPushPermission.mockResolvedValue('denied')
      fireEvent.click(pushSwitch())
      await waitFor(() => expect(pushSwitch()).toHaveAttribute('aria-checked', 'false'))
      await act(() => vi.advanceTimersByTimeAsync(2000))
      expect(updateProfileFields).not.toHaveBeenCalled()

      requestPushPermission.mockResolvedValue('granted')
      pushPermission.mockResolvedValue('granted')
      fireEvent.click(pushSwitch())
      await act(() => vi.advanceTimersByTimeAsync(2000))
      expect(updateProfileFields.mock.calls[0][0].notificationPrefs.channels.push).toBe(true)
    } finally { vi.useRealTimers() }
  })

  it('in the app: a way to the phone settings, and the row turns on by itself afterwards', async () => {
    const openNotificationSettings = vi.fn().mockResolvedValue({})
    app.native = true
    app.plugins = { ZedStudyReminders: { openNotificationSettings } }
    pushPermission.mockResolvedValue('denied')
    renderPanel()
    expect(await screen.findByText('Turned off in your phone settings.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open phone settings' }))
    expect(openNotificationSettings).toHaveBeenCalled()

    pushPermission.mockResolvedValue('granted')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Open phone settings' })).toBeNull())
    expect(refreshTokenIfGranted).toHaveBeenCalledWith('u1')
  })

  it('names the ringing timetable only while this phone rings it', async () => {
    app.native = true
    app.plugins = { ZedStudyReminders: {} }
    localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    const { unmount } = renderPanel()
    expect(await screen.findByRole('button', { name: /My timetable rings on this phone/ })).toBeInTheDocument()
    unmount()
    localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: false, ring: true }))
    renderPanel()
    await waitFor(() => expect(pushSwitch()).toBeEnabled())
    expect(screen.queryByText(/My timetable rings/)).toBeNull()
  })
})
