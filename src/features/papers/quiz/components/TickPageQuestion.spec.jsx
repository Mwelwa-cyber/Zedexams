import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import QuestionCard from './QuestionCard'
import TickPageQuestion from './TickPageQuestion'
import { buildTickPageQuestion } from '../../../../utils/tickPageCore'

const question = () => ({
  id: 'q8',
  ...buildTickPageQuestion({
    number: 8,
    imageUrl: 'https://example.com/p4.jpg',
    zones: [{ x: 0.68, y: 0.2 }, { x: 0.83, y: 0.2 }, { x: 0.68, y: 0.38 }, { x: 0.83, y: 0.38 }],
    correctIndex: 1,
  }),
})
// What an exam payload looks like: no key.
const examQuestion = () => { const q = question(); delete q.correctAnswer; return q }

describe('TickPageQuestion', () => {
  it('draws the page and one ring per option, and a tap chooses that option', () => {
    const onChoose = vi.fn()
    render(<TickPageQuestion question={examQuestion()} onChoose={onChoose} />)
    expect(screen.getByAltText(/as printed/i)).toBeTruthy()
    const rings = screen.getAllByRole('button', { name: /^Option [A-D]$/ })
    expect(rings).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Option C' }))
    expect(onChoose).toHaveBeenCalledWith(2)
  })

  it('positions each ring from the stored fractions', () => {
    render(<TickPageQuestion question={examQuestion()} onChoose={() => {}} />)
    const b = screen.getByRole('button', { name: 'Option B' })
    expect(b.style.left).toBe('83%')
    expect(b.style.top).toBe('20%')
  })

  it('when revealed, marks the right ring and the wrong choice in words, and locks the rest', () => {
    render(<TickPageQuestion question={question()} chosen={2} revealed correctIndex={1} onChoose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Option B, correct answer' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Option C, your answer, wrong' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Option A' }).disabled).toBe(true)
  })

  it('renders nothing for an ordinary question', () => {
    const { container } = render(<TickPageQuestion question={{ options: ['a', 'b'] }} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('QuestionCard with a tick-page question', () => {
  it('shows the page instead of the A/B/C/D list, and the exam payload leaks no key', () => {
    const q = examQuestion()
    const { container } = render(
      <QuestionCard question={q} index={0} chosen={null} revealed={false} correctIndex={null} onChoose={() => {}} />,
    )
    expect(container.querySelector('.pq-tick')).not.toBeNull()
    expect(container.querySelector('.pq-opts')).toBeNull()
    // The stem says "tick the correct answer" — that is wording, not a leak. A leak is a ring marked right.
    expect(container.querySelector('.is-correct')).toBeNull()
    expect(container.querySelector('[aria-label*="correct answer"]')).toBeNull()
  })

  it('an ordinary question still shows its options', () => {
    const { container } = render(
      <QuestionCard
        question={{ id: 'x', text: 'Pick', options: ['one', 'two'], correctAnswer: 0 }}
        index={0} chosen={null} revealed={false} correctIndex={null} onChoose={() => {}}
      />,
    )
    expect(container.querySelector('.pq-opts')).not.toBeNull()
    expect(container.querySelector('.pq-tick')).toBeNull()
  })
})

describe('the page picture loading', () => {
  it('says it is loading and hides the rings until the picture arrives', () => {
    const { container } = render(<TickPageQuestion question={question()} onChoose={() => {}} />)
    expect(screen.getByText('Loading the page…')).toBeTruthy()
    expect(container.querySelector('.pq-tick-page').className).toContain('is-loading')
    fireEvent.load(container.querySelector('.pq-tick-page img'))
    expect(screen.queryByText('Loading the page…')).toBeNull()
    expect(container.querySelector('.pq-tick-page').className).not.toContain('is-loading')
  })
})

describe('a page picture that does not load', () => {
  it('says so instead of loading for ever, and tries again on a tap or when the internet is back', () => {
    const { container } = render(<TickPageQuestion question={question()} onChoose={() => {}} />)
    const picture = () => container.querySelector('.pq-tick-page img')
    fireEvent.error(picture())
    expect(screen.getByRole('alert')).toHaveTextContent('The page did not load. Check your internet.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(picture()).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.error(picture())
    fireEvent(window, new Event('online'))
    expect(picture()).toBeTruthy()
  })
})

describe('the page is drawn once', () => {
  it('a tick question that also carries the fallback figure shows ONE page, not two', () => {
    const q = { ...question(), imageUrl: 'https://example.com/p4.jpg' }
    const { container } = render(<QuestionCard question={q} index={0} chosen={null} revealed={false} correctIndex={null} onChoose={() => {}} />)
    expect(container.querySelectorAll('img[src="https://example.com/p4.jpg"]')).toHaveLength(1)
    expect(container.querySelector('.pq-tick')).toBeTruthy()
  })
})
