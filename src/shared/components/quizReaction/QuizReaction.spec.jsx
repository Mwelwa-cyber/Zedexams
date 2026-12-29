import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import QuizReaction from './QuizReaction'

describe('QuizReaction', () => {
  it('shows Zing on its turn, with a move for right and for wrong', () => {
    const { container, rerender } = render(<QuizReaction pose="celebrate" seed={0} />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.zing-friend')).toHaveAttribute('data-act', 'right')
    rerender(<QuizReaction pose="oops" seed={3} />)
    expect(container.querySelector('.zing-friend')).toHaveAttribute('data-act', 'again')
  })

  it('gives three in a row to Zing, on anyone’s turn', () => {
    const { container } = render(<QuizReaction pose="celebrate" seed={1} character="zing" act="three" />)
    expect(container.firstChild.dataset.character).toBe('zing')
    expect(container.querySelector('.zing-friend')).toHaveAttribute('data-act', 'three')
  })

  it('shows Chipo and Madam Mwila as animated SVGs on their turns', () => {
    const chipo = render(<QuizReaction pose="oops" seed={1} />).container
    expect(chipo.firstChild.dataset.character).toBe('chipo')
    expect(chipo.querySelector('svg')).not.toBeNull()
    const mwila = render(<QuizReaction pose="celebrate" seed={2} />).container
    expect(mwila.firstChild.dataset.character).toBe('mwila')
    expect(mwila.querySelector('svg')).not.toBeNull()
  })

  it('never shows a character with no neutral pose', () => {
    const { container } = render(<QuizReaction pose="neutral" seed={1} />)
    expect(container.querySelector('.zing-friend')).toHaveAttribute('data-act', 'ready')
  })
})
