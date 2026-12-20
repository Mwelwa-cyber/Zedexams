/**
 * Back behaviour against the REAL router and the real history object.
 *
 * `test:nav-history-core` proves the rules. What it cannot prove is the one
 * thing they all rest on: that React Router's BrowserRouter writes an `idx`
 * into `history.state` and keeps it across replace. If a router upgrade ever
 * drops that, every arrow silently degrades to "replace" — these fail instead.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom'

vi.mock('../../../hooks/useHideOnScroll', () => ({ default: () => false }))

import ScrollToTop from '../../../shared/components/ScrollToTop'
import LearnerBottomNav from './LearnerBottomNav'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import {
  readHistoryIdx, resetNavHistory, resetScrollMemory, declaredPageParent, resetPageParents,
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
      <LearnerBottomNav homePath="/dashboard" learnerRoutesOpen />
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
