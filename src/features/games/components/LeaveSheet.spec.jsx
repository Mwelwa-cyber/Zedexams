/**
 * useLeaveSheet: the question closes when there is nothing left to leave.
 *
 * A live race can end while "Leave this race?" is on screen (the other learner
 * finished, or time ran out). The sheet used to go with the race but stay
 * "open", so the next race started with it already covering the questions.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useLeaveSheet } from './LeaveSheet'

function Race({ ask, onLeave }) {
  const { requestLeave, sheet } = useLeaveSheet({ ask, onLeave, title: 'Leave this race?' })
  return <><button type="button" onClick={requestLeave}>Exit</button>{sheet}</>
}

describe('useLeaveSheet', () => {
  it('forgets the question once the race it asked about is over', () => {
    const onLeave = vi.fn()
    const { rerender } = render(<Race ask onLeave={onLeave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }))
    expect(screen.getByRole('alertdialog', { name: 'Leave this race?' })).toBeInTheDocument()
    rerender(<Race ask={false} onLeave={onLeave} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    // The next race.
    rerender(<Race ask onLeave={onLeave} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('with nothing to lose, leaves without asking', () => {
    const onLeave = vi.fn()
    render(<Race ask={false} onLeave={onLeave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }))
    expect(onLeave).toHaveBeenCalledTimes(1)
  })
})
