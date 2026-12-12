/**
 * Stacked fractions in the note reader: "3/4" and "2 3/4" written in a
 * note's text render top-over-bottom, with a spoken label for screen
 * readers, while dates and plain text stay as they are.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ReaderBlock, { MathText } from './ReaderBlock'
import ReaderEngine from './ReaderEngine'
import seed from '../seed/grade7Seed.json'

describe('MathText', () => {
  it('stacks a fraction and reads it aloud as "over"', () => {
    const { container } = render(<MathText text="Add 3/4 now" />)
    const frac = screen.getByRole('img', { name: '3 over 4' })
    expect(frac.querySelector('.lhx-frac-num').textContent).toBe('3')
    expect(frac.querySelector('.lhx-frac-den').textContent).toBe('4')
    expect(container.textContent).toContain('Add ')
  })

  it('keeps the whole number beside a mixed number', () => {
    render(<MathText text="2 3/4" />)
    const mixed = screen.getByRole('img', { name: '2 and 3 over 4' })
    expect(mixed.querySelector('.lhx-frac-whole').textContent).toBe('2')
  })

  it('leaves dates alone', () => {
    const { container } = render(<MathText text="Due 1/2/2026" />)
    expect(container.querySelector('.lhx-frac')).toBeNull()
    expect(container.textContent).toBe('Due 1/2/2026')
  })

  it('stacks fractions inside bold text and answer chips', () => {
    render(
      <ReaderBlock
        block={{ type: 'practice', q: 'Work out **1/2** + 1/4.', options: [{ text: '3/4', correct: true }, { text: '2/6' }] }}
      />,
    )
    expect(screen.getByRole('img', { name: '1 over 2' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '3 over 4' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '2 over 6' })).toBeInTheDocument()
  })
})

describe('Operations on Fractions note', () => {
  it('renders in the reader with its fractions stacked', () => {
    const note = seed.notes.find((n) => n.seedKey === 'g7math_n_1_1')
    render(
      <MemoryRouter>
        <ReaderEngine note={{ title: note.title }} blocks={note.blocks} initialMode="revise" onBack={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Operations on Fractions')
    expect(screen.getAllByRole('img', { name: '3 over 4' }).length).toBeGreaterThan(0)
  })
})
