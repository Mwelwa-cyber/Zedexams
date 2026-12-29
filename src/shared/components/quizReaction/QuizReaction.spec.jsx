import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import QuizReaction from './QuizReaction'

const zing = (container) => container.querySelector('.zing-friend')

describe('QuizReaction', () => {
  it('is Zing at every question, right or wrong', () => {
    const { container, rerender } = render(<QuizReaction pose="celebrate" seed={0} />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    for (const seed of [1, 2, 3, 4]) {
      rerender(<QuizReaction pose="celebrate" seed={seed} />)
      expect(zing(container)).toHaveAttribute('data-act', 'right')
      rerender(<QuizReaction pose="oops" seed={seed} />)
      expect(zing(container)).toHaveAttribute('data-act', 'again')
    }
    expect(container.querySelector('svg')).toBeNull()
  })

  it('starts afresh for the next question, even with the same answer', () => {
    const { container, rerender } = render(<QuizReaction pose="celebrate" seed={1} />)
    const first = zing(container)
    rerender(<QuizReaction pose="celebrate" seed={2} />)
    expect(zing(container)).not.toBe(first)
  })

  it('makes another move when it is told to, and stands ready without a verdict', () => {
    const { container, rerender } = render(<QuizReaction pose="celebrate" act="three" />)
    expect(zing(container)).toHaveAttribute('data-act', 'three')
    rerender(<QuizReaction />)
    expect(zing(container)).toHaveAttribute('data-act', 'ready')
  })
})
