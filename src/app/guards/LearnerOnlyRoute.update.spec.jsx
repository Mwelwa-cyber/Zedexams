/**
 * When a new version replaces the page: on the next page change, and at once on
 * a screen with nothing to lose (the card a teacher meets on a learner page).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../hooks/usePwaUpdate', () => ({ usePwaUpdate: vi.fn() }))

import { useAuth } from '../../contexts/AuthContext'
import { usePwaUpdate } from '../../hooks/usePwaUpdate'
import LearnerOnlyRoute from './LearnerOnlyRoute'
import { isNothingToLose } from '../../utils/nothingToLose'
import UpdatePrompt from '../../shared/components/UpdatePrompt'

const update = vi.fn()
const ready = (updateReady) => usePwaUpdate.mockReturnValue({ updateReady, update, dismiss: vi.fn() })
const page = (role) => {
  useAuth.mockReturnValue({
    authReady: true, loading: false, userProfile: { role, grade: 7 },
    isTeacher: role === 'teacher', isLearner: role === 'learner',
  })
  return (
    <MemoryRouter initialEntries={['/quizzes/all']}>
      <UpdatePrompt />
      <LearnerOnlyRoute><p>quiz list</p></LearnerOnlyRoute>
    </MemoryRouter>
  )
}

beforeEach(() => { vi.clearAllMocks(); ready(false) })

describe('UpdatePrompt', () => {
  it('loads the new version at once when it arrives under the card', () => {
    const { rerender, unmount } = render(page('teacher'))
    expect(screen.getByText(/teacher accounts stay/i)).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()

    ready(true)
    rerender(page('teacher'))
    expect(update).toHaveBeenCalledTimes(1)

    unmount()
    expect(isNothingToLose()).toBe(false)
  })

  it('loads it when the card appears after the new version is ready', () => {
    ready(true)
    const { rerender } = render(page('learner'))
    expect(update).not.toHaveBeenCalled()
    rerender(page('teacher'))
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('never reloads a learner in the middle of a page: they get the message', () => {
    const { rerender } = render(page('learner'))
    ready(true)
    rerender(page('learner'))
    expect(screen.getByText('quiz list')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /refresh now/i })).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
  })
})
