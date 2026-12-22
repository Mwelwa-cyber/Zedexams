/**
 * The calculator card (Grade 7 Technology Studies): the keys work, a sum
 * counts only when it was worked out, the View menu changes the type, the
 * answer is copied into Word, and the Start menu opens the calculator.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'

const card = (more) => render(<ReaderBlock block={{ type: 'calclab', mode: 'use', replaces: [], ...more }} />)
const tap = (...names) => names.forEach((n) => fireEvent.click(screen.getByRole('button', { name: n })))
const display = () => screen.getByRole('status', { name: /The display shows/ }).getAttribute('aria-label')
const SUM = { do: 'sum', q: 'Work out 25 + 30.', keys: ['2', '5', '+', '3', '0', '='], answer: 55, yes: '✓ Correct! 25 + 30 = 55.' }

describe('calculator card', () => {
  it('accepts the sum when the calculator worked it out, not when the answer is typed in', () => {
    card({ tasks: [SUM] })
    tap('5', '5')
    expect(display()).toBe('The display shows 55')
    expect(screen.queryByText(/Correct/)).toBeNull()
    tap('clear', '2', '5', 'plus', '3', '0', 'equals')
    expect(screen.getByText('✓ Correct! 25 + 30 = 55.')).toBeTruthy()
    tap('Finish')
    expect(screen.getByText(/Well done/)).toBeTruthy()
    tap('Start again')
    expect(display()).toBe('The display shows 0')
  })

  it('shows the next key to press, and says how to start again after a wrong one', () => {
    card({ tasks: [SUM] })
    tap('Show me the keys')
    expect(screen.getByRole('button', { name: '2' }).className).toMatch(/is-next/)
    tap('2')
    expect(screen.getByRole('button', { name: '5' }).className).toMatch(/is-next/)
    tap('9')
    expect(screen.getByText(/not the next key/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'clear' }).className).toMatch(/is-next/)
    tap('clear')
    expect(screen.queryByText(/not the next key/)).toBeNull()
  })

  it('changes to the scientific calculator from the View menu', () => {
    card({ tasks: [
      { do: 'type', type: 'scientific', q: 'Change it.', yes: '✓ This is the scientific calculator.' },
      { do: 'sum', q: 'Cube 3.', keys: ['3', 'CUBE'], answer: 27 },
    ] })
    expect(screen.queryByRole('button', { name: 'cube' })).toBeNull()
    tap('View')
    fireEvent.click(screen.getByRole('button', { name: /^Scientific/ }))
    expect(screen.getByText('✓ This is the scientific calculator.')).toBeTruthy()
    tap('Next', '3', 'cube')
    expect(screen.getByText('✓ Correct! The answer is 27.')).toBeTruthy()
  })

  it('copies the answer and pastes it in the Word page', () => {
    card({ word: 'All the learners:', tasks: [
      { do: 'sum', q: 'Add.', keys: ['3', '4', '9', '+', '7', '2', '2', '='], answer: 1071 },
      { do: 'copy', q: 'Copy it.', answer: 1071, yes: '✓ Copied.' },
      { do: 'paste', q: 'Paste it.', yes: '✓ Pasted.' },
    ] })
    tap('3', '4', '9', 'plus', '7', '2', '2', 'equals', 'Next', 'Edit')
    fireEvent.click(screen.getByRole('button', { name: /^Copy/ }))
    expect(screen.getByText('✓ Copied.')).toBeTruthy()
    tap('Next', 'Right-click in the Word document', 'Paste')
    expect(screen.getByText('✓ Pasted.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Word document/ }).textContent).toBe('All the learners: 1071')
  })

  it('names a wrong key before the right one is found', () => {
    card({ mode: 'keys', look: 'pocket', asks: [{ q: 'Tap the key that adds.', key: '+', yes: '✓ Plus.' }] })
    tap('percent')
    expect(screen.getByText(/percent/)).toBeTruthy()
    tap('plus')
    expect(screen.getByText('✓ Plus.')).toBeTruthy()
  })

  it('opens the calculator through All Programs and Accessories', () => {
    card({ mode: 'start', path: 'old' })
    tap('Start', /Documents/)
    expect(screen.getByRole('status').textContent).toMatch(/under All Programs/)
    tap(/All Programs/, /Accessories/, /Calculator/)
    expect(screen.getByText(/The calculator is open/)).toBeTruthy()
  })
})
