/**
 * The Focus room. Its rules are node-tested in lib/focusRoomCore.test.js;
 * what needs a DOM is the promise the screen makes: the clock counts down from
 * an end time, a finished study phase becomes a paused break with its cue and
 * is counted for today (on the device, in the study history, towards the
 * streak), stopping a running clock asks first, the search box only offers
 * topics from the list, and nothing is invented about the learner's timetable.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mockAuth = vi.hoisted(() => ({ currentUser: { uid: 'learner-1' } }))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: mockAuth, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockAuth.currentUser, userProfile: { grade: 7 } }),
}))
const recordLearning = vi.fn(() => Promise.resolve({ ok: true }))
vi.mock('../../../utils/learningDay', () => ({ recordLearning: (...a) => recordLearning(...a) }))
const saveStudySession = vi.fn(() => Promise.resolve())
let mockHistory = []
vi.mock('../services/studyHistoryService', () => ({
  saveStudySession: (...a) => saveStudySession(...a),
  loadStudyHistory: () => Promise.resolve(mockHistory),
}))

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const playCue = vi.fn()
vi.mock('../lib/focusSounds', () => ({ playCue: (...a) => playCue(...a), unlockSound: vi.fn() }))

let mockSlots = []
vi.mock('../hooks/useTodaySlots', () => ({ default: () => mockSlots }))

let mockDash
vi.mock('../../learnerHome', () => ({ useLearnerDashboard: () => mockDash }))

import FocusRoomPage from './FocusRoomPage'

function mount() {
  return render(<MemoryRouter initialEntries={['/focus']}><FocusRoomPage /></MemoryRouter>)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-12-19T16:00:00+02:00'))
  window.localStorage.clear()
  playCue.mockClear()
  recordLearning.mockClear()
  saveStudySession.mockClear()
  mockHistory = []
  mockSlots = []
  mockDash = {
    loading: false, error: null, refresh: vi.fn(),
    data: {
      learningResume: { id: 'n1', kind: 'note', title: 'Conjunctions', subjectLabel: 'English' },
      planWeakTopic: { topic: 'Fractions', displayTopic: 'Fractions: dividing', subjectLabel: 'Mathematics' },
      subjects: [{ id: 'mathematics', label: 'Mathematics' }, { id: 'english', label: 'English' }],
    },
  }
})
afterEach(() => { vi.useRealTimers() })

describe('FocusRoomPage', () => {
  it('starts on 45 minutes of study, studying what was last read', () => {
    mount()
    expect(screen.getByText('45:00')).toBeInTheDocument()
    expect(screen.getByText('Study time')).toBeInTheDocument()
    expect(screen.getByText('Conjunctions', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(screen.getByText('No study session finished yet today')).toBeInTheDocument()
  })

  it('counts down from an end time, and pausing keeps the time left', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(playCue).toHaveBeenCalledWith('study', 0)
    act(() => { vi.advanceTimersByTime(90_000) })
    expect(screen.getByText('43:30')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(screen.getByText('43:30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep going' })).toBeInTheDocument()
  })

  it('ends study with a paused break, two chimes, and counts the session for today', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => { vi.advanceTimersByTime(45 * 60_000 + 500) })
    expect(screen.getByText('15:00')).toBeInTheDocument()
    expect(screen.getByText('Break time', { selector: '.zs-focus-mode' })).toBeInTheDocument()
    expect(playCue).toHaveBeenLastCalledWith('break', 0)
    expect(screen.getByRole('status')).toHaveTextContent('Break time. Stand up and stretch.')
    expect(screen.getByText('1 study session finished today')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(recordLearning).toHaveBeenCalledTimes(1)
    expect(recordLearning.mock.calls[0][0]).toMatchObject({ kind: 'focus' })
    expect(saveStudySession).toHaveBeenCalledTimes(1)
    const [uid, sessionId, entry] = saveStudySession.mock.calls[0]
    expect(uid).toBe('learner-1')
    expect(sessionId).toBe(recordLearning.mock.calls[0][0].id)
    expect(entry).toEqual({ uid: 'learner-1', subject: null, topic: 'Conjunctions', minutes: 45, day: '2026-12-19', endTime: '16:45' })
  })

  it('studies for 25 minutes with a 5 minute break, and remembers the length', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: '25 min' }))
    expect(screen.getByText('25:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Break 5 min' })).toBeInTheDocument()
    expect(screen.getByText(/Study for 25 minutes, then take a 5 minute break/)).toBeInTheDocument()
    unmount()
    mount()
    expect(screen.getByRole('radio', { name: '25 min' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('25:00')).toBeInTheDocument()
  })

  it('asks before Reset stops a running clock, and Keep going keeps it running', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => { vi.advanceTimersByTime(60_000) })
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Stop the timer? The time so far won’t count.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep going' }))
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(screen.getByText('43:30')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Break 15 min' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByText('15:00')).toBeInTheDocument()
    expect(screen.getByText('Break time', { selector: '.zs-focus-mode' })).toBeInTheDocument()
  })

  it('keeps running across a refresh, and settles a phase that ended while away without a late sound', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    unmount()
    playCue.mockClear()
    vi.setSystemTime(new Date('2026-12-19T16:50:00+02:00'))
    mount()
    expect(screen.getByText('15:00')).toBeInTheDocument()
    expect(playCue).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Break time')
    expect(screen.getByText('1 study session finished today')).toBeInTheDocument()
    expect(saveStudySession).toHaveBeenCalledTimes(1)
  })

  it('stays silent when sound is off, but still shows the message', () => {
    mount()
    fireEvent.click(screen.getByRole('switch', { name: 'Sound cues' }))
    expect(screen.getByRole('switch', { name: 'Sound cues' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Break 15 min' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => { vi.advanceTimersByTime(15 * 60_000 + 500) })
    expect(playCue).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Time to study again')
    expect(screen.getByText('45:00')).toBeInTheDocument()
  })

  it('plays a sound when it is picked and remembers it', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: 'Drum' }))
    expect(playCue).toHaveBeenCalledWith('test', 2)
    unmount()
    mount()
    expect(screen.getByRole('radio', { name: 'Drum' })).toHaveAttribute('aria-checked', 'true')
  })

  it('lets the learner pick what they are studying, remembers it, and links to the work', () => {
    const { unmount } = mount()
    expect(screen.getByRole('link', { name: 'Conjunctions' })).toHaveAttribute('href', '/notes/n1')
    fireEvent.click(screen.getByRole('radio', { name: /Fractions: dividing/ }))
    expect(screen.getByText('Fractions: dividing', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
    unmount()
    mount()
    expect(screen.getByText('Fractions: dividing', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
  })

  it('keeps the list of what to study put away until Change, and puts it away again after a pick', () => {
    mount()
    const change = screen.getByRole('button', { name: 'Change' })
    const picker = document.getElementById('zs-focus-picker')
    expect(change).toHaveAttribute('aria-expanded', 'false')
    expect(picker).not.toHaveClass('is-open')
    fireEvent.click(change)
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true')
    expect(picker).toHaveClass('is-open')
    fireEvent.click(screen.getByRole('radio', { name: /Fractions: dividing/ }))
    expect(picker).not.toHaveClass('is-open')
    expect(screen.getByText('Fractions: dividing', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
  })

  it('has nothing to choose while the clock runs: the lengths come back when it stops', () => {
    mount()
    expect(screen.getAllByRole('radio', { name: /^\d+ min$/ })).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.queryByRole('radio', { name: '25 min' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('radio', { name: '25 min' })).toBeInTheDocument()
  })

  it('searches topics, offers only list items, and never keeps what was typed', () => {
    mount()
    const box = screen.getByRole('searchbox', { name: 'Find a topic' })
    fireEvent.change(box, { target: { value: 'my secret plan' } })
    expect(screen.getByText('Pick a topic from the list.')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'english' } })
    const found = screen.getByRole('list', { name: 'Topics found' })
    expect(found).toBeInTheDocument()
    fireEvent.click(found.querySelector('button'))
    expect(box).toHaveValue('')
    expect(JSON.stringify(window.localStorage)).not.toContain('my secret plan')
  })

  it('says it is loading the subjects while the dashboard loads', () => {
    mockDash = { loading: true, error: null, refresh: vi.fn(), data: null }
    mount()
    expect(screen.getByText('Loading your subjects…')).toBeInTheDocument()
    expect(screen.queryByText(/once your grade is set/)).toBeNull()
  })

  it('shows the study history with this week\'s total and a WhatsApp button for a parent', async () => {
    mockHistory = [
      { id: 'a', topic: 'Fractions', minutes: 45, day: '2026-12-19', endedAtMs: Date.parse('2026-12-19T13:00:00Z') },
      { id: 'b', topic: 'Conjunctions', minutes: 25, day: '2026-12-14', endedAtMs: Date.parse('2026-12-14T08:30:00Z') },
    ]
    mount()
    await act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve() })
    expect(screen.getByText('Sat 19 Dec · 15:00')).toBeInTheDocument()
    expect(screen.getByText('Mon 14 Dec · 10:30')).toBeInTheDocument()
    expect(screen.getByText('1 h 10 min')).toBeInTheDocument()
    const share = screen.getByTestId('share-with-parent')
    const text = decodeURIComponent(share.getAttribute('href'))
    expect(text).toContain('1 h 10 min')
    expect(text).toContain('Fractions')
  })

  it('lists today\'s timetable slots first, and a slot opens its subject', () => {
    mockSlots = [{ id: 's1', subject: 'mathematics', topic: 'Fractions', start: 960, len: 45, end: 1005, when: 'next' }]
    mount()
    const slot = screen.getByRole('radio', { name: /From today's timetable, 16:00 to 16:45/ })
    fireEvent.click(slot)
    expect(screen.getByText('Fractions', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
  })

  it('claims no timetable it does not have', () => {
    mount()
    expect(screen.queryByText(/timetable/i)).toBeNull()
    expect(screen.queryByText(/slots/i)).toBeNull()
  })
})
