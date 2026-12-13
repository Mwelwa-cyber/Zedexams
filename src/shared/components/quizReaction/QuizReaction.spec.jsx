import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import QuizReaction from './QuizReaction'

describe('QuizReaction', () => {
  it('shows Zed\'s real celebrate pose on his turn', () => {
    const { container } = render(<QuizReaction pose="celebrate" seed={0} />)
    const img = container.querySelector('img')
    expect(img.getAttribute('src')).toBe('/images/characters/poses/zed-celebrate.webp')
    expect(container.firstChild.getAttribute('aria-hidden')).toBe('true')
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
    expect(container.querySelector('img').getAttribute('src')).toBe('/images/characters/poses/zed-thinking.webp')
  })
})
