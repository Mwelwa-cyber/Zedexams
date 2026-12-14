/**
 * A past-paper question's picture must sit where the teacher placed it. The
 * quiz editor saves `imagePosition`, and the past-paper card used to draw the
 * picture above the question whatever it said.
 */
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import QuestionCard from './QuestionCard'

const props = { chosen: null, revealed: false, correctIndex: null, onChoose: () => {}, shakingIndex: null }
const question = (over = {}) => ({
  id: 'q1',
  n: 1,
  text: 'What does the picture show?',
  options: ['A cell', 'A leaf'],
  imageUrl: 'https://example.com/fig.png',
  ...over,
})

/** The order the figure and the stem appear in the document. */
function order(container) {
  const nodes = [...container.querySelectorAll('.pq-figure, .pq-stem')]
  return nodes.map((n) => (n.classList.contains('pq-figure') ? 'figure' : 'stem'))
}

describe('QuestionCard imagePosition', () => {
  it('keeps the figure above the question when no position is set', () => {
    const { container } = render(<QuestionCard question={question()} {...props} />)
    expect(container.querySelector('.pq-figpos')).toBeNull()
    expect(order(container)).toEqual(['figure', 'stem'])
  })

  it('puts the figure below the question when it is placed below', () => {
    const { container } = render(<QuestionCard question={question({ imagePosition: 'below' })} {...props} />)
    const wrap = container.querySelector('.pq-figpos')
    expect(wrap?.getAttribute('data-image-position')).toBe('below')
    // The wrapper reverses its children; the figure must be one of them.
    expect(wrap.querySelector('.pq-figure img')?.getAttribute('src')).toBe('https://example.com/fig.png')
    expect(wrap.querySelector('.pq-stem')).not.toBeNull()
  })

  it('marks left and right placements for the side-by-side layout', () => {
    for (const pos of ['left', 'right']) {
      const { container, unmount } = render(<QuestionCard question={question({ imagePosition: pos })} {...props} />)
      expect(container.querySelector('.pq-figpos')?.getAttribute('data-image-position')).toBe(pos)
      unmount()
    }
  })

  it('draws no wrapper when there is no figure to place', () => {
    const { container } = render(<QuestionCard question={question({ imageUrl: '', imagePosition: 'below' })} {...props} />)
    expect(container.querySelector('.pq-figpos')).toBeNull()
    expect(container.querySelector('.pq-stem')).not.toBeNull()
  })
})
