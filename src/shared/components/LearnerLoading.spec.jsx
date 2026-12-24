/** The one waiting shape and the one page top on learner pages. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import LearnerLoading from './LearnerLoading'
import LearnerPageTop from './LearnerPageTop'

describe('LearnerLoading', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const wait = (ms) => act(() => vi.advanceTimersByTime(ms))

  it('says what is loading, then says it is slow, and Try again starts over', () => {
    const retry = vi.fn()
    render(<LearnerLoading shape="list" label="Loading papers…" onRetry={retry} />)
    expect(screen.queryByRole('status')).toBeNull()
    wait(250)
    expect(screen.getByRole('status')).toHaveTextContent('Loading papers…')
    expect(screen.queryByRole('button')).toBeNull()
    wait(6000)
    expect(screen.getByRole('status')).toHaveTextContent(/Still loading/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Loading papers…')
    wait(6000)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('offers no Try again where nothing can be tried again', () => {
    render(<LearnerLoading />)
    wait(7000)
    expect(screen.getByRole('status')).toHaveTextContent(/Still loading/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it.each(['cards', 'list', 'board', 'unknown'])('draws the %s shape', (shape) => {
    const { container } = render(<LearnerLoading shape={shape} />)
    wait(250)
    expect(container.querySelectorAll('.lhx-skel').length).toBeGreaterThan(2)
  })
})

describe('LearnerPageTop', () => {
  it('puts a named Back above one page title', () => {
    const go = vi.fn()
    render(<LearnerPageTop back={{ label: 'Back to Games', go }} title="Spelling Bee" sub="Ten words." action={<a href="/x">Cog</a>} />)
    fireEvent.click(screen.getByRole('button', { name: 'Back to Games' }))
    expect(go).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Spelling Bee' })).toHaveClass('lhx-page-title')
    expect(screen.getByRole('link', { name: 'Cog' })).toBeInTheDocument()
  })

  it('has no Back on a tab page', () => {
    render(<LearnerPageTop title="Papers" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
