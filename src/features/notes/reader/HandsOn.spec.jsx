/**
 * The hands-on cards (Grade 7 Technology Studies, Construction): a job is
 * shown one picture at a time, things are sorted into groups, steps are put
 * in order and a place is tapped on a picture. A wrong tap always says why
 * and never ends the card.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'
import { mixedOrder } from './HandsOn'
import { studyBlocksWriteSchema } from '../lib/studySchema'

const card = (more) => render(<ReaderBlock block={{ type: 'handson', replaces: [], ...more }} />)
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))

describe('hands-on cards', () => {
  it('shows a job one picture at a time, and back again', () => {
    card({ mode: 'steps', title: 'A joint', frames: [{ url: '/notes/a.jpg', alt: 'A line', say: '**Mark** the wood.' }, { url: '/notes/b.jpg', alt: 'A saw', say: 'Cut it.' }] })
    expect(screen.getByText('STEP 1 OF 2')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'A line' }).getAttribute('src')).toBe('/notes/a.webp')
    expect(screen.getByRole('button', { name: '← Back' }).disabled).toBe(true)
    tap('Next step →')
    expect(screen.getByRole('status').textContent).toBe('Cut it.')
    expect(screen.getByRole('img', { name: 'A saw' })).toBeTruthy()
    tap('↺ Start again')
    expect(screen.getByRole('status').textContent).toBe('Mark the wood.')
  })

  it('sorts items, explains a wrong group and keeps the item until it is right', () => {
    card({ mode: 'sort', groups: ['Wall', 'Roof'], items: [{ text: 'Bricks', group: 0, hint: 'They are heavy.' }, { text: 'Grass', group: 1, hint: '' }], correctNote: 'All done!' })
    tap('Roof')
    expect(screen.getByRole('status').textContent).toBe('They are heavy.')
    expect(screen.getByText('1 OF 2')).toBeTruthy()
    tap('Wall')
    expect(screen.getByText('2 OF 2')).toBeTruthy()
    tap('Roof')
    expect(screen.getByRole('status').textContent).toBe('All done!')
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Bricks', 'Grass'])
    tap('↺ Start again')
    expect(screen.getByText('1 OF 2')).toBeTruthy()
  })

  it('takes the steps of a job only in the right order', () => {
    const steps = ['Dig the clay', 'Mix it', 'Dry the bricks', 'Burn them']
    card({ mode: 'order', steps, correctNote: 'Perfect!' })
    tap('Burn them')
    expect(screen.getByRole('status').textContent).toMatch(/must happen before/)
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    for (const s of steps) tap(s)
    expect(screen.getByRole('status').textContent).toBe('Perfect!')
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
  })

  it('never shows the steps already in order', () => {
    for (const steps of [['a', 'b', 'c'], ['Dig', 'Mix', 'Dry', 'Burn'], ['Mark', 'Cut', 'Glue', 'Nail', 'Wipe']]) {
      const got = mixedOrder(steps)
      expect([...got].sort()).toEqual(steps.map((_, i) => i))
      expect(got).not.toEqual(steps.map((_, i) => i))
    }
  })

  it('asks for a place on a picture, with a hint for a wrong tap', () => {
    card({
      mode: 'spot', url: '/notes/kiln.png', alt: 'A kiln',
      spots: [{ name: 'tunnel', x: 0.3, y: 0.7, hint: '' }, { name: 'mud', x: 0.2, y: 0.5, hint: 'That is the mud.' }],
      asks: [{ q: 'Where is the fire?', spot: 0, yes: 'Yes, the tunnel.' }, { q: 'Where is the mud?', spot: 1, yes: 'Yes, the mud.' }], correctNote: 'You know your kiln.',
    })
    tap('Place 2')
    expect(screen.getByRole('status').textContent).toBe('That is the mud.')
    expect(screen.queryByRole('button', { name: 'Next question →' })).toBeNull()
    tap('Place 1')
    expect(screen.getByRole('status').textContent).toBe('Yes, the tunnel.')
    tap('Next question →')
    tap('Place 1')
    expect(screen.getByRole('status').textContent).toBe('That is the tunnel. Try again.')
    tap('Place 2')
    expect(screen.getByText('You know your kiln.')).toBeTruthy()
  })

  it('shows nothing for a card without content, and the note cannot be saved with one', () => {
    for (const mode of ['steps', 'sort', 'order', 'spot']) {
      const { container } = card({ mode })
      expect(container.querySelector('.lhx-gs-card')).toBeNull()
      expect(studyBlocksWriteSchema.safeParse([{ id: 'x', type: 'handson', mode }]).success).toBe(false)
    }
    const bad = { id: 'x', type: 'handson', mode: 'sort', groups: ['a', 'b'], items: [{ text: 'one', group: 0 }, { text: 'two', group: 2 }] }
    expect(studyBlocksWriteSchema.safeParse([bad]).success).toBe(false)
  })
})
