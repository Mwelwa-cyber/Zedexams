/**
 * A map-based paper question must show its map. The map lives on the quiz's
 * passages[], not on the question, so the server attaches it as `stimulus`;
 * this guards that the card draws it (it once showed the questions alone).
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import QuestionCard from './QuestionCard'

const base = { id: 'q56', n: 56, text: 'Which feature is marked Z?', options: ['Lake', 'Swamp'] }
const props = { chosen: null, revealed: false, correctIndex: null, onChoose: () => {}, shakingIndex: null }

describe('QuestionCard stimulus', () => {
  it('renders the map image and its instructions', () => {
    const question = {
      ...base,
      stimulus: {
        id: 'p1', kind: 'map', title: '', instructions: 'Study the map of Zambia below.',
        passageText: '', imageUrl: 'https://example.com/zambia-map.png', imageAlt: '', diagram: null,
      },
    }
    const { container } = render(<QuestionCard question={question} {...props} />)
    expect(container.querySelector('.pq-stimulus img')?.getAttribute('src')).toBe('https://example.com/zambia-map.png')
    expect(screen.getByText(/Study the map of Zambia/)).toBeTruthy()
  })

  it('renders no stimulus block when the question has none', () => {
    const { container } = render(<QuestionCard question={base} {...props} />)
    expect(container.querySelector('.pq-stimulus')).toBeNull()
  })
})

describe('QuestionStimulus / QuestionFigure (results review)', () => {
  it('review rows can draw the map and the question figure', async () => {
    const { QuestionStimulus, QuestionFigure } = await import('./QuestionCard')
    const q = {
      ...base,
      imageUrl: 'https://example.com/fig.png',
      stimulus: { id: 'p', kind: 'map', title: '', instructions: '', passageText: '', imageUrl: 'https://example.com/map.png', imageAlt: '', diagram: null },
    }
    const { container } = render(<><QuestionStimulus question={q} /><QuestionFigure question={q} /></>)
    const srcs = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    expect(srcs).toContain('https://example.com/map.png')
    expect(srcs).toContain('https://example.com/fig.png')
  })
})
