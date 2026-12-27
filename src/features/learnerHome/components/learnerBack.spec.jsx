/**
 * Back behaviour against the REAL router and the real history object.
 *
 * `test:nav-history-core` proves the rules. What it cannot prove is the one
 * thing they all rest on: that React Router's BrowserRouter writes an `idx`
 * into `history.state` and keeps it across replace. If a router upgrade ever
 * drops that, every arrow silently degrades to "replace" — these fail instead.
 */
import { Suspense, lazy, useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom'

vi.mock('../../../hooks/useHideOnScroll', () => ({ default: () => false }))

import ScrollToTop from '../../../shared/components/ScrollToTop'
import LearnerBottomNav from './LearnerBottomNav'
import { useBackTo, useGoUp } from '../../../shared/hooks/useGoBack'
import useBackHandler, { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import BottomSheet from '../../../shared/components/BottomSheet'
import {
  readHistoryIdx, resetNavHistory, resetScrollMemory, declaredPageParent, resetPageParents,
  installPopGuard, resetPopGuards,
} from '../../../shared/utils/navHistoryCore'

function Where() {
  const { pathname } = useLocation()
  return <p data-testid="where">{pathname}</p>
}
function Note() {
  const goUp = useGoUp('/notes')
  return <button type="button" onClick={goUp}>up-to-notes</button>
}
function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Where />
      <Routes>
        <Route path="/dashboard" element={<Link to="/notes/n1">home-card</Link>} />
        <Route
          path="/notes"
          element={(
            <>
              <Link to="/notes/n1">open-note</Link>
              <Link to="/notes?subject=science" replace>filter-notes</Link>
            </>
          )}
        />
        <Route path="/notes/:id" element={<Note />} />
        <Route path="*" element={null} />
      </Routes>
      <LearnerBottomNav homePath="/dashboard" learnerRoutesOpen accountLinks />
    </BrowserRouter>
  )
}

const where = () => screen.getByTestId('where').textContent
const tapTab = (name) => fireEvent.click(screen.getByRole('link', { name }))
async function back() {
  await act(async () => { window.history.back() })
}

beforeEach(() => {
  // jsdom implements no scrolling: stand in a window whose scrollY follows
  // scrollTo, which is all the restore loop needs to settle.
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  window.scrollTo = vi.fn((arg, y) => {
    const top = typeof arg === 'object' ? arg.top : y
    Object.defineProperty(window, 'scrollY', { value: top ?? 0, configurable: true })
  })
  resetNavHistory()
  resetScrollMemory()
  resetPageParents()
  resetPopGuards()
  window.history.replaceState(null, '', '/dashboard')
})

describe('back, against the real router', () => {
  it('the router writes the history index these rules depend on', () => {
    render(<App />)
    const start = readHistoryIdx()
    expect(start).not.toBeNull()
    tapTab('Papers')
    expect(readHistoryIdx()).toBe(start + 1)
  })

  it('the sidebar’s Profile and Settings do not pile up either', async () => {
    render(<App />)
    const start = readHistoryIdx()
    tapTab('Profile')
    tapTab('Settings')
    expect(where()).toBe('/settings')
    expect(readHistoryIdx()).toBe(start + 2)
    tapTab('Settings')
    expect(readHistoryIdx()).toBe(start + 2)
    await act(async () => { tapTab('Profile') })
    await waitFor(() => expect(where()).toBe('/profile'))
    expect(readHistoryIdx()).toBe(start + 1)
    await back()
    await waitFor(() => expect(where()).toBe('/dashboard'))
  })

  it('a tour of every tab leaves one step back to Home', async () => {
    render(<App />)
    const start = readHistoryIdx()
    tapTab('Papers'); tapTab('Study notes'); tapTab('Educational games')
    expect(where()).toBe('/games')
    // Three tabs visited, ONE entry added.
    expect(readHistoryIdx()).toBe(start + 1)
    await back()
    await waitFor(() => expect(where()).toBe('/dashboard'))
    expect(readHistoryIdx()).toBe(start)
  })

  it('a visitor sent to sign in by a tab comes back to the page they were on', async () => {
    window.history.replaceState(null, '', '/papers')
    render(
      <BrowserRouter>
        <Where />
        <LearnerBottomNav homePath="/" learnerRoutesOpen visitor />
      </BrowserRouter>,
    )
    const start = readHistoryIdx()
    tapTab('Study notes')
    expect(where()).toBe('/login')
    expect(window.location.search).toBe('?next=%2Fnotes')
    expect(readHistoryIdx()).toBe(start + 1)
    await back()
    await waitFor(() => expect(where()).toBe('/papers'))
    tapTab('Home')
    expect(where()).toBe('/')
    await back()
    await waitFor(() => expect(where()).toBe('/papers'))
  })

  it('tapping Home from a tab pops back instead of stacking a second Home', async () => {
    render(<App />)
    const start = readHistoryIdx()
    tapTab('Papers'); tapTab('Educational games')
    tapTab('Home')
    await waitFor(() => expect(where()).toBe('/dashboard'))
    expect(readHistoryIdx()).toBe(start)
  })

  it('Notes → note → "‹" pops, so hardware back does not return into the note', async () => {
    render(<App />)
    tapTab('Study notes')
    const atNotes = readHistoryIdx()
    fireEvent.click(screen.getByText('open-note'))
    expect(where()).toBe('/notes/n1')
    fireEvent.click(screen.getByText('up-to-notes'))
    await waitFor(() => expect(where()).toBe('/notes'))
    expect(readHistoryIdx()).toBe(atNotes) // popped, not pushed
    await back()
    await waitFor(() => expect(where()).toBe('/dashboard')) // not the note
  })

  it('Home card → note → "‹ Back to Notes" replaces the note with Notes', async () => {
    render(<App />)
    const start = readHistoryIdx()
    fireEvent.click(screen.getByText('home-card'))
    fireEvent.click(screen.getByText('up-to-notes'))
    await waitFor(() => expect(where()).toBe('/notes'))
    expect(readHistoryIdx()).toBe(start + 1) // took the note's place
    await back()
    await waitFor(() => expect(where()).toBe('/dashboard'))
  })

  it('tapping the tab you are on scrolls to the top and adds no history', () => {
    render(<App />)
    tapTab('Study notes')
    const atNotes = readHistoryIdx()
    const keyBefore = window.history.state?.key
    window.scrollTo(0, 900)
    window.scrollTo.mockClear()
    tapTab('Study notes')
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    expect(where()).toBe('/notes')
    expect(readHistoryIdx()).toBe(atNotes)
    // Not even a replace: the entry is the same one.
    expect(window.history.state?.key).toBe(keyBefore)
  })

  it('with reduced motion asked for, the scroll to top is not animated', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn(() => ({ matches: true }))
    try {
      render(<App />)
      window.scrollTo.mockClear()
      tapTab('Home')
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
    } finally {
      window.matchMedia = original
    }
  })

  it('tapping the active tab on a filtered list returns to the plain tab, in the same entry', async () => {
    render(<App />)
    tapTab('Study notes')
    const atNotes = readHistoryIdx()
    fireEvent.click(screen.getByText('filter-notes'))
    await waitFor(() => expect(window.location.search).toBe('?subject=science'))
    expect(readHistoryIdx()).toBe(atNotes)
    tapTab('Study notes')
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(where()).toBe('/notes')
    expect(readHistoryIdx()).toBe(atNotes)
  })

  it('declares where "up" is for the Android back button: Home for a tab, the arrow\'s parent for a page', () => {
    render(<App />)
    expect(declaredPageParent()).toBeNull() // Home: nowhere up
    tapTab('Papers')
    expect(declaredPageParent()).toBe('/dashboard')
    tapTab('Study notes')
    fireEvent.click(screen.getByText('open-note'))
    expect(declaredPageParent()).toBe('/notes') // the note's own arrow, not the nav
  })

  it('a new page opens at the top; going back restores the saved position', async () => {
    const scrollTo = window.scrollTo
    render(<App />)
    tapTab('Study notes')
    // The learner scrolls the list…
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true })
    fireEvent.scroll(window)
    // …opens a note (new page → top)…
    scrollTo.mockClear()
    fireEvent.click(screen.getByText('open-note'))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
    // …and comes back to where they were.
    scrollTo.mockClear()
    await back()
    await waitFor(() => expect(where()).toBe('/notes'))
    // Inside waitFor: jsdom delivers popstate outside act(), so the path can
    // be on screen a tick before ScrollToTop's effect has run.
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 900, behavior: 'instant' }))
  })
})

// ── useBackTo, and the website's Back ───────────────────────────────────────

const leave = vi.fn()
function Topic() {
  const back = useBackTo('/study-topic')
  return (
    <>
      <LearnerBackButton label={back.label} onClick={back.go} />
      <HomeButton />
      <Link to="/quiz/q1">start-quiz</Link>
    </>
  )
}
function Quiz() {
  const [asking, setAsking] = useState(false)
  useBackHandler(!asking, () => setAsking(true), { web: true })
  useBackClosesPopup(asking)
  const back = useBackTo('/quizzes')
  return (
    <>
      <LearnerBackButton label={back.label} onClick={back.go} />
      <BottomSheet look="learner" open={asking} onClose={() => setAsking(false)} title="Leave this quiz?">
        <button type="button" onClick={() => { leave(); back.go() }}>Leave</button>
      </BottomSheet>
    </>
  )
}
function Site({ pages = null }) {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Where />
      <Routes>
        <Route path="/progress" element={<><Link to="/study-topic?topic=a">weak-topic</Link><Link to="/quiz/q1">start-quiz</Link></>} />
        <Route path="/study-topic" element={<Topic />} />
        <Route path="/quiz/:id" element={<Quiz />} />
        {pages}
        <Route path="*" element={null} />
      </Routes>
    </BrowserRouter>
  )
}

describe('useBackTo: the button goes where it says', () => {
  it('back to the page the learner came from, by its name', async () => {
    window.history.replaceState(null, '', '/progress')
    render(<Site />)
    const start = readHistoryIdx()
    fireEvent.click(screen.getByText('weak-topic'))
    fireEvent.click(screen.getByRole('button', { name: 'Back to My progress' }))
    await waitFor(() => expect(where()).toBe('/progress'))
    expect(readHistoryIdx()).toBe(start) // popped: the same place the phone's Back gives
  })

  it('opened with nothing behind, it names and opens the fallback', async () => {
    window.history.replaceState(null, '', '/study-topic?topic=a')
    render(<Site />)
    const back = screen.getByRole('button', { name: 'Back to topics' })
    expect(declaredPageParent()).toBe('/study-topic')
    fireEvent.click(back)
    await waitFor(() => expect(window.location.search).toBe(''))
  })

  it('two quick taps go back one page, not two', async () => {
    window.history.replaceState(null, '', '/dashboard')
    render(<App />)
    tapTab('Study notes')
    fireEvent.click(screen.getByText('open-note'))
    const up = screen.getByText('up-to-notes')
    fireEvent.click(up); fireEvent.click(up)
    await waitFor(() => expect(where()).toBe('/notes'))
    await act(() => new Promise((done) => { setTimeout(done, 50) }))
    expect(where()).toBe('/notes') // a second step would be Home by now
  })

  it('HomeButton is a real link to Home, and does not add a second Home', async () => {
    render(<Site pages={<Route path="/dashboard" element={<Link to="/study-topic?topic=a">topic</Link>} />} />)
    const start = readHistoryIdx()
    fireEvent.click(screen.getByText('topic'))
    const home = screen.getByRole('link', { name: 'Home' })
    expect(home).toHaveAttribute('href', '/dashboard')
    fireEvent.click(home)
    await waitFor(() => expect(where()).toBe('/dashboard'))
    expect(readHistoryIdx()).toBe(start)
  })
})

describe('the website’s own Back button', () => {
  // main app order: the guard hears a press before the router does.
  const mount = () => {
    window.history.replaceState(null, '', '/progress')
    const remove = installPopGuard()
    const view = render(<Site />)
    fireEvent.click(screen.getByText('start-quiz'))
    return () => { view.unmount(); remove() }
  }

  it('asks before leaving, closes the question on the next press, and never traps', async () => {
    const done = mount()
    leave.mockClear()
    const inQuiz = readHistoryIdx()
    await back()
    const title = { name: 'Leave this quiz?' }
    await screen.findByRole('dialog', title)
    expect(where()).toBe('/quiz/q1')
    expect(readHistoryIdx()).toBe(inQuiz)
    await back()
    await waitFor(() => expect(screen.queryByRole('dialog', title)).toBeNull())
    expect(where()).toBe('/quiz/q1')
    await back()
    await screen.findByRole('dialog', title)
    fireEvent.click(screen.getByText('Leave'))
    await waitFor(() => expect(where()).toBe('/progress'))
    expect(leave).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', title)).toBeNull()
    done()
  })

  it('a page that asks for nothing keeps the browser’s Back exactly as it was', async () => {
    window.history.replaceState(null, '', '/progress')
    const remove = installPopGuard()
    const { unmount } = render(<Site />)
    fireEvent.click(screen.getByText('weak-topic'))
    await back()
    await waitFor(() => expect(where()).toBe('/progress'))
    unmount(); remove()
  })
})

describe('a pop-up on the first page of a visit', () => {
  // A quiz already asks "Leave this quiz?" when its Report window opens.
  it('Back closes it over a page that asks before leaving, each time', async () => {
    const leave = vi.fn()
    function Busy() {
      const [open, setOpen] = useState(false)
      useBackHandler(!open, leave, { web: true })
      useBackHandler(true, leave, { web: true })
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>open</button>
          {open && <Popup title="Report" onClose={() => setOpen(false)} />}
        </>
      )
    }
    window.history.replaceState({ outside: true }, '', '/outside')
    window.history.pushState(null, '', '/daily')
    const remove = installPopGuard()
    const view = render(<BrowserRouter><Busy /></BrowserRouter>)
    for (let i = 0; i < 2; i += 1) {
      fireEvent.click(screen.getByText('open'))
      await screen.findByRole('dialog', { name: 'Report' })
      await settle()
      await press()
      gone('Report')
      expect(window.location.pathname).toBe('/daily')
    }
    expect(leave).not.toHaveBeenCalled()
    expect(readHistoryIdx()).toBe(0)
    view.unmount()
    remove()
  })

  function Popup({ title, onClose, children }) {
    useBackClosesPopup(true)
    return <BottomSheet open onClose={onClose} title={title}>{children}</BottomSheet>
  }
  function Landing() {
    const [open, setOpen] = useState(null)
    const { pathname, key } = useLocation()
    return (
      <>
        <p data-testid="where">{pathname}</p>
        <p data-testid="key">{key}</p>
        <button type="button" onClick={() => setOpen('first')}>open</button>
        {open === 'first' && (
          <Popup title="First" onClose={() => setOpen(null)}>
            <Link to="/terms" onClick={() => setOpen(null)}>terms</Link>
            <button type="button" onClick={() => setOpen('second')}>next-popup</button>
          </Popup>
        )}
        {open === 'second' && <Popup title="Second" onClose={() => setOpen(null)} />}
      </>
    )
  }
  const mount = () => {
    // A tab opened on this page: an address outside the site is behind it.
    window.history.replaceState({ outside: true }, '', '/outside')
    window.history.pushState(null, '', '/grade-7')
    const remove = installPopGuard()
    const view = render(<BrowserRouter><Landing /></BrowserRouter>)
    return () => { view.unmount(); remove() }
  }
  const settle = () => act(() => new Promise((done) => { setTimeout(done, 60) }))
  const press = async () => { act(() => { window.history.back() }); await settle() }
  const gone = (name) => expect(screen.queryByRole('dialog', { name })).toBeNull()

  it('Back closes it and stays, and the next Back leaves as before', async () => {
    const done = mount()
    const key = screen.getByTestId('key').textContent
    fireEvent.click(screen.getByText('open'))
    await screen.findByRole('dialog', { name: 'First' })
    await press()
    gone('First')
    expect(window.location.pathname).toBe('/grade-7')
    expect(readHistoryIdx()).toBe(0)
    expect(screen.getByTestId('key').textContent).toBe(key) // the router saw nothing
    await press()
    expect(window.location.pathname).toBe('/outside')
    done()
  })

  it('closing it with Escape or the X leaves nothing behind', async () => {
    const done = mount()
    fireEvent.click(screen.getByText('open'))
    await screen.findByRole('dialog', { name: 'First' })
    expect(readHistoryIdx()).toBe(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    await settle()
    gone('First')
    expect(readHistoryIdx()).toBe(0)
    done()
  })

  it('a link inside it opens, and one Back returns to the page', async () => {
    const done = mount()
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(await screen.findByText('terms'))
    await settle()
    expect(screen.getByTestId('where').textContent).toBe('/terms')
    await press()
    expect(screen.getByTestId('where').textContent).toBe('/grade-7')
    expect(readHistoryIdx()).toBe(0)
    done()
  })

  it('a second pop-up straight after the first is closed by Back too', async () => {
    const done = mount()
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(await screen.findByText('next-popup'))
    await settle()
    gone('First')
    await press()
    gone('Second')
    expect(window.location.pathname).toBe('/grade-7')
    expect(readHistoryIdx()).toBe(0)
    done()
  })
})

// ── The menu answers a tap at once ──────────────────────────────────────────

describe('the bottom menu', () => {
  const tabs = () => Object.fromEntries(screen.getAllByRole('link').map((a) => [a.getAttribute('aria-label'), a.className]))
  const Never = lazy(() => new Promise(() => {}))
  const Menu = ({ path, ...bar }) => {
    window.history.replaceState(null, '', path)
    return (
      <BrowserRouter>
        <Suspense fallback={<p>outline</p>}>
          <Routes>
            <Route path="/papers" element={<Never />} />
            <Route path="*" element={<p>page</p>} />
          </Routes>
        </Suspense>
        <LearnerBottomNav homePath="/dashboard" learnerRoutesOpen {...bar} />
      </BrowserRouter>
    )
  }

  it('lights the tapped tab while its page is still loading', () => {
    render(<Menu path="/dashboard" />)
    expect(tabs().Home).toContain('is-active')
    fireEvent.click(screen.getByRole('link', { name: 'Papers' }))
    expect(tabs().Papers).toContain('is-active')
    expect(tabs().Home).not.toContain('is-active')
  })

  it('an inner page lights the tab it belongs to, without claiming to be it', () => {
    render(<Menu path="/study-plan" />)
    expect(tabs()['My progress']).toContain('is-owner')
    expect(tabs()['My progress']).not.toContain('is-active')
    expect(screen.getByRole('link', { name: 'My progress' })).not.toHaveAttribute('aria-current')
    expect(Object.values(tabs()).filter((c) => /is-(owner|active)/.test(c))).toHaveLength(1)
  })

  it('a teacher on the exam timetable sees Papers lit, and never Home for a page inside it', () => {
    const { unmount } = render(<Menu path="/timetable" homePath="/teacher" learnerRoutesOpen={false} />)
    expect(tabs().Papers).toContain('is-owner')
    unmount()
    render(<Menu path="/school-calendar" homePath="/teacher" learnerRoutesOpen={false} />)
    expect(Object.values(tabs()).join(' ')).not.toMatch(/is-(owner|active)/)
  })
})
