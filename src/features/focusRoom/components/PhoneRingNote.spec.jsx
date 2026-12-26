/**
 * What the Focus room says about ringing in the Android app: the truth about
 * this phone, and the one step that is missing. The phone's permission is
 * asked only when the learner presses the button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/learningDay', () => ({ recordLearning: vi.fn() }))
vi.mock('../services/studyHistoryService.js', () => ({ saveStudySession: vi.fn() }))
const runtime = vi.hoisted(() => ({ plugin: null }))
vi.mock('../../../utils/runtime', () => ({
  isNativePlatform: () => true,
  nativePlugin: () => runtime.plugin,
}))

import PhoneRingNote from './PhoneRingNote'

const withStatus = (status) => {
  runtime.plugin = {
    getStatus: vi.fn(async () => status),
    requestNotifications: vi.fn(async () => ({ ...status, notifications: 'granted' })),
    setFocusAlarm: vi.fn(), openNotificationSettings: vi.fn(), openOnTimeSettings: vi.fn(),
  }
}
beforeEach(() => { runtime.plugin = null })

describe('PhoneRingNote', () => {
  it('promises a ring only when the phone allows it', async () => {
    withStatus({ notifications: 'granted', focusOn: true, onTime: true, onTimeSetting: true })
    render(<PhoneRingNote />)
    expect(await screen.findByText(/rings once when time is up, even with the screen off/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('asks the phone only when the button is pressed', async () => {
    withStatus({ notifications: 'prompt', onTime: true })
    render(<PhoneRingNote />)
    expect(await screen.findByText('Keep ZedExams open on the screen to hear when time is up.')).toBeInTheDocument()
    expect(runtime.plugin.requestNotifications).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Ring with the screen off' }))
    expect(await screen.findByText(/rings once when time is up/)).toBeInTheDocument()
  })

  it('points to the phone’s settings when notifications, or only this kind, are off', async () => {
    withStatus({ notifications: 'granted', focusOn: false, onTime: true })
    render(<PhoneRingNote />)
    fireEvent.click(await screen.findByRole('button', { name: 'Open phone settings' }))
    await waitFor(() => expect(runtime.plugin.openNotificationSettings).toHaveBeenCalled())
  })

  it('says it may be late without “Alarms & reminders”', async () => {
    withStatus({ notifications: 'granted', onTime: false, onTimeSetting: true })
    render(<PhoneRingNote />)
    expect(await screen.findByText(/it may ring late/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ring on time' }))
    await waitFor(() => expect(runtime.plugin.openOnTimeSettings).toHaveBeenCalled())
  })

  it('tells an older app’s learner to keep it open', () => {
    runtime.plugin = { getStatus: vi.fn() }
    render(<PhoneRingNote />)
    expect(screen.getByText('Keep ZedExams open on the screen to hear when time is up.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
