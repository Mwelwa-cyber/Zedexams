/** "Read without data" on a book's page: shown only when the reader may save, and says what each unit is doing. Made-up book. */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SaveUnits from './SaveUnits'

const unit = (n, from, to) => ({ n, title: `Example ${n}`, topic: 1, from, to })
const book = { id: 'made-up', title: 'An example book', pages: 40, whole: true, units: [unit(1, 3, 14), unit(2, 15, 25)] }
const units = (over = {}) => ({ can: true, saved: [], busy: null, said: { n: 0, text: '', bad: false }, save: vi.fn(), cancel: vi.fn(), remove: vi.fn(), ...over })

describe('Read without data', () => {
  it('is not there for a reader who may not save', () => {
    const { container } = render(<SaveUnits book={book} units={units({ can: false })} />)
    expect(container.textContent).toBe('')
  })

  it('saves a unit, and says it goes when the plan ends', () => {
    const u = units()
    render(<SaveUnits book={book} units={u} />)
    expect(screen.getByText(/Saved units go when your plan ends or you sign out/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save Unit 2: Example 2 on this phone' }))
    expect(u.save).toHaveBeenCalledWith(book.units[1])
  })

  it('shows the pages as they come, with a way to stop, and no other save meanwhile', () => {
    const u = units({ busy: { n: 1, done: 4, total: 14 } })
    render(<SaveUnits book={book} units={u} />)
    expect(screen.getByRole('status')).toHaveTextContent('Saving page 5 of 14')
    expect(screen.getByRole('button', { name: 'Save Unit 2: Example 2 on this phone' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(u.cancel).toHaveBeenCalled()
  })

  it('offers to remove a saved unit, and says when the phone is full', () => {
    const u = units({ saved: [1], said: { n: 2, text: 'Your phone is full.', bad: true } })
    render(<SaveUnits book={book} units={u} />)
    expect(screen.getByText('1 saved')).toBeTruthy()
    expect(screen.getByRole('alert')).toHaveTextContent('Your phone is full.')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Unit 1: Example 1 from this phone' }))
    expect(u.remove).toHaveBeenCalledWith(book.units[0])
  })
})
