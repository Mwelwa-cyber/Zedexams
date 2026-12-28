/**
 * A page that cannot load must sort itself out where it can: an old copy of the
 * site moves to the new version, and only a real fault shows the card.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../hooks/usePwaUpdate', () => ({ usePwaUpdate: vi.fn() }))
vi.mock('../../utils/swRecovery', async (original) => ({
  ...(await original()),
  handleChunkLoadFailure: vi.fn(() => 'reload'),
}))

import { usePwaUpdate } from '../../hooks/usePwaUpdate'
import { handleChunkLoadFailure } from '../../utils/swRecovery'
import { isNothingToLose } from '../../utils/nothingToLose'
import ErrorBoundary from './ErrorBoundary'
import UpdatePrompt from './UpdatePrompt'

const reload = vi.fn()
const checkForUpdate = vi.fn(() => Promise.resolve())
const ready = (updateReady) => usePwaUpdate.mockReturnValue({ updateReady, update: reload, dismiss: vi.fn() })
const Broken = ({ message }) => { if (message) throw new TypeError(message); return <p>the page</p> }
const app = (props, message) => (
  <MemoryRouter>
    <UpdatePrompt />
    <ErrorBoundary inline {...props}><Broken message={message} /></ErrorBoundary>
  </MemoryRouter>
)

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve({ update: checkForUpdate }) },
  })
  ready(false)
})
afterEach(() => { delete navigator.serviceWorker; vi.restoreAllMocks() })

describe('ErrorBoundary', () => {
  it('Safari on a file from an old version: reloads, and never shows the card', () => {
    render(app({ resetKey: '/a' }, "'text/html' is not a valid JavaScript MIME type."))
    expect(handleChunkLoadFailure).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent(/loading the latest version/i)
    expect(screen.queryByText(/we hit a snag/i)).toBeNull()
  })

  it('any other crash: looks for a new version and loads it when there is one', async () => {
    const { rerender, unmount } = render(app({ resetKey: '/a' }, 'boom'))
    expect(screen.getByText(/we hit a snag/i)).toBeInTheDocument()
    await vi.waitFor(() => expect(checkForUpdate).toHaveBeenCalledTimes(1))
    expect(reload).not.toHaveBeenCalled()

    ready(true)
    rerender(app({ resetKey: '/a' }, 'boom'))
    expect(reload).toHaveBeenCalledTimes(1)
    unmount()
    expect(isNothingToLose()).toBe(false)
  })

  it('lets go once the person moves to a page that works', () => {
    const { rerender } = render(app({ resetKey: '/a' }, 'boom'))
    expect(isNothingToLose()).toBe(true)
    rerender(app({ resetKey: '/b' }))
    expect(screen.getByText('the page')).toBeInTheDocument()
    expect(isNothingToLose()).toBe(false)
  })

  it('a crash in one part of a page never reloads what is being typed beside it', () => {
    render(app({}, 'boom'))
    expect(isNothingToLose()).toBe(false)
    expect(checkForUpdate).not.toHaveBeenCalled()
  })
})
