/**
 * The Focus room timer outside the Focus room: a small pill on every other
 * page while it runs, the phase settled there (cue, count, history, streak)
 * once, and nothing at all for a signed-out visitor or on /focus itself.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mockAuth = vi.hoisted(() => ({ currentUser: { uid: 'learner-1' } }))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: mockAuth, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: mockAuth.currentUser }) }))
const recordLearning = vi.fn(() => Promise.resolve({ ok: true }))
vi.mock('../../../utils/learningDay', () => ({ recordLearning: (...a) => recordLearning(...a) }))
const saveStudySession = vi.fn(() => Promise.resolve())
vi.mock('../services/studyHistoryService.js', () => ({
  saveStudySession: (...a) => saveStudySession(...a),
  loadStudyHistory: () => Promise.resolve([]),
}))
const playCue = vi.fn()
vi.mock('../lib/focusSounds.js', () => ({ playCue: (...a) => playCue(...a), unlockSound: vi.fn() }))

// The Android app's phone plugin; null on the website and in an older app.
const runtime = vi.hoisted(() => ({ plugin: null }))
vi.mock('../../../utils/runtime', () => ({
  isNativePlatform: () => Boolean(runtime.plugin),
  nativePlugin: (name) => (name === 'ZedStudyReminders' ? runtime.plugin : null),
}))

import FocusTimerHost from './FocusTimerHost'
import { initialTimer, pauseTimer, startTimer } from '../lib/focusRoomCore.js'
import { readTimer, updateTimer, writeTimer } from '../lib/focusTimerStore.js'
import { readSessions, saveSound } from '../lib/focusEffects.js'

function mount(path = '/notes/n1') {
  return render(<MemoryRouter initialEntries={[path]}><FocusTimerHost /></MemoryRouter>)
}

function startStudy(minutes = 25, uid = null) {
  writeTimer(startTimer({ ...initialTimer(minutes), pick: { id: 'p', title: 'Fractions', subject: 'mathematics', to: null } }, Date.now(), 'fsession01').state, uid)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-19T16:00:00+02:00'))
  window.localStorage.clear()
  mockAuth.currentUser = { uid: 'learner-1' }
  playCue.mockClear()
  runtime.plugin = null
  recordLearning.mockClear()
  saveStudySession.mockClear()
})
afterEach(() => { vi.useRealTimers() })

describe('FocusTimerHost', () => {
  it('shows nothing when no timer runs', () => {
    mount()
    expect(screen.queryByTestId('focus-timer-host')).toBeNull()
  })

  it('shows the time left on another page, and opens the Focus room', () => {
    startStudy(25)
    mount()
    const pill = screen.getByRole('link', { name: /Focus room: studying, 25 minutes 0 seconds left/ })
    expect(pill).toHaveAttribute('href', '/focus')
    expect(pill).toHaveTextContent('25:00')
    act(() => { vi.advanceTimersByTime(61_000) })
    expect(pill).toHaveTextContent('23:59')
  })

  it('hides on the Focus room itself, and for a signed-out visitor', () => {
    startStudy()
    const { unmount } = mount('/focus')
    expect(screen.queryByTestId('focus-timer-host')).toBeNull()
    unmount()
    mockAuth.currentUser = null
    mount()
    expect(screen.queryByTestId('focus-timer-host')).toBeNull()
  })

  it('settles the end of study on another page: chimes, counts it once, says so', () => {
    startStudy(25)
    mount()
    act(() => { vi.advanceTimersByTime(25 * 60_000 + 500) })
    expect(playCue).toHaveBeenCalledWith('break', 0)
    expect(screen.getByRole('status')).toHaveTextContent('Break time')
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    expect(saveStudySession.mock.calls[0][2]).toEqual({ uid: 'learner-1', subject: 'mathematics', topic: 'Fractions', minutes: 25, day: '2026-12-19', endTime: '16:25' })
    expect(recordLearning).toHaveBeenCalledWith(expect.objectContaining({ kind: 'focus', id: 'fsession01' }))
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link', { name: /Focus room/ })).toBeNull()
  })

  it('counts a session that ended while the app was closed, without a late sound', () => {
    startStudy(25)
    vi.setSystemTime(new Date('2026-12-19T17:00:00+02:00'))
    mount()
    expect(playCue).not.toHaveBeenCalled()
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Break time')
  })

  it('leaves a session for the learner who started it when someone else signs in', () => {
    startStudy(25, 'learner-1')
    vi.setSystemTime(new Date('2026-12-20T08:00:00+02:00'))
    mockAuth.currentUser = { uid: 'learner-2' }
    const { unmount } = mount()
    expect(saveStudySession).not.toHaveBeenCalled()
    expect(recordLearning).not.toHaveBeenCalled()
    expect(screen.queryByTestId('focus-timer-host')).toBeNull()
    unmount()

    mockAuth.currentUser = { uid: 'learner-1' }
    mount()
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    expect(saveStudySession.mock.calls[0][0]).toBe('learner-1')
    // The time it ended, not the time the app was opened again.
    expect(saveStudySession.mock.calls[0][2]).toMatchObject({ day: '2026-12-19', endTime: '16:25' })
    expect(readSessions('learner-1', '2026-12-19')).toBe(1)
    expect(readSessions('learner-2', '2026-12-19')).toBe(0)
  })

  it('hands a timer saved before timers had owners to one account only', () => {
    startStudy(25)
    expect(readTimer('learner-1').running).toBe(true)
    expect(readTimer('learner-2').running).toBe(false)
  })

  it('a second screen does not count the same session twice', () => {
    startStudy(25)
    mount('/notes/n1')
    mount('/dashboard')
    act(() => { vi.advanceTimersByTime(25 * 60_000 + 500) })
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    expect(recordLearning).toHaveBeenCalledTimes(1)
  })
})

describe('FocusTimerHost › the phone rings (Android app)', () => {
  const show = (state) => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const phone = (status = { set: true, notifications: 'granted' }) => ({
    setFocusAlarm: vi.fn(async () => status),
    clearFocusAlarm: vi.fn(async () => {}),
  })
  afterEach(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }) })
  const END = new Date('2026-12-19T16:25:00+02:00').getTime()

  it('holds one alarm for the end of the phase, and takes it away on pause', async () => {
    runtime.plugin = phone()
    startStudy(25, 'learner-1')
    await act(async () => { mount() })
    expect(runtime.plugin.setFocusAlarm).toHaveBeenCalledWith({ at: END, text: 'Break time. Stand up and stretch.', owner: 'learner-1' })
    runtime.plugin.clearFocusAlarm.mockClear()
    await act(async () => { updateTimer((s) => pauseTimer(s, Date.now()), 'learner-1') })
    expect(runtime.plugin.clearFocusAlarm).toHaveBeenCalled()
  })

  it('leaves the ring to the phone when the app is not on screen, and tidies up on the way back', async () => {
    runtime.plugin = phone()
    startStudy(25, 'learner-1')
    await act(async () => { mount() })
    runtime.plugin.clearFocusAlarm.mockClear()
    act(() => show('hidden'))
    await act(async () => { vi.advanceTimersByTime(25 * 60_000 + 500) })
    expect(playCue).not.toHaveBeenCalled()
    expect(runtime.plugin.clearFocusAlarm).not.toHaveBeenCalled()
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    await act(async () => { show('visible') })
    expect(runtime.plugin.clearFocusAlarm).toHaveBeenCalled()
  })

  it('still tries its own sound in the background when the phone may not ring', async () => {
    runtime.plugin = phone({ set: true, notifications: 'denied' })
    startStudy(25, 'learner-1')
    await act(async () => { mount() })
    act(() => show('hidden'))
    await act(async () => { vi.advanceTimersByTime(25 * 60_000 + 500) })
    expect(playCue).toHaveBeenCalledWith('break', 0)
  })

  it('sets no alarm with the sound cues off, and takes it away when they are switched off', async () => {
    runtime.plugin = phone()
    startStudy(25, 'learner-1')
    await act(async () => { mount() })
    runtime.plugin.clearFocusAlarm.mockClear()
    await act(async () => { saveSound({ on: false, tone: 0 }) })
    expect(runtime.plugin.clearFocusAlarm).toHaveBeenCalled()
    expect(runtime.plugin.setFocusAlarm).toHaveBeenCalledTimes(1)
  })

  it('takes the alarm away when the learner signs out', async () => {
    runtime.plugin = phone()
    startStudy(25, 'learner-1')
    let view
    await act(async () => { view = mount() })
    runtime.plugin.clearFocusAlarm.mockClear()
    view.unmount()
    expect(runtime.plugin.clearFocusAlarm).toHaveBeenCalledTimes(1)
  })

  it('asks nothing of an older app without the alarm', async () => {
    runtime.plugin = { getStatus: vi.fn() }
    startStudy(25, 'learner-1')
    await act(async () => { mount() })
    act(() => { vi.advanceTimersByTime(25 * 60_000 + 500) })
    expect(playCue).toHaveBeenCalledWith('break', 0)
  })
})
