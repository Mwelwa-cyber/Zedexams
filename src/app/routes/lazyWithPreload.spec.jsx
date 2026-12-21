import { describe, it, expect, vi } from 'vitest'
import { Suspense } from 'react'
import { render, screen } from '@testing-library/react'
import lazyWithPreload, { preloadOf } from './lazyWithPreload'

function Page() {
  return <p>page body</p>
}

describe('lazyWithPreload', () => {
  it('downloads once: a preload is shared with the render that follows', async () => {
    const factory = vi.fn(() => Promise.resolve({ default: Page }))
    const Lazy = lazyWithPreload(factory)
    Lazy.preload()
    Lazy.preload()
    render(<Suspense fallback={<p>waiting</p>}><Lazy /></Suspense>)
    expect(await screen.findByText('page body')).toBeInTheDocument()
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('a failed preload is silent and the real render tries again', async () => {
    const factory = vi.fn()
      .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      .mockImplementation(() => Promise.resolve({ default: Page }))
    const Lazy = lazyWithPreload(factory)
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    Lazy.preload()
    await new Promise((r) => setTimeout(r, 0))
    render(<Suspense fallback={<p>waiting</p>}><Lazy /></Suspense>)
    expect(await screen.findByText('page body')).toBeInTheDocument()
    expect(factory).toHaveBeenCalledTimes(2)
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('renders in the first pass, with no fallback, once a preload has finished', async () => {
    // The home page relies on this: main.jsx waits for the preload, and React's
    // first commit must then be the page itself, never the Suspense fallback,
    // or the prerendered copy is wiped off the screen for a frame or more.
    const factory = vi.fn(() => Promise.resolve({ default: Page }))
    const Lazy = lazyWithPreload(factory)
    await Lazy.preload()
    render(<Suspense fallback={<p>waiting</p>}><Lazy /></Suspense>)
    expect(screen.getByText('page body')).toBeInTheDocument()
    expect(screen.queryByText('waiting')).toBeNull()
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('preload never rejects, so it can be awaited without a catch', async () => {
    const Lazy = lazyWithPreload(() => Promise.reject(new Error('offline')))
    await expect(Lazy.preload()).resolves.toBeUndefined()
  })
})

describe('preloadOf', () => {
  it('finds the lazy page through single-child wrappers like StudioGate', () => {
    const Lazy = lazyWithPreload(() => Promise.resolve({ default: Page }))
    function Gate({ children }) { return children }
    expect(preloadOf(<Lazy />)).toBe(Lazy.preload)
    expect(preloadOf(<Gate><Lazy /></Gate>)).toBe(Lazy.preload)
    expect(preloadOf(<Gate><Gate><Lazy /></Gate></Gate>)).toBe(Lazy.preload)
  })

  it('returns null when there is nothing lazy to warm', () => {
    function Gate({ children }) { return children }
    expect(preloadOf(<Page />)).toBeNull()
    expect(preloadOf(<Gate><Page /><Page /></Gate>)).toBeNull()
    expect(preloadOf(null)).toBeNull()
    expect(preloadOf('text')).toBeNull()
  })
})
