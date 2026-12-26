/**
 * Android back with NO history behind the page, against the real router and
 * the real back registry. (That the real bottom nav declares Home for the
 * other tabs is pinned in learnerHome's learnerBack.spec.jsx — a spec here
 * may not reach into a feature's components.) Driven through
 * handleBackPress() — the call nativeShell's Capacitor listener makes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom'

const { minimizeApp, toastInfo } = vi.hoisted(() => ({
  minimizeApp: vi.fn(() => Promise.resolve()),
  toastInfo: vi.fn(),
}))
vi.mock('@capacitor/app', () => ({ App: { minimizeApp } }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ authReady: true, currentUser: null }) }))
vi.mock('../shared/components/Toast', () => ({ useToast: () => ({ info: toastInfo }) }))

import NativeBackFallback from './NativeBackFallback'
import useBackHandler from '../shared/hooks/useBackHandler'
import { useGoUp } from '../shared/hooks/useGoBack'
import { handleBackPress, __resetBackHandlers } from '../shared/utils/backHandlerCore'
import {
  EXIT_CONFIRM_WINDOW_MS, readHistoryIdx, resetNavHistory, resetPageParents,
} from '../shared/utils/navHistoryCore'

function Where() {
  const { pathname } = useLocation()
  return <p data-testid="where">{pathname}</p>
}
function Note() {
  useGoUp('/notes')
  return <p>a note</p>
}
function NotesTab() {
  useGoUp('/dashboard')
  return <p>notes list</p>
}
function Quiz() {
  useBackHandler(true, () => { document.title = 'asked-to-leave' })
  return <p>a quiz</p>
}
function App() {
  return (
    <BrowserRouter>
      <NativeBackFallback />
      <Where />
      <Routes>
        <Route path="/dashboard" element={<Link to="/notes/n1">home-card</Link>} />
        <Route path="/notes" element={<NotesTab />} />
        <Route path="/notes/:id" element={<Note />} />
        <Route path="/quiz" element={<Quiz />} />
        <Route path="*" element={null} />
      </Routes>
    </BrowserRouter>
  )
}

const where = () => screen.getByTestId('where').textContent
async function pressBack() {
  let handled
  await act(async () => { handled = handleBackPress() })
  return handled
}
function open(path) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

beforeEach(() => {
  vi.useRealTimers()
  minimizeApp.mockClear()
  toastInfo.mockClear()
  document.title = ''
  __resetBackHandlers()
  resetNavHistory()
  resetPageParents()
})

describe('Android back with nothing behind the page', () => {
  it('a note opened cold goes to Notes, then Home, and only then asks before leaving', async () => {
    open('/notes/n1')
    expect(readHistoryIdx()).toBe(0)

    expect(await pressBack()).toBe(true)
    expect(where()).toBe('/notes')
    expect(readHistoryIdx()).toBe(0) // replaced, not pushed: nothing to loop back into

    expect(await pressBack()).toBe(true) // Notes says Home is up
    expect(where()).toBe('/dashboard')

    expect(await pressBack()).toBe(true)
    expect(where()).toBe('/dashboard')
    expect(toastInfo).toHaveBeenCalledWith('Press back again to exit', { duration: EXIT_CONFIRM_WINDOW_MS })
    expect(minimizeApp).not.toHaveBeenCalled()

    expect(await pressBack()).toBe(true)
    expect(minimizeApp).toHaveBeenCalledTimes(1)
  })

  it('a second press that comes too late only warns again', async () => {
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1_000)
    open('/dashboard')
    await pressBack()
    now.mockReturnValue(1_000 + EXIT_CONFIRM_WINDOW_MS + 1)
    await pressBack()
    expect(toastInfo).toHaveBeenCalledTimes(2)
    expect(minimizeApp).not.toHaveBeenCalled()
    now.mockRestore()
  })

  it('with history behind the page it declines, so the shell steps back as before', async () => {
    open('/dashboard')
    fireEvent.click(screen.getByRole('link', { name: 'home-card' }))
    expect(where()).toBe('/notes/n1')
    expect(readHistoryIdx()).toBeGreaterThan(0)
    expect(await pressBack()).toBe(false)
    expect(where()).toBe('/notes/n1')
    expect(toastInfo).not.toHaveBeenCalled()
  })

  it('a page with its own back handler is asked first', async () => {
    open('/quiz')
    expect(await pressBack()).toBe(true)
    expect(document.title).toBe('asked-to-leave')
    expect(toastInfo).not.toHaveBeenCalled()
    expect(minimizeApp).not.toHaveBeenCalled()
  })
})
