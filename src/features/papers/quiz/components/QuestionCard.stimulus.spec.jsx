/**
 * A map-based paper question must show its map. The map lives on the quiz's
 * passages[], not on the question, so the server attaches it as `stimulus`;
 * this guards that the card draws it (it once showed the questions alone).
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import QuestionCard from './QuestionCard'
import { attachStimuli, carryStimuli } from '../lib/stimulus'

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

// The reported case: Grade 7 English ECZ 2021. The reading text is saved on
// the quiz's passages[] as an editor JSON string; the question carries only
// its passageId. Practice's fallback catalogue and the submit response are
// built from the questions alone, so both must have the passage put back.
describe('comprehension passage on a paper question', () => {
  const doc = (text) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const passages = [{
    id: 'passage-e0edf5a4', title: 'Text 2', passageKind: 'comprehension',
    instructions: doc('Read the passage below and answer the questions.'),
    passageText: doc('The ancient Chinese invented paper about 2,000 years ago.'),
    imageUrl: '', imageAlt: '', imageDiagram: null,
  }]
  const stored = { id: 'q51', text: 'This passage is mainly about ...', options: ['paper', 'China'], passageId: 'passage-e0edf5a4' }

  it('shows the passage on a question from the browser catalogue', async () => {
    const [question] = attachStimuli([stored], passages)
    render(<QuestionCard question={question} {...props} />)
    expect(await screen.findByText(/ancient Chinese invented paper/)).toBeTruthy()
    expect(screen.getByText('Text 2')).toBeTruthy()
    expect(await screen.findByText(/Read the passage below/)).toBeTruthy()
  })

  it('still shows the passage in review after a submit that returned none', async () => {
    const runner = attachStimuli([stored], passages)
    const [question] = carryStimuli([{ ...stored, correctAnswer: 0 }], runner)
    const { QuestionStimulus } = await import('./QuestionCard')
    render(<QuestionStimulus question={question} />)
    expect(await screen.findByText(/ancient Chinese invented paper/)).toBeTruthy()
  })

  // The passage also travels as passageJSON for app builds that predate
  // `stimulus`; this build must still draw the story only once.
  it('draws the story once when it arrives both as stimulus and passageJSON', async () => {
    const [question] = attachStimuli([stored], passages)
    expect(question.passageJSON).toBe(passages[0].passageText)
    render(<QuestionCard question={question} {...props} />)
    expect(await screen.findAllByText(/ancient Chinese invented paper/)).toHaveLength(1)
  })

  it('an app build that only knows passageJSON still shows the story', async () => {
    const [question] = attachStimuli([stored], passages)
    const { stimulus: _ignored, ...olderAppView } = question
    render(<QuestionCard question={olderAppView} {...props} />)
    expect(await screen.findByText(/ancient Chinese invented paper/)).toBeTruthy()
  })

  it('without the fix the stored question alone has no passage to show', () => {
    const { container } = render(<QuestionCard question={stored} {...props} />)
    expect(container.querySelector('.pq-stimulus')).toBeNull()
  })
})
