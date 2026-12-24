/**
 * The phone dock against the real router and the real history object: opening
 * tabs must not pile up, so back from any tab goes Home and then out.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../../hooks/useHideOnScroll', () => ({ default: () => false }))
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 0, setOpen: () => {} }),
}))

import ScrollToTop from '../../../shared/components/ScrollToTop'
import { MobileBottomNav } from './MobileChrome'
import {
  declaredPageParent, readHistoryIdx, resetNavHistory, resetPageParents, resetScrollMemory,
} from '../../../shared/utils/navHistoryCore'

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="where">{pathname + search}</p>
}

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Where />
      <Routes>
        <Route path="/teacher/library" element={<Link to="/teacher/library/doc1">open-doc</Link>} />
        <Route path="*" element={null} />
      </Routes>
      <MobileBottomNav />
    </BrowserRouter>
  )
}

const where = () => screen.getByTestId('where').textContent
const tap = (name) => fireEvent.click(screen.getByRole('link', { name }))
const back = () => act(async () => { window.history.back() })

beforeEach(() => {
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  window.scrollTo = vi.fn()
  resetNavHistory()
  resetScrollMemory()
  resetPageParents()
  window.history.replaceState(null, '', '/teacher')
})

describe('the phone dock and back', () => {
  it('Home, Library, Calendar, then back goes Home', async () => {
    render(<App />)
    const start = readHistoryIdx()
    tap('Library')
    tap('Calendar')
    expect(where()).toBe('/teacher/calendar')
    expect(readHistoryIdx()).toBe(start + 1)
    await back()
    await waitFor(() => expect(where()).toBe('/teacher'))
    expect(readHistoryIdx()).toBe(start)
  })

  it('tapping Home from a tab adds no second Home', async () => {
    render(<App />)
    const start = readHistoryIdx()
    tap('Library')
    tap('Assessments')
    tap('Home')
    await waitFor(() => expect(where()).toBe('/teacher'))
    expect(readHistoryIdx()).toBe(start)
  })

  it('from a page inside a tab, back still returns to that page', async () => {
    render(<App />)
    tap('Library')
    fireEvent.click(screen.getByText('open-doc'))
    tap('Calendar')
    await back()
    await waitFor(() => expect(where()).toBe('/teacher/library/doc1'))
  })

  it('the tab already showing goes to its top and adds nothing', () => {
    render(<App />)
    tap('Library')
    const at = readHistoryIdx()
    window.scrollTo.mockClear()
    tap('Library')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    expect(readHistoryIdx()).toBe(at)
  })

  it('a tab opened with nothing behind it says Home is up', () => {
    window.history.replaceState(null, '', '/teacher/calendar')
    render(<App />)
    expect(declaredPageParent()).toBe('/teacher')
    tap('Home')
    expect(where()).toBe('/teacher')
    expect(declaredPageParent()).toBeNull()
  })
})
