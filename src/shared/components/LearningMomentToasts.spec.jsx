import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { ToastProvider } from './Toast'
import LearningMomentToasts from './LearningMomentToasts'
import { publishLearningMoment, resetLearningMoments } from '../utils/learningMoments'

beforeEach(() => { resetLearningMoments() })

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

  it('ignores an empty moment', () => {
    mount()
    act(() => { publishLearningMoment(null) })
    expect(screen.queryByRole('status')).toBeNull()
  })
})
