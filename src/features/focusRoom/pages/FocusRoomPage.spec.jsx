/**
 * The Focus room. Its rules are node-tested in lib/focusRoomCore.test.js;
 * what needs a DOM is the promise the screen makes: the clock counts down from
 * an end time, a finished study phase becomes a paused break with its cue and
 * is counted for today, and nothing is invented about the learner's timetable.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const playCue = vi.fn()
vi.mock('../lib/focusSounds', () => ({ playCue: (...a) => playCue(...a), unlockSound: vi.fn() }))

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

  it('lets the learner pick what they are studying', () => {
    mount()
    fireEvent.click(screen.getByRole('radio', { name: /Fractions: dividing/ }))
    expect(screen.getByText('Fractions: dividing', { selector: '.zs-focus-now-v' })).toBeInTheDocument()
  })

  it('claims no timetable it does not have', () => {
    mount()
    expect(screen.queryByText(/timetable/i)).toBeNull()
    expect(screen.queryByText(/slots/i)).toBeNull()
  })
})
