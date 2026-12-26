/** The learner page's loading outline: words, but never a flash on a quick tab. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import PageOutline from './PageOutline'

describe('PageOutline', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('shows nothing when the page arrives quickly', () => {
    const { container } = render(<PageOutline />)
    act(() => vi.advanceTimersByTime(199))
    expect(container.querySelector(':not([hidden])')).toBeNull()
  })

  it('says it is loading, with the shape of the page, when it does not', () => {
    const { container } = render(<PageOutline />)
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(container.querySelectorAll('.lhx-skel').length).toBeGreaterThan(1)
  })
})
