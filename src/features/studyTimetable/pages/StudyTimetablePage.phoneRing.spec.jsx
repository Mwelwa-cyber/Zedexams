/**
 * My timetable › Reminders in the Android app: the "Ring on this phone"
 * switch. It shows only where the phone plugin exists (never on the website),
 * asks for notification permission only when turned on, says so when the
 * phone has notifications off, and offers "Alarms & reminders" only when the
 * phone would otherwise ring late.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: { grade: '7' } }),
}))
vi.mock('../lib/studyTimetableService', () => ({
  loadStudyTimetable: () => Promise.resolve({ slots: [], busy: [] }),
  saveStudyTimetable: vi.fn(),
}))

const runtime = { native: true, plugin: null }
vi.mock('../../../utils/runtime.js', () => ({
  isNativePlatform: () => runtime.native,
  nativePlugin: (name) => (runtime.native && name === 'ZedStudyReminders' ? runtime.plugin : null),
}))

import StudyTimetablePage from './StudyTimetablePage'

vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-17T15:00:00+02:00'))

function fakePlugin({ notifications = 'prompt', answer = 'granted', onTime = true } = {}) {
  const status = { notifications, onTime, onTimeSetting: true, count: 0 }
  return {
    getStatus: vi.fn(async () => ({ ...status })),
    requestNotifications: vi.fn(async () => { status.notifications = answer; return { ...status } }),
    openOnTimeSettings: vi.fn(async () => ({})),
    openNotificationSettings: vi.fn(async () => ({})),
    setReminders: vi.fn(async () => ({})),
    clearReminders: vi.fn(async () => ({})),
  }
}

function mount() {
  return render(<MemoryRouter initialEntries={['/study-timetable']}><StudyTimetablePage /></MemoryRouter>)
}

beforeEach(() => {
  window.localStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
  runtime.native = true
  runtime.plugin = fakePlugin()
})

describe('StudyTimetablePage › Ring on this phone', () => {
  it('is not offered on the website', async () => {
    runtime.native = false
    mount()
    await screen.findByText('14 to 20 Dec')
    expect(screen.queryByRole('switch', { name: 'Ring on this phone' })).toBeNull()
    expect(screen.getByText(/It can’t remind you when it is closed\./)).toBeInTheDocument()
  })

  it('is not offered in an older app build without the phone plugin', async () => {
    runtime.plugin = null
    mount()
    await screen.findByText('14 to 20 Dec')
    expect(screen.queryByRole('switch', { name: 'Ring on this phone' })).toBeNull()
  })

  it('starts off, asks for notifications only when turned on, and saves the choice on this phone', async () => {
    mount()
    await screen.findByText('14 to 20 Dec')
    expect(screen.getByText(/this phone reminds you even when ZedExams is closed/)).toBeInTheDocument()
    const sw = screen.getByRole('switch', { name: 'Ring on this phone' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(runtime.plugin.requestNotifications).not.toHaveBeenCalled()
    fireEvent.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(runtime.plugin.requestNotifications).toHaveBeenCalledTimes(1)
    expect(JSON.parse(window.localStorage.getItem('zs:tt:reminders'))).toMatchObject({ on: true, ring: true })
    expect(screen.getByText('Silent mode and Do Not Disturb can still keep it quiet.')).toBeInTheDocument()
  })

  it('stays off and points to the phone settings when notifications are turned off', async () => {
    runtime.plugin = fakePlugin({ notifications: 'denied', answer: 'denied' })
    mount()
    await screen.findByText('14 to 20 Dec')
    fireEvent.click(screen.getByRole('switch', { name: 'Ring on this phone' }))
    expect(await screen.findByText(/Notifications are turned off for ZedExams on this phone\./)).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Ring on this phone' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Open phone settings' }))
    expect(runtime.plugin.openNotificationSettings).toHaveBeenCalledTimes(1)
  })

  it('offers “Alarms & reminders” only when the phone would ring late', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, notify: false, ring: true }))
    runtime.plugin = fakePlugin({ notifications: 'granted', onTime: false })
    mount()
    const allow = await screen.findByRole('button', { name: 'Allow' })
    expect(screen.getByText(/Android can hold a reminder back by up to an hour/)).toBeInTheDocument()
    fireEvent.click(allow)
    expect(runtime.plugin.openOnTimeSettings).toHaveBeenCalledTimes(1)
  })

  it('opens “Alarms & reminders” as ringing is turned on, when the phone would ring late', async () => {
    runtime.plugin = fakePlugin({ onTime: false })
    mount()
    await screen.findByText('14 to 20 Dec')
    fireEvent.click(screen.getByRole('switch', { name: 'Ring on this phone' }))
    await waitFor(() => expect(runtime.plugin.openOnTimeSettings).toHaveBeenCalledTimes(1))
  })

  it('does not open it when the phone already rings on time', async () => {
    mount()
    await screen.findByText('14 to 20 Dec')
    const sw = screen.getByRole('switch', { name: 'Ring on this phone' })
    fireEvent.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(runtime.plugin.openOnTimeSettings).not.toHaveBeenCalled()
  })

  it('does not nag when the phone already rings on time', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, notify: false, ring: true }))
    runtime.plugin = fakePlugin({ notifications: 'granted', onTime: true })
    mount()
    await screen.findByText('14 to 20 Dec')
    await waitFor(() => expect(runtime.plugin.getStatus).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
  })
})
