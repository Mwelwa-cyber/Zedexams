/**
 * LearnerSettingsPage.spec — the prototype-v6 Settings screen.
 * Pins the mockup's five groups and, more importantly, that every
 * switch writes real state: a control that changed nothing would be a
 * lie told in the shape of a setting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }))

const updateProfileFields = vi.fn().mockResolvedValue()
let mockProfile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: mockProfile, updateProfileFields }),
}))

const setThemeMode = vi.fn()
let mockTheme
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: mockTheme, setThemeMode }),
  DEFAULT_THEME: 'oatmeal',
}))

const requestPushPermission = vi.fn()
let mockPermission = 'granted'
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: () => Promise.resolve(true),
  refreshTokenIfGranted: vi.fn(),
  pushPermission: () => Promise.resolve(mockPermission),
  requestPushPermission: (...a) => requestPushPermission(...a),
}))

const phone = vi.hoisted(() => ({ canOpen: false, open: vi.fn(), app: null }))
vi.mock('../../../services/notifications/phoneNotifications', () => ({
  canOpenPhoneSettings: () => phone.canOpen,
  openPhoneNotificationSettings: phone.open,
}))
vi.mock('../../../utils/installedApp', () => ({ default: () => phone.app }))

import LearnerSettingsPage from './LearnerSettingsPage'

const Help = () => <div>{`HELP ROUTE ${useLocation().search}`.trim()}</div>

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <Routes>
        <Route path="/settings" element={<LearnerSettingsPage />} />
        <Route path="/profile" element={<div>PROFILE ROUTE</div>} />
        <Route path="/offline" element={<div>OFFLINE ROUTE</div>} />
        <Route path="/my-subscription" element={<div>PLAN ROUTE</div>} />
        <Route path="/settings/learning" element={<div>LEARNING ROUTE</div>} />
        <Route path="/settings/help" element={<Help />} />
        <Route path="/settings/background" element={<div>BACKGROUND ROUTE</div>} />
        <Route path="/settings/theme" element={<div>THEME COLOUR ROUTE</div>} />
        <Route path="/settings/text-size" element={<div>TEXT SIZE ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  updateProfileFields.mockClear()
  setThemeMode.mockClear()
  mockTheme = 'oatmeal'
  mockPermission = 'granted'
  mockProfile = {
    role: 'learner',
    displayName: 'Milton Phiri',
    grade: '7',
    guardian: { consentStatus: 'granted' },
  }
})

describe('LearnerSettingsPage (prototype-v6)', () => {
  it('renders the mockup’s five groups and the version footer', () => {
    renderSettings()
    for (const head of ['Appearance', 'Notifications', 'Learning', 'Account', 'Privacy & safety']) {
      expect(screen.getByText(head)).toBeInTheDocument()
    }
    expect(screen.getByText(/Made for Zambian learners/)).toBeInTheDocument()
  })

  it('offers Delete account to a learner, and not to an admin looking at this side', () => {
    const { unmount } = renderSettings()
    expect(screen.getByText('Delete account')).toBeInTheDocument()
    unmount()
    for (const role of ['admin', 'superAdmin']) {
      mockProfile = { ...mockProfile, role }
      const view = renderSettings()
      expect(screen.getByText('Report a problem')).toBeInTheDocument()
      expect(screen.queryByText('Delete account')).toBeNull()
      view.unmount()
    }
  })

  it('draws no control the product cannot honour', () => {
    renderSettings()
    // There is no learner-to-learner challenge in this product (the duel
    // races Zed), so the mockup's "Challenge invites" switch would be a
    // dead control.
    expect(screen.queryByText(/challenge invites/i)).toBeNull()
  })

  /*
   * The switch READS the palette actually painted and WRITES a mode.
   *
   * Writing a palette was the bug: turning Night off recorded WHICH light
   * palette but never that light had been asked for, so any browser without
   * that key asked the operating system instead — and, the seed never being
   * written, asked it again on every cold start. A mode is an answer.
   */
  it('Night mode drives the real theme both ways', () => {
    renderSettings()
    fireEvent.click(screen.getByLabelText('Night mode'))
    expect(setThemeMode).toHaveBeenCalledWith('dark')

    setThemeMode.mockClear()
    mockTheme = 'midnight'
    renderSettings()
    fireEvent.click(screen.getAllByLabelText('Night mode')[1])
    expect(setThemeMode).toHaveBeenCalledWith('light')
  })

  it('notification switches write the real notificationPrefs shape', () => {
    renderSettings()
    fireEvent.click(screen.getByLabelText('Push notifications'))
    expect(updateProfileFields).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationPrefs: expect.objectContaining({
          // objectContaining on the channels too: `email` joined the
          // shape when the guardian's Sunday report grew a real switch,
          // and this assertion is about the PUSH toggle writing what it
          // says it writes — not about the full channel list, which is
          // pinned by the notification-prefs tests.
          channels: expect.objectContaining({ push: false, inApp: true }),
        }),
      }),
    )

    updateProfileFields.mockClear()
    fireEvent.click(screen.getByLabelText('App news'))
    const patch = updateProfileFields.mock.calls[0][0].notificationPrefs
    expect(patch.categories.announcements).toBe(false)
    // Untouched categories survive the write.
    expect(patch.categories.learning).toBe(true)
  })

  it('has no Exam reminders switch (nothing sends them), and keeps what was once chosen', () => {
    mockProfile = { ...mockProfile, notificationPrefs: { categories: { assessments: false } } }
    renderSettings()
    expect(screen.queryByText('Exam reminders')).toBeNull()
    fireEvent.click(screen.getByLabelText('App news'))
    expect(updateProfileFields.mock.calls[0][0].notificationPrefs.categories.assessments).toBe(false)
  })

  it('in the app names the installed version', () => {
    phone.app = { version: '1.6.0', build: 42 }
    renderSettings()
    expect(screen.getByText(/ZedExams · v1\.6\.0 \(42\)/)).toBeInTheDocument()
    phone.app = null
  })

  it('turning Push ON asks for OS permission and puts the switch back if refused', async () => {
    mockProfile = { ...mockProfile, notificationPrefs: { channels: { push: false } } }
    requestPushPermission.mockResolvedValueOnce('denied')
    renderSettings()
    fireEvent.click(screen.getByLabelText('Push notifications'))
    expect(requestPushPermission).toHaveBeenCalledWith('u1')
    // The switch went back by itself, so the row says why.
    expect(await screen.findByText(/browser is blocking alerts/)).toBeInTheDocument()
    expect(screen.getByLabelText('Push notifications')).toHaveAttribute('aria-checked', 'false')
    expect(updateProfileFields).not.toHaveBeenCalled()
    // A browser has no phone settings to open.
    expect(screen.queryByText('Open phone settings')).toBeNull()
  })

  it('when the phone blocks alerts, one tap opens its settings', async () => {
    phone.canOpen = true
    mockPermission = 'denied'
    renderSettings()
    fireEvent.click(await screen.findByText('Open phone settings'))
    expect(phone.open).toHaveBeenCalled()
    phone.canOpen = false
  })

  it('says under the switch that a change did not save', async () => {
    updateProfileFields.mockRejectedValueOnce(new Error('offline'))
    renderSettings()
    fireEvent.click(screen.getByLabelText('App news'))
    expect(await screen.findByText(/That did not save\. Check your internet/)).toBeInTheDocument()
    expect(screen.getByLabelText('App news')).toHaveAttribute('aria-checked', 'true')
  })

  it('a new account shows alerts off until this device has said yes, and one tap asks', async () => {
    mockPermission = 'default'
    requestPushPermission.mockResolvedValueOnce('default')
    renderSettings()
    const push = screen.getByLabelText('Push notifications')
    await vi.waitFor(() => expect(push).toHaveAttribute('aria-checked', 'false'))
    fireEvent.click(push)
    await vi.waitFor(() => expect(requestPushPermission).toHaveBeenCalledWith('u1'))
    // Saying no here must not stop the alerts on the learner's own phone.
    await screen.findByText(/Alerts are still off/)
    expect(updateProfileFields).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(push).toHaveAttribute('aria-checked', 'false'))
  })

  it('a device that cannot show alerts does not turn them off on the learner’s other phone', async () => {
    for (const [answer, words] of [['unsupported', /cannot show alerts/], ['error', /could not turn alerts on/]]) {
      mockPermission = answer === 'error' ? 'default' : 'unsupported'
      updateProfileFields.mockClear()
      requestPushPermission.mockResolvedValueOnce(answer)
      const { unmount } = renderSettings()
      const push = screen.getByLabelText('Push notifications')
      await vi.waitFor(() => expect(push).toHaveAttribute('aria-checked', 'false'))
      fireEvent.click(push)
      expect(await screen.findByText(words)).toBeInTheDocument()
      expect(updateProfileFields).not.toHaveBeenCalled()
      expect(push).toHaveAttribute('aria-checked', 'false')
      unmount()
    }
  })

  it('a granted push permission leaves the switch on', async () => {
    mockProfile = { ...mockProfile, notificationPrefs: { channels: { push: false } } }
    requestPushPermission.mockResolvedValueOnce('granted')
    renderSettings()
    fireEvent.click(screen.getByLabelText('Push notifications'))
    await vi.waitFor(() => expect(updateProfileFields).toHaveBeenCalledTimes(1))
    expect(updateProfileFields.mock.calls[0][0].notificationPrefs.channels.push).toBe(true)
    expect(screen.getByLabelText('Push notifications')).toHaveAttribute('aria-checked', 'true')
  })

  it('an allowed push does not undo another switch changed while the prompt was open', async () => {
    mockProfile = { ...mockProfile, notificationPrefs: { channels: { push: false } } }
    let answer
    requestPushPermission.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    renderSettings()
    fireEvent.click(screen.getByLabelText('Push notifications'))
    fireEvent.click(screen.getByLabelText('App news'))
    answer('granted')
    await vi.waitFor(() => expect(updateProfileFields).toHaveBeenCalledTimes(2))
    const last = updateProfileFields.mock.calls[1][0].notificationPrefs
    expect(last.channels.push).toBe(true)
    expect(last.categories.announcements).toBe(false)
  })

  it('Sound & effects mutes the quiz and the game sounds, and writes no dead field', () => {
    renderSettings()
    fireEvent.click(screen.getByLabelText('Sound & effects'))
    expect(window.localStorage.getItem('zedexams_sfx_muted')).toBe('1')
    expect(window.localStorage.getItem('zedexams_games_muted')).toBe('1')
    expect(screen.getByLabelText('Sound & effects')).toHaveAttribute('aria-checked', 'false')
    expect(updateProfileFields).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Sound & effects'))
    expect(window.localStorage.getItem('zedexams_games_muted')).toBe('0')
  })

  it('has no daily goal (nothing measures one) and opens the learning settings', () => {
    renderSettings()
    expect(screen.queryByText('Daily goal')).toBeNull()
    // One finished language: the row must not promise a language choice.
    expect(screen.queryByText(/language/i)).toBeNull()
    fireEvent.click(screen.getByText('Grade & subjects').closest('button'))
    expect(screen.getByText('LEARNING ROUTE')).toBeInTheDocument()
  })

  it('shows guardian state honestly and links the account rows to the real flows', () => {
    renderSettings()
    expect(screen.getByText('Your account is approved')).toBeInTheDocument()

    mockProfile = { ...mockProfile, guardian: null }
    renderSettings()
    // No guardian record: the row says what it IS for rather than
    // reporting a state, because the thing a learner needs from it in
    // that case is who is linked, not a verdict.
    expect(
      screen.getAllByText('Who is linked to your account').length,
    ).toBeGreaterThan(0)
  })

  it('while approval is pending the Guardian row says so and where to ask again', () => {
    mockProfile = { ...mockProfile, isMinor: true, guardian: { consentStatus: 'pending', contact: 'mum@example.com' } }
    renderSettings()
    expect(screen.getByText('Guardian').closest('button')).toHaveTextContent('Waiting for your grown-up · send again')
  })

  it('My plan says what the plan page says, and opens it', () => {
    renderSettings()
    const row = screen.getByText('My plan').closest('button')
    expect(row).toHaveTextContent('Free')
    fireEvent.click(row)
    expect(screen.getByText('PLAN ROUTE')).toBeInTheDocument()
  })

  it('has one h1, and a heading for each group', () => {
    renderSettings()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Settings'])
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5)
  })

  it('does not call the account download a copy of everything', () => {
    renderSettings()
    expect(screen.queryByText(/copy of everything/i)).toBeNull()
    expect(screen.getByText('Download your account details')).toBeInTheDocument()
  })

  it('Report a problem goes straight to the form, and Get help opens the help page on a computer', () => {
    renderSettings()
    fireEvent.click(screen.getByText('Report a problem').closest('button'))
    expect(screen.getByText('HELP ROUTE ?report=1')).toBeInTheDocument()
    renderSettings()
    fireEvent.click(screen.getByText('Get help').closest('button'))
    expect(screen.getAllByText('HELP ROUTE').length).toBeGreaterThan(0)
  })

  it('on a phone Get help calls Childline from the row itself', () => {
    const before = window.matchMedia
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    try {
      renderSettings()
      expect(screen.getByRole('link', { name: /Get help/ })).toHaveAttribute('href', 'tel:116')
    } finally {
      window.matchMedia = before
    }
  })

  it('Downloads & storage opens the offline library; back goes to Profile', () => {
    renderSettings()
    fireEvent.click(screen.getByText('Downloads & storage').closest('button'))
    expect(screen.getByText('OFFLINE ROUTE')).toBeInTheDocument()

    renderSettings()
    fireEvent.click(screen.getByLabelText('Back to My Profile'))
    expect(screen.getByText('PROFILE ROUTE')).toBeInTheDocument()
  })

  it('Background names the picked background and opens its screen', () => {
    window.localStorage.setItem('zs:bg', 'doodle')
    renderSettings()
    const row = screen.getByText('Background').closest('button')
    expect(row).toHaveTextContent('School doodles')
    fireEvent.click(row)
    expect(screen.getByText('BACKGROUND ROUTE')).toBeInTheDocument()
    window.localStorage.removeItem('zs:bg')
  })

  it('Text size names the picked size (Normal at first) and opens its screen', () => {
    const { unmount } = renderSettings()
    expect(screen.getByText('Text size').closest('button')).toHaveTextContent('Normal')
    unmount()
    window.localStorage.setItem('zs:text', 'largest')
    renderSettings()
    const row = screen.getByText('Text size').closest('button')
    expect(row).toHaveTextContent('Largest')
    fireEvent.click(row)
    expect(screen.getByText('TEXT SIZE ROUTE')).toBeInTheDocument()
    window.localStorage.removeItem('zs:text')
  })

  it('Theme colour names the picked theme (Teal at first) and opens its screen', () => {
    renderSettings()
    const row = screen.getByText('Theme colour').closest('button')
    expect(row).toHaveTextContent('Teal')
    fireEvent.click(row)
    expect(screen.getByText('THEME COLOUR ROUTE')).toBeInTheDocument()
  })
})
