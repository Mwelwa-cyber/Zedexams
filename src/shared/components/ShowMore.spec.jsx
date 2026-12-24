import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import ShowMore, { useShowMore } from './ShowMore'

function List({ rows, filter = '' }) {
  const { shown, more } = useShowMore(rows, 2, filter)
  return <><ul>{shown.map((r) => <li key={r}>{r}</li>)}</ul><ShowMore {...more} /></>
}

it('shows a page at a time and says how many are left', () => {
  render(<List rows={['a', 'b', 'c']} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Show 1 more (1 left)' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  expect(screen.queryByRole('button')).toBeNull()
})

it('starts again from the top when the filter changes', () => {
  const { rerender } = render(<List rows={['a', 'b', 'c']} />)
  fireEvent.click(screen.getByRole('button'))
  rerender(<List rows={['a', 'b', 'c']} filter="x" />)
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
})
