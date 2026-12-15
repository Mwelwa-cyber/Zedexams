/**
 * The Grade 7 proportion blocks: the explorer's slider, table, check line
 * and graph move together, and a typed-number try-it gives the hint for the
 * exact mistake before it accepts the answer.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'

const DIRECT = {
  type: 'proportionlab', mode: 'direct', title: 'Books at K 12 each', k: 12,
  x: { label: 'Books', values: [1, 2, 3, 4, 5, 6] }, y: { label: 'Cost (K)', prefix: 'K ' },
  start: 3, say: '{x} books cost K {y}.',
}
const INVERSE = {
  type: 'proportionlab', mode: 'inverse', k: 6000,
  x: { label: 'Chickens', values: [100, 200, 300, 600] }, y: { label: 'Days', unit: 'days' }, start: 300,
}

describe('proportion explorer', () => {
  it('starts on the authored value and moves with the slider and the buttons', () => {
    const { container } = render(<ReaderBlock block={DIRECT} />)
    expect(screen.getByText('3 books cost K 36.')).toBeTruthy()
    expect(screen.getByText('36 ÷ 3 = 12')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'More Books' }))
    expect(screen.getByText('4 books cost K 48.')).toBeTruthy()
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } })
    expect(screen.getByText('12 ÷ 1 = 12')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fewer Books' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Show 6' }))
    expect(container.querySelector('td.is-now').textContent).toBe('6')
    expect(container.querySelector('.lhx-pl-curve').getAttribute('d')).toMatch(/^M46,/)
  })

  it('shows the product for inverse proportion and draws a curve', () => {
    const { container } = render(<ReaderBlock block={INVERSE} />)
    expect(screen.getByText('300 × 20 = 6 000')).toBeTruthy()
    expect(screen.getByText(/product is the same/)).toBeTruthy()
    expect(container.querySelector('.lhx-pl-curve.is-inverse')).toBeTruthy()
  })
})

describe('try it with a typed number', () => {
  const BLOCK = {
    type: 'tryit', q: '4 pens cost K 18. What do 7 pens cost?',
    number: { value: 31.5, prefix: 'K ', money: true },
    numberHints: [{ value: 72, text: 'Find the cost of ONE pen first.' }],
    hint: 'Divide, then multiply.', correctNote: '✓ Correct! K 31.50.',
  }
  it('gives the matching hint, then the general one, then accepts K31.50', () => {
    render(<ReaderBlock block={BLOCK} />)
    const box = screen.getByRole('textbox', { name: 'Your answer' })
    const check = screen.getByRole('button', { name: 'Check' })
    fireEvent.change(box, { target: { value: '72' } }); fireEvent.click(check)
    expect(screen.getByText('Find the cost of ONE pen first.')).toBeTruthy()
    fireEvent.change(box, { target: { value: '30' } }); fireEvent.click(check)
    expect(screen.getByText('Divide, then multiply.')).toBeTruthy()
    fireEvent.change(box, { target: { value: 'K31.50' } }); fireEvent.click(check)
    expect(screen.getByText('✓ Correct! K 31.50.')).toBeTruthy()
  })
})
