/**
 * The interactive maths blocks of the Grade 7 fractions notes. What is
 * pinned is the interaction a learner relies on: a bar shades as they move
 * along it, the next step opens only after the right guess (or "Just show
 * me"), a wrong typed answer gets the hint for that mistake, and Revise
 * mode opens everything.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'

const BARS = {
  type: 'fractionbars',
  title: '2/3 + 3/4',
  bars: [
    { den: 3, shade: 2, label: 'Two thirds', prompt: 'Shade 2/3.', done: 'That is two thirds.' },
    { den: 4, shade: 3, label: 'Three quarters', prompt: 'Shade 3/4.', done: 'That is 3/4.' },
  ],
  cut: { to: 12, button: 'Cut both into twelfths', text: 'Cut them.', after: 'Now in twelfths.' },
  combine: { mode: 'join', button: 'Put them together', text: 'That makes one and five twelfths.' },
}

describe('fraction bars', () => {
  it('shades with the keyboard, then cuts and puts the bars together', () => {
    const { container } = render(<ReaderBlock block={BARS} />)
    const [first, second] = screen.getAllByRole('slider')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(first.getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('That is two thirds.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    for (let i = 0; i < 3; i++) fireEvent.keyDown(second, { key: 'ArrowRight' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cut both into twelfths' }))
    expect(screen.getByText('Now in twelfths.')).toBeTruthy()
    expect(first.querySelectorAll('span').length).toBe(12)
    fireEvent.click(screen.getByRole('button', { name: 'Put them together' }))
    expect(screen.getByText('That makes one and five twelfths.')).toBeTruthy()
    const rows = container.querySelectorAll('.lhx-fb-total .lhx-fb-bar')
    expect(rows.length).toBe(2)
    expect(screen.getByRole('button', { name: 'Start again' })).toBeTruthy()
  })

  it('a pointer drag along the bar shades up to the finger', () => {
    render(<ReaderBlock block={{ ...BARS, bars: [{ den: 4, shade: 3, prompt: 'Shade 3/4.' }], cut: undefined, combine: undefined }} />)
    const bar = screen.getByRole('slider')
    bar.getBoundingClientRect = () => ({ left: 0, width: 400, top: 0, height: 48, right: 400, bottom: 48 })
    fireEvent.pointerDown(bar, { clientX: 50, pointerId: 1 })
    expect(bar.getAttribute('aria-valuenow')).toBe('1')
    fireEvent.pointerMove(bar, { clientX: 280, pointerId: 1 })
    fireEvent.pointerUp(bar, { clientX: 280, pointerId: 1 })
    expect(bar.getAttribute('aria-valuenow')).toBe('3')
  })

  it('opens at the end in Revise', () => {
    render(<ReaderBlock block={BARS} revealed />)
    expect(screen.getByText('That makes one and five twelfths.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  })
})

const GUESS = {
  type: 'guesssteps',
  title: '2/3 + 3/4',
  steps: [
    { ask: 'What first?', options: [{ text: 'The LCM', correct: true }, { text: 'Add the bottoms', hint: 'Never add the bottoms.' }], show: 'The LCM is 12.' },
    { ask: 'Then?', options: [{ text: 'Change to twelfths', correct: true }, { text: 'Stop' }], show: 'Eight twelfths and nine twelfths.' },
  ],
  end: 'Check it makes sense.',
}

describe('guess the next step', () => {
  it('gives the hint on a wrong guess and opens the step on the right one', () => {
    render(<ReaderBlock block={GUESS} />)
    expect(screen.queryByText('Then?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add the bottoms' }))
    expect(screen.getByText(/Never add the bottoms/)).toBeTruthy()
    expect(screen.queryByText('The LCM is 12.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'The LCM' }))
    expect(screen.getByText('The LCM is 12.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Just show me' }))
    expect(screen.getByText('Eight twelfths and nine twelfths.')).toBeTruthy()
    expect(screen.getByText('Check it makes sense.')).toBeTruthy()
  })

  it('shows every step in Revise', () => {
    render(<ReaderBlock block={GUESS} revealed />)
    expect(screen.getByText('The LCM is 12.')).toBeTruthy()
    expect(screen.getByText('Eight twelfths and nine twelfths.')).toBeTruthy()
  })
})

describe('try it', () => {
  it('matches the hint to a typed mistake and accepts the answer', () => {
    render(<ReaderBlock block={{
      type: 'tryit', q: 'Work out 3/5 + 1/4.', answer: { num: 17, den: 20 },
      hints: [{ den: 9, text: 'You added the bottoms.' }], hint: 'Change both into twentieths.', correctNote: 'Correct, well done.',
    }} />)
    const top = screen.getByLabelText(/Numerator/)
    const bottom = screen.getByLabelText(/Denominator/)
    fireEvent.change(top, { target: { value: '4' } })
    fireEvent.change(bottom, { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('You added the bottoms.')).toBeTruthy()
    fireEvent.change(bottom, { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Change both into twentieths.')).toBeTruthy()
    fireEvent.change(top, { target: { value: '17' } })
    fireEvent.change(bottom, { target: { value: '20' } })
    fireEvent.keyDown(bottom, { key: 'Enter' })
    expect(screen.getByText('Correct, well done.')).toBeTruthy()
  })

  it('choices give the hint for the wrong one picked', () => {
    render(<ReaderBlock block={{
      type: 'tryit', q: 'Work out 1/5 + 2/5.',
      options: [{ text: '3/10', hint: 'The bottom stays 5.' }, { text: '3/5', correct: true }],
      correctNote: 'Yes!',
    }} />)
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(screen.getByText('The bottom stays 5.')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button')[1])
    expect(screen.getByText('Yes!')).toBeTruthy()
  })
})
