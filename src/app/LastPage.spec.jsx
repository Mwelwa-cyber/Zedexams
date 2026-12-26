import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

const { phone, auth } = vi.hoisted(() => ({ phone: { native: true, plugin: null }, auth: {} }))
vi.mock('../utils/runtime', () => ({
  isNativePlatform: () => phone.native,
  nativePlugin: (name) => (name === 'ZedAppLaunch' ? phone.plugin : null),
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth.now }))

import LastPage from './LastPage'
import { LAST_PAGE_KEY } from './lastPageCore.js'

const learner = { authReady: true, currentUser: { uid: 'u1' }, userProfile: { role: 'learner' } }
const Root = () => (auth.now.currentUser ? <Navigate to={auth.now.userProfile.role === 'teacher' ? '/teacher' : '/dashboard'} replace /> : null)
let go
function Where() {
  go = useNavigate()
  return <p data-testid="where">{useLocation().pathname}</p>
}
const App = () => <BrowserRouter><LastPage /><Where /><Routes><Route path="/" element={<Root />} /><Route path="*" element={null} /></Routes></BrowserRouter>
const where = () => screen.getByTestId('where').textContent
const kept = () => JSON.parse(localStorage.getItem(LAST_PAGE_KEY) || 'null')
const keep = (over) => localStorage.setItem(LAST_PAGE_KEY, JSON.stringify({ path: '/notes/n1', uid: 'u1', at: Date.now() - 60_000, ...over }))
async function start(launch = { plain: true }) {
  phone.plugin = launch && { takeLaunch: vi.fn(async () => launch) }
  window.history.replaceState(null, '', '/')
  render(<App />)
  await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
}

beforeEach(() => { localStorage.clear(); phone.native = true; auth.now = learner })
afterEach(() => vi.restoreAllMocks())

describe('LastPage', () => {
  it('opens the last page again, with Home behind it', async () => {
    keep()
    await start()
    expect(where()).toBe('/notes/n1')
    await act(async () => { window.history.back() })
    await waitFor(() => expect(where()).toBe('/dashboard'))
  })

  it('opens it for a teacher too', async () => {
    auth.now = { ...learner, userProfile: { role: 'teacher' } }
    keep({ path: '/teacher/assessment-papers/p1/edit' })
    await start()
    expect(where()).toBe('/teacher/assessment-papers/p1/edit')
  })

  it.each([
    ['a widget, a reminder or a notification opened the app', { plain: false }, {}],
    ['the app has no way to tell', null, {}],
    ['it was another account', { plain: true }, { uid: 'u2' }],
    ['it was over half an hour ago', { plain: true }, { at: Date.now() - 31 * 60_000 }],
    ['the page may not open by itself', { plain: true }, { path: '/my-subscription' }],
  ])('stays on Home when %s', async (_why, launch, over) => {
    keep(over)
    await start(launch)
    expect(where()).toBe('/dashboard')
    expect(kept()).toBe(null)
  })

  it('does not follow a page kept by an account that has signed out', async () => {
    auth.now = { authReady: true, currentUser: null }
    keep()
    await start()
    expect(where()).toBe('/')
    expect(kept()).toBe(null)
  })

  it('keeps the page being read, forgets it on Home, and takes a changed address when the app is left', async () => {
    await start()
    await act(async () => go('/notes/n2'))
    expect(kept()).toMatchObject({ path: '/notes/n2', uid: 'u1' })
    window.history.replaceState(window.history.state, '', '/notes/n2?page=3')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(kept().path).toBe('/notes/n2?page=3')
    await act(async () => go('/dashboard'))
    expect(kept()).toBe(null)
  })

  it('a page opened again is kept again only once the app is left from it, so a page that breaks the app opens once', async () => {
    keep()
    await start()
    expect(where()).toBe('/notes/n1')
    expect(kept()).toBe(null)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(kept().path).toBe('/notes/n1')
  })

  it('does nothing on the website', async () => {
    phone.native = false
    keep()
    await start()
    expect(where()).toBe('/dashboard')
    expect(kept().path).toBe('/notes/n1')
  })
})
