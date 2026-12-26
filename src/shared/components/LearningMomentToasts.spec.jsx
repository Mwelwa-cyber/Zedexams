import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { ToastProvider } from './Toast'
import LearningMomentToasts from './LearningMomentToasts'
import { publishLearningMoment, resetLearningMoments } from '../utils/learningMoments'
import { publishPaperExamMarked, resetPaperExamMarked } from '../utils/paperExamMarked'

const recordLearning = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('../../utils/learningDay', () => ({ recordLearning }))

beforeEach(() => { resetLearningMoments(); resetPaperExamMarked(); recordLearning.mockClear() })

const mount = () => render(<ToastProvider><LearningMomentToasts /></ToastProvider>)

describe('LearningMomentToasts', () => {
  it('shows a published moment as a status toast', () => {
    mount()
    act(() => { publishLearningMoment({ tone: 'forgiven', text: 'You missed a day, and your streak is safe.' }) })
    expect(screen.getByRole('status')).toHaveTextContent('You missed a day, and your streak is safe.')
  })

  it('shows a moment published before it mounted', () => {
    publishLearningMoment({ tone: 'xp', text: '+20 XP.' })
    mount()
    expect(screen.getByRole('status')).toHaveTextContent('+20 XP.')
  })

  it('records a marked past-paper exam, one published before it mounted too', async () => {
    const day = new Date('2026-12-20T10:00:00Z') // handed in later: it counts on its own day
    publishPaperExamMarked({ uid: 'u1', attemptId: 'a1', percentage: 64, at: day.getTime() })
    mount()
    await waitFor(() => expect(recordLearning).toHaveBeenCalledTimes(1))
    expect(recordLearning).toHaveBeenCalledWith({ kind: 'paper', id: 'a1', percentage: 64, uid: 'u1', now: day })
    act(() => { publishPaperExamMarked({ uid: 'u1' }) }) // no attempt: ignored
    expect(recordLearning).toHaveBeenCalledTimes(1)
  })

  it('ignores an empty moment', () => {
    mount()
    act(() => { publishLearningMoment(null) })
    expect(screen.queryByRole('status')).toBeNull()
  })
})
