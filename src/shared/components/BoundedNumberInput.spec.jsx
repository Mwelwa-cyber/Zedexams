import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BoundedNumberInput from './BoundedNumberInput'

function Harness({ start = 40, min = 5, max = 180, onCommit = () => {} }) {
  const [value, setValue] = useState(start)
  return (
    <BoundedNumberInput aria-label="n" min={min} max={max} value={value}
      onCommit={(n) => { setValue(n); onCommit(n) }} />
  )
}

describe('BoundedNumberInput', () => {
  it('can be cleared and typed in, and commits once', async () => {
    const onCommit = vi.fn()
    render(<Harness onCommit={onCommit} />)
    const box = screen.getByLabelText('n')
    await userEvent.clear(box)
    expect(box).toHaveValue(null)
    await userEvent.type(box, '35')
    expect(box).toHaveValue(35)
    expect(onCommit).not.toHaveBeenCalled()
    await userEvent.tab()
    expect(onCommit.mock.calls).toEqual([[35]])
  })

  it('applies the limits on leaving, and an empty box goes back', async () => {
    render(<Harness start={7} min={1} max={14} />)
    const box = screen.getByLabelText('n')
    await userEvent.clear(box)
    await userEvent.type(box, '18{Enter}')
    expect(box).toHaveValue(14)
    await userEvent.clear(box)
    await userEvent.tab()
    expect(box).toHaveValue(14)
  })

  it('keeps what was typed when the box is taken away', async () => {
    const onCommit = vi.fn()
    const { unmount } = render(<BoundedNumberInput aria-label="n" min={1} max={14} value={7} onCommit={onCommit} />)
    await userEvent.clear(screen.getByLabelText('n'))
    await userEvent.type(screen.getByLabelText('n'), '8')
    unmount()
    expect(onCommit).toHaveBeenCalledWith(8)
  })
})
