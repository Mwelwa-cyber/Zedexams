/** A tapped link to zedexams.com in the Android app. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

const h = vi.hoisted(() => ({ auth: {}, link: null, listeners: 0, retained: null, browser: [], noBrowser: false }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => h.auth }))
vi.mock('../utils/runtime', () => ({
  SITE_ORIGIN: 'https://zedexams.com',
  isNativePlatform: () => true,
  nativePlugin: (name) => ({
    App: {
      addListener: async (event, fn) => {
        if (event !== 'appUrlOpen') return { remove() {} }
        h.listeners += 1
        h.link = fn
        // Capacitor hands the link that started the app to the first listener.
        if (h.retained) { const url = h.retained; h.retained = null; fn({ url }) }
        return { remove() { h.link = null } }
      },
    },
    ZedAppLaunch: {
      openInBrowser: async ({ url }) => {
        if (h.noBrowser) throw new Error('No browser on this phone')
        h.browser.push(url)
      },
    },
  }[name] || null),
}))

import NotificationLinkListener from './NotificationLinkListener'
import NewerPageNote from '../shared/components/NewerPageNote'
import { useActivity } from '../services/entitlements/activity'
import useBackHandler from '../shared/hooks/useBackHandler'
import { setPopGuard } from '../shared/utils/navHistoryCore'

const learner = { currentUser: { uid: 'u1' }, userProfile: { role: 'learner' }, loading: false, authReady: true }
const teacher = { ...learner, userProfile: { role: 'teacher' } }
const signedOut = { currentUser: null, userProfile: null, loading: false, authReady: true }
const starting = { currentUser: null, userProfile: null, loading: true, authReady: false }
let back
function Where() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  back = () => navigate(-1)
  return <p data-testid="at">{pathname}{search}</p>
}
const Exam = () => { useActivity('exam_active'); return null }
const Quiz = () => { useBackHandler(true, () => {}, { web: true }); return null }
const Home = () => <Navigate to={h.auth.userProfile?.role === 'teacher' ? '/teacher' : '/dashboard'} replace />
const app = (start) => (
  <MemoryRouter initialEntries={[start]}>
    <NotificationLinkListener />
    <Where />
    <Routes>
      <Route path="/" element={h.auth.currentUser ? <Home /> : null} />
      <Route path="/exam" element={<Exam />} />
      <Route path="/quiz/q1" element={<Quiz />} />
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>
)
const at = () => screen.getByTestId('at').textContent
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
async function open(start) {
  const view = render(app(start))
  await waitFor(() => expect(h.listeners).toBe(1))
  await settle()
  return view
}
const tap = (url) => act(async () => { h.link({ url }) })

beforeEach(() => { Object.assign(h, { auth: learner, link: null, listeners: 0, retained: null, browser: [], noBrowser: false }) })
afterEach(() => vi.restoreAllMocks())

describe('a tapped link to our website', () => {
  it('that started the app waits for sign-in, then opens with Home behind it', async () => {
    h.auth = starting
    h.retained = 'https://zedexams.com/papers/p1?from=wa'
    const { rerender } = await open('/')
    expect(at()).toBe('/')
    h.auth = learner
    rerender(app('/'))
    await waitFor(() => expect(at()).toBe('/papers/p1?from=wa'))
    await act(async () => back())
    expect(at()).toBe('/dashboard')
  })

  it('opens with nobody signed in: the page itself asks for that where it must', async () => {
    h.auth = signedOut
    h.retained = 'https://zedexams.com/share/tok1'
    await open('/')
    expect(at()).toBe('/share/tok1')
  })

  it.each([[learner, '/dashboard'], [teacher, '/teacher']])('the front page is their own Home', async (who, home) => {
    h.auth = who
    await open('/games')
    await tap('https://zedexams.com')
    expect(at()).toBe(home)
  })

  it('opens over the page that is up, and the same page once', async () => {
    await open('/notes')
    await tap('https://zedexams.com/daily')
    expect(at()).toBe('/daily')
    await tap('https://zedexams.com/daily')
    await act(async () => back())
    expect(at()).toBe('/notes')
  })

  it.each([['an exam', '/exam'], ['a quiz', '/quiz/q1'], ['joining', '/register']])('asks in the middle of %s', async (_what, page) => {
    if (page === '/register') h.auth = signedOut
    await open(page)
    await tap('https://zedexams.com/papers')
    expect(at()).toBe(page)
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(at()).toBe(page)
    await tap('https://zedexams.com/papers')
    fireEvent.click(screen.getByRole('button', { name: 'Open the page' }))
    expect(at()).toBe('/papers')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('asks while a window is open on the page', async () => {
    await open('/notes')
    const sheet = document.body.appendChild(document.createElement('div'))
    sheet.setAttribute('aria-modal', 'true')
    await tap('https://zedexams.com/papers')
    expect(at()).toBe('/notes')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Open the new page now?')
    sheet.remove()
  })

  it('asks while the page holds unsaved work', async () => {
    await open('/teacher/lesson-plans/new')
    const saved = setPopGuard(() => {}, 0)
    await tap('https://zedexams.com/papers')
    expect(at()).toBe('/teacher/lesson-plans/new')
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
    saved()
    await tap('https://zedexams.com/papers')
    expect(at()).toBe('/papers')
  })

  it('is dropped for a Google account that has not joined yet', async () => {
    h.auth = { ...learner, userProfile: null }
    h.retained = 'https://zedexams.com/daily'
    const { rerender } = await open('/register')
    h.auth = learner
    rerender(app('/register'))
    await settle()
    expect(at()).toBe('/register')
  })

  it('a file of the website goes to the browser, another site nowhere', async () => {
    await open('/notes')
    await tap('https://zedexams.com/notes/map.png')
    await tap('https://zedexams.com.evil.com/x')
    await tap(undefined)
    expect(h.browser).toEqual(['https://zedexams.com/notes/map.png'])
    expect(at()).toBe('/notes')
  })
})

describe('a page the installed app does not know', () => {
  const note = () => render(<MemoryRouter initialEntries={['/games/new?a=1']}><NewerPageNote /></MemoryRouter>)

  it('opens in the browser', async () => {
    note()
    fireEvent.click(screen.getByRole('button', { name: 'Open it in the browser' }))
    await waitFor(() => expect(h.browser).toEqual(['https://zedexams.com/games/new?a=1']))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when no browser opens', async () => {
    h.noBrowser = true
    note()
    fireEvent.click(screen.getByRole('button', { name: 'Open it in the browser' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Update ZedExams on Google Play')
  })
})
