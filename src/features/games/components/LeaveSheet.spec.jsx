/**
 * useLeaveSheet: the question closes when there is nothing left to leave.
 *
 * A live race can end while "Leave this race?" is on screen (the other learner
 * finished, or time ran out). The sheet used to go with the race but stay
 * "open", so the next race started with it already covering the questions.
 */
import { describe, it, expect, vi } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { useLeaveSheet } from './LeaveSheet'
import { handleBackPress } from '../../../shared/utils/backHandlerCore.js'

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

  it('staying is the bright button, and Escape or the phone’s Back stays too', async () => {
    const onLeave = vi.fn()
    render(<Race ask onLeave={onLeave} />)
    const exit = screen.getByRole('button', { name: 'Exit' })
    // The phone's Back asks first instead of leaving.
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.getByRole('alertdialog', { name: 'Leave this race?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    fireEvent.click(exit)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onLeave).not.toHaveBeenCalled()

    fireEvent.click(exit)
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it('with nothing to lose, leaves without asking', () => {
    const onLeave = vi.fn()
    render(<Race ask={false} onLeave={onLeave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }))
    expect(onLeave).toHaveBeenCalledTimes(1)
  })
})
