/**
 * The live colour card (Grade 7 Expressive Arts 1.x): the colour wheel, mixing
 * paint, tints and shades.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'
import { coerceStudyBlocks, studyBlocksWriteSchema } from '../lib/studySchema'
import { isReaderNote, readerMeta } from './readerCore'

const card = (more) => render(<ReaderBlock block={{ type: 'colourlab', replaces: [], ...more }} />)
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))
const says = () => screen.getAllByRole('status').map((s) => s.textContent)

describe('live colour card: the wheel', () => {
  it('names a colour and shows its opposite, from the wheel and from the buttons', () => {
    const { container } = card({ mode: 'wheel' })
    expect(container.querySelectorAll('[data-colour]')).toHaveLength(12)
    expect(container.querySelector('.lhx-co-line')).toBeNull()
    fireEvent.click(container.querySelector('[data-colour="red"]'))
    expect(says()[0]).toBe('Red is a primary colour. Its opposite is green.')
    expect(container.querySelector('.lhx-co-line')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'red' }).getAttribute('aria-pressed')).toBe('true')
    tap('purple')
    expect(says()[0]).toBe('Purple is a secondary colour. Violet is another name for purple. Its opposite is yellow.')
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Purple is marked, and a line goes straight across to yellow.')
  })

  it('waits for the right colour, hints at a wrong one, and never gets stuck', () => {
    card({ mode: 'wheel', asks: [{ q: 'Tap the opposite of red.', want: 'green', yes: 'Red and green.' }, { q: 'And of blue?', want: 'orange', yes: '' }], end: 'Straight across.' })
    expect(screen.getByText('1 OF 2')).toBeTruthy()
    tap('blue')
    expect(screen.getByText(/Not this one/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Next →' })).toBeNull()
    tap('green')
    expect(screen.getByText('Red and green.')).toBeTruthy()
    // They may keep playing; the answer still counts.
    tap('yellow')
    expect(screen.getByText('Red and green.')).toBeTruthy()
    tap('Next →')
    expect(screen.getByText('And of blue?')).toBeTruthy()
    expect(screen.queryByText('Straight across.')).toBeNull()
    tap('orange')
    expect(screen.getByText('✓ Correct!')).toBeTruthy()
    tap('Finish')
    expect(screen.getByText('Straight across.')).toBeTruthy()
    tap('↺ Start again')
    expect(screen.getByText('1 OF 2')).toBeTruthy()
  })
})

describe('live colour card: mixing', () => {
  it('mixes two different pots and says what came out', () => {
    card({ mode: 'mix' })
    tap('red')
    expect(says()[0]).toBe('You took red. Now tap a different pot.')
    tap('yellow')
    expect(says()[0]).toBe('Red + yellow = orange, a secondary colour.')
    expect(screen.getByRole('img', { name: 'The mixture is orange.' })).toBeTruthy()
    tap('Mix again')
    expect(says()[0]).toBe('Tap two pots to mix them.')
    tap('orange')
    tap('green')
    expect(says()[0]).toMatch(/a dull, brownish green.*tertiary colour too/)
    // The next pot starts a new mixture; the same pot twice is put back.
    tap('blue')
    expect(says()[0]).toBe('You took blue. Now tap a different pot.')
    tap('blue')
    expect(says()[0]).toBe('Tap two pots to mix them.')
  })

  it('waits for the mixture each instruction wants', () => {
    card({ mode: 'mix', asks: [{ q: 'Make blue-green.', want: 'blue-green', yes: 'A tertiary colour.' }, { q: 'Mix opposites.', want: 'brown', yes: 'Dull.' }] })
    tap('blue')
    expect(screen.queryByText(/Not yet/)).toBeNull()
    tap('red')
    expect(screen.getByText('Not yet. Try two other pots.')).toBeTruthy()
    tap('green')
    tap('blue')
    expect(screen.getByText('A tertiary colour.')).toBeTruthy()
    tap('Next →')
    tap('purple')
    tap('yellow')
    expect(screen.getByText('Dull.')).toBeTruthy()
  })
})

describe('live colour card: tints and shades', () => {
  it('goes lighter with white and darker with black, and stops at the ends', () => {
    card({ mode: 'tone', base: 'green' })
    expect(says()[0]).toBe('This is pure green. Nothing is added yet.')
    tap('Add white')
    expect(says()[0]).toBe('You added white: a tint of green.')
    tap('Add black')
    expect(says()[0]).toContain('You are back at green.')
    tap('Add black')
    expect(says()[0]).toBe('You added black: a shade of green.')
    for (let i = 0; i < 5; i += 1) tap('Add black')
    expect(says()[0]).toContain('as dark as the strip goes')
    tap('Start again with green')
    expect(says()[0]).toBe('This is pure green. Nothing is added yet.')
  })

  it('waits for a tint, then a shade', () => {
    card({ mode: 'tone', asks: [{ q: 'Make a tint.', want: 'tint', yes: 'Lighter.' }, { q: 'Make a shade.', want: 'shade', yes: 'Darker.' }] })
    tap('Add black')
    expect(screen.getByText(/must be lighter than pure blue/)).toBeTruthy()
    tap('Add white')
    tap('Add white')
    expect(screen.getByText('Lighter.')).toBeTruthy()
    tap('Next →')
    tap('Add black')
    expect(screen.getByText(/must be darker than pure blue/)).toBeTruthy()
    tap('Add black')
    expect(screen.getByText('Darker.')).toBeTruthy()
  })
})

it('is a reader block the app can save, and reads back unchanged', () => {
  const block = { id: 'cl1', type: 'colourlab', mode: 'mix', base: 'blue', title: 'Mix', lead: '', end: '', asks: [{ q: 'Make orange.', want: 'orange', yes: '' }], replaces: ['img1'] }
  expect(studyBlocksWriteSchema.safeParse([block]).success).toBe(true)
  expect(coerceStudyBlocks([block])).toEqual([block])
  expect(studyBlocksWriteSchema.safeParse([{ ...block, asks: [{ q: 'Make red.', want: 'red' }] }]).success).toBe(false)
  expect(isReaderNote([block])).toBe(true)
  expect(readerMeta(Array(4).fill(block)).minutes).toBe(2)
})
