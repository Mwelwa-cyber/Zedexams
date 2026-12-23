/**
 * The live circuit card (Grade 7 Technology Studies 7.4 Energy): the learner
 * closes and opens the switch, and the card says what the circuit does.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReaderBlock from './ReaderBlock'
import { studyBlocksWriteSchema } from '../lib/studySchema'
import { isReaderNote } from './readerCore'

const card = (more) => render(<ReaderBlock block={{ type: 'circuitlab', load: 'bulb', replaces: [], ...more }} />)
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }))
const state = () => screen.getByRole('status').textContent

describe('live circuit card', () => {
  it('starts open, lights the bulb when the switch is closed and stops when it is opened', () => {
    const { container } = card({ title: 'Work the switch' })
    expect(state()).toBe('Switch OFF. The circuit is open, so the bulb is off.')
    expect(container.querySelectorAll('animateMotion')).toHaveLength(0)
    tap('Close the switch')
    expect(state()).toBe('Switch ON. The circuit is closed, so the bulb lights.')
    expect(container.querySelectorAll('animateMotion').length).toBeGreaterThan(0)
    tap('Open the switch')
    expect(state()).toBe('Switch OFF. The circuit is open, so the bulb is off.')
    expect(container.querySelectorAll('animateMotion')).toHaveLength(0)
  })

  it('names what each load does', () => {
    for (const [load, words] of [['heater', 'the heater gets hot'], ['fan', 'the fan turns'], ['bell', 'the bell rings']]) {
      const { unmount } = card({ load })
      tap('Close the switch')
      expect(state()).toContain(words)
      expect(screen.getByRole('img').getAttribute('aria-label')).toContain(load)
      unmount()
    }
  })

  it('waits until the switch is the way each instruction wants', () => {
    card({ asks: [{ q: 'Close the switch.', want: 'on', yes: 'The current flows.' }, { q: 'Now open it.', want: 'off', yes: 'It stops.' }], end: 'Closed means ON.' })
    expect(screen.getByText('1 OF 2')).toBeTruthy()
    expect(screen.queryByText('The current flows.')).toBeNull()
    tap('Close the switch')
    expect(screen.getByText('The current flows.')).toBeTruthy()
    tap('Next →')
    // The switch is still closed, which is not what the second instruction wants.
    expect(screen.getByText('Now open it.')).toBeTruthy()
    expect(screen.queryByText('It stops.')).toBeNull()
    tap('Open the switch')
    expect(screen.getByText('It stops.')).toBeTruthy()
    tap('Finish')
    expect(screen.getByText('Closed means ON.')).toBeTruthy()
    tap('↺ Start again')
    expect(screen.getByText('1 OF 2')).toBeTruthy()
    expect(state()).toContain('Switch OFF')
  })

  it('falls back to a bulb for a load it does not know, and is a reader block the app can save', () => {
    card({ load: 'rocket' })
    tap('Close the switch')
    expect(state()).toContain('the bulb lights')
    const block = { id: 'cc1', type: 'circuitlab', load: 'fan', title: 'Fan', lead: '', end: '', asks: [{ q: 'Close it.', want: 'on', yes: '' }], replaces: ['img1'] }
    expect(studyBlocksWriteSchema.safeParse([block]).success).toBe(true)
    expect(studyBlocksWriteSchema.safeParse([{ ...block, load: 'rocket' }]).success).toBe(false)
    expect(isReaderNote([block])).toBe(true)
  })
})
