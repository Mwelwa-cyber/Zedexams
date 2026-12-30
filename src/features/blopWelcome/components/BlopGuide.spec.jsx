/** Blop on the real pages: when it asks, where it stands, and how it is switched off. */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const account = vi.hoisted(() => ({ profile: null }))
const spoken = vi.hoisted(() => [])
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: account.profile }) }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/hooks/useConsentAnswered', () => ({ default: () => true }))
vi.mock('./BlopFigure', () => ({ default: () => <span data-testid="blop" />, leaveFrom: () => {} }))
vi.mock('../lib/helloName.js', async (real) => ({ ...(await real()), askForHello: vi.fn() }))
vi.mock('../lib/blopVoice.js', () => ({
  getVoice: async () => ({ say: (words, { ended }) => { spoken.push(words); setTimeout(ended, 2000) } }),
  hushVoice: () => {},
}))

import BlopGuide from './BlopGuide'
import { forgetBlop, isBlopOn, setBlopOn, setFirstTopic, useBlopGreets } from '../lib/blopState.js'
import { FIRST_QUIZ } from '../../../shared/utils/firstQuiz'

const Greeting = () => (useBlopGreets() ? <i data-testid="beside-greeting" /> : null)
function Home() {
  const go = useNavigate()
  return (
    <div className="lhx">
      <Greeting />
      <div className="zs-continue">card</div>
      <button type="button" data-tool="quiz">quiz</button>
      <nav className="lhx-nav"><a data-tab="notes" href="#n">Notes</a><a data-tab="papers" href="#p">Papers</a></nav>
      <button type="button" onClick={() => go('/papers')}>to papers</button>
    </div>
  )
}
const show = (at = '/dashboard') => render(
  <MemoryRouter initialEntries={[at]}>
    <Routes>
      <Route path="/dashboard" element={<Home />} />
      <Route path="/notes/n1" element={<p>THE NOTE</p>} />
      <Route path="*" element={<p>PAGE</p>} />
    </Routes>
    <BlopGuide />
  </MemoryRouter>,
)
const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const press = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await pass(10) }
const corner = () => screen.queryByRole('button', { name: 'Blop. Tap for help' })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem('zedexams:first-quiz:u1', FIRST_QUIZ.DONE)
  forgetBlop()
  spoken.length = 0
  account.profile = { id: 'u1', role: 'learner', createdAt: new Date().toISOString() }
  window.scrollTo = vi.fn()
})
afterEach(() => { vi.useRealTimers() })

describe('BlopGuide', () => {
  it('asks a new learner once, shows four places by itself and ends on the first topic', async () => {
    setFirstTopic('/notes/n1')
    show()
    expect(screen.getByTestId('beside-greeting')).toBeInTheDocument()
    await pass(1400)
    expect(screen.queryByTestId('beside-greeting')).toBeNull()
    expect(spoken.at(-1)).toMatch(/Shall I show you around/)
    await press('Yes, show me')
    for (const words of [/^Look here first/, /^Want to practise/, /^Tap Notes/, /^Tap Papers/]) {
      expect(spoken.at(-1)).toMatch(words)
      await pass(2800)
    }
    await press('Start my first topic')
    expect(screen.getByText('THE NOTE')).toBeInTheDocument()
    expect(screen.queryByTestId('blop')).toBeNull()
  })

  it('does not ask again after "Not now", and waits in the corner', async () => {
    const first = show()
    await pass(1400)
    await press('Not now')
    await pass(3000)
    expect(corner()).toBeInTheDocument()
    first.unmount()
    show()
    await pass(3000)
    expect(corner()).toBeInTheDocument()
    expect(screen.queryByText('Not now')).toBeNull()
  })

  it('stops at once with Skip and with Escape', async () => {
    show()
    await pass(1400)
    await press('Yes, show me')
    await press('Skip')
    expect(spoken.at(-1)).toMatch(/^Okay! I’ll be right here/)
    await pass(3000)
    fireEvent.click(corner())
    await pass(10)
    await press('Show me around again')
    fireEvent.keyDown(document, { key: 'Escape' })
    await pass(3000)
    expect(corner()).toBeInTheDocument()
  })

  it('stops talking when another page opens', async () => {
    show()
    await pass(1400)
    fireEvent.click(screen.getByText('to papers'))
    await pass(10)
    expect(screen.queryByText('Yes, show me')).toBeNull()
  })

  it('does not ask a learner who joined long ago, and stands nowhere on a page that is read', async () => {
    account.profile = { id: 'u1', role: 'learner', createdAt: '2025-01-01T00:00:00Z' }
    localStorage.removeItem('zedexams:first-quiz:u1')
    const home = show()
    await pass(3000)
    expect(spoken).toEqual([])
    expect(corner()).toBeInTheDocument()
    home.unmount()
    show('/notes/n1')
    await pass(3000)
    expect(corner()).toBeNull()
  })

  it('is gone once switched off, and says it is back', async () => {
    show()
    await pass(1400)
    await press('Not now')
    await pass(3000)
    fireEvent.click(corner())
    await pass(10)
    await press('Switch Blop off')
    await pass(3000)
    expect(isBlopOn()).toBe(false)
    expect(corner()).toBeNull()
    act(() => setBlopOn(true))
    await pass(10)
    expect(spoken.at(-1)).toMatch(/^I’m back/)
  })
})
