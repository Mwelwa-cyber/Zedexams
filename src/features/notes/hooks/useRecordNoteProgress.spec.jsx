/**
 * A finished note stays finished when its record could not be read: the open
 * writes no status, and a scroll position is saved only after the record has
 * been read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' } }) }))
vi.mock('../lib/progress', () => ({
  NOTE_PROGRESS_STATUS: { IN_PROGRESS: 'in-progress', COMPLETED: 'completed' },
  getNoteProgress: vi.fn(), recordNoteOpened: vi.fn(), recordNotePercent: vi.fn(),
  recordNoteCompleted: vi.fn(), recordNoteStep: vi.fn(),
}))
vi.mock('../lib/learnStep', () => ({ writeLearnStep: vi.fn() }))

import { getNoteProgress, recordNoteCompleted, recordNoteOpened, recordNotePercent, recordNoteStep } from '../lib/progress'
import { useRecordNoteProgress } from './useRecordNoteProgress'
import { useNoteResume } from './useNoteResume'

const note = { id: 'n1' }
const settle = () => act(async () => { await Promise.resolve() })
const scrollTo = (percent) => {
  const el = document.documentElement
  Object.defineProperty(el, 'scrollHeight', { value: 2000, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: 1000, configurable: true })
  Object.defineProperty(window, 'scrollY', { value: percent * 10, configurable: true })
  window.dispatchEvent(new Event('scroll'))
}

beforeEach(() => { vi.resetAllMocks(); scrollTo(0) })

describe('useRecordNoteProgress', () => {
  it('writes no status, and no position, over a finished note it could not read at first', async () => {
    getNoteProgress.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ status: 'completed', percent: 100 })
    renderHook(() => useRecordNoteProgress(note))
    await settle()
    expect(recordNoteOpened).toHaveBeenCalledWith('u1', note, { unknown: true })
    await act(async () => { scrollTo(40) })
    expect(recordNotePercent).not.toHaveBeenCalled()
  })

  it('saves the position once the record is read', async () => {
    getNoteProgress.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ status: 'in-progress', percent: 10 })
    renderHook(() => useRecordNoteProgress(note))
    await settle()
    await act(async () => { scrollTo(40) })
    expect(recordNotePercent).toHaveBeenCalledWith('u1', note, 40)
  })
})

describe('useRecordNoteProgress on a locked note', () => {
  const allRead = { paced: { reached: 3, maxStep: 3 } }

  it('saves the open and the position but never finishes it, at the bottom of the page or after a long stay', async () => {
    vi.useFakeTimers()
    try {
      getNoteProgress.mockResolvedValue({ status: 'in-progress', percent: 10 })
      renderHook(() => useRecordNoteProgress(note, { ...allRead, canFinish: false }))
      await settle()
      expect(recordNoteOpened).toHaveBeenCalled()
      await act(async () => { scrollTo(100) })
      await act(async () => { vi.advanceTimersByTime(10 * 60 * 1000) })
      expect(recordNoteCompleted).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })

  it('and the same reading does finish it with a plan', async () => {
    vi.useFakeTimers()
    try {
      getNoteProgress.mockResolvedValue({ status: 'in-progress', percent: 10 })
      renderHook(() => useRecordNoteProgress(note, allRead))
      await settle()
      await act(async () => { scrollTo(100) })
      await act(async () => { vi.advanceTimersByTime(10 * 60 * 1000) })
      expect(recordNoteCompleted).toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
})

describe('useNoteResume', () => {
  it('sends a section only after the record is read, and never over a finished note', async () => {
    getNoteProgress.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 'completed', step: 1 })
    const { result } = renderHook(() => useNoteResume('n1', note))
    await settle()
    expect(result.current.settled).toBe(true)
    await act(async () => { result.current.recordStep(2, 5) })
    await act(async () => { result.current.recordStep(3, 5) })
    expect(recordNoteStep).not.toHaveBeenCalled()
  })
})
