/**
 * NotificationsPanel.spec — the push row says what THIS device can do.
 *
 * The two device checks return promises. Read as plain values they were always
 * "true", so a phone that cannot get push still offered the switch, and one
 * where push is blocked never said so.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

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
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: () => isPushSupported(),
  pushPermission: () => pushPermission(),
  requestPushPermission: (...a) => requestPushPermission(...a),
}))

import NotificationsPanel from './NotificationsPanel'
import { SettingsSaveProvider } from '../components/SaveContext'

const section = { id: 'notifications', label: 'Notifications', icon: () => null, tone: 'orange' }
const renderPanel = () => render(
  <SettingsSaveProvider><NotificationsPanel section={section} /></SettingsSaveProvider>,
)
const pushSwitch = () => screen.getByRole('switch', { name: /Push notifications/ })

beforeEach(() => {
  isPushSupported.mockResolvedValue(true)
  pushPermission.mockResolvedValue('default')
  requestPushPermission.mockReset()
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
    expect(await screen.findByText(/Blocked — allow notifications/)).toBeInTheDocument()
  })

  it('works on a device that has push, and re-reads the permission after asking', async () => {
    renderPanel()
    await waitFor(() => expect(pushSwitch()).toBeEnabled())
    pushPermission.mockResolvedValue('denied')
    requestPushPermission.mockResolvedValue('denied')
    fireEvent.click(pushSwitch())
    expect(pushSwitch()).toHaveAttribute('aria-checked', 'true')
    expect(await screen.findByText(/Blocked — allow notifications/)).toBeInTheDocument()
    expect(pushSwitch()).toHaveAttribute('aria-checked', 'false')
  })
})
