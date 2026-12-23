/** The table size grid can be used without a mouse. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import TableModal from './TableModal.jsx'

async function setup() {
  const insertTable = vi.fn()
  const chain = { focus: () => chain, insertTable: (o) => { insertTable(o); return chain }, run: () => true }
  const onClose = vi.fn()
  render(<TableModal editor={{ chain: () => chain }} onClose={onClose} />)
  // Focus moves into the dialog one frame after it opens.
  await waitFor(() => expect(screen.getByRole('button', { name: '1 rows by 1 columns' })).toHaveFocus())
  return { insertTable, onClose }
}

describe('TableModal keyboard use', () => {
  it('arrow keys pick a size and pressing the cell inserts it', async () => {
    const { insertTable, onClose } = await setup()
    const first = screen.getByRole('button', { name: '1 rows by 1 columns' })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' })
    const cell = screen.getByRole('button', { name: '2 rows by 2 columns' })
    expect(cell).toHaveFocus()
    expect(cell).toHaveAttribute('tabindex', '0')
    expect(first).toHaveAttribute('tabindex', '-1')

    fireEvent.click(cell)
    expect(insertTable).toHaveBeenCalledWith({ rows: 2, cols: 2, withHeaderRow: true })
    expect(onClose).toHaveBeenCalled()
  })

  it('stops at the edges, and Escape closes', async () => {
    const { onClose } = await setup()
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' })
    expect(screen.getByRole('button', { name: '1 rows by 1 columns' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
