import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render as rtlRender, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ severity: 'info', showUntil: undefined }))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: { role: 'learner' } }) }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  onSnapshot: (_q, next) => {
    next({ docs: [{ id: 'a', data: () => ({ title: 'New papers', body: 'Open Past papers.', severity: h.severity, showUntil: h.showUntil }) }] })
    return () => {}
  },
}))

import AnnouncementBanner from './AnnouncementBanner'

const render = (ui, path = '/dashboard') => rtlRender(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>)

function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+/g).map(Number).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

describe('AnnouncementBanner', () => {
  // The Android app starts with an empty sessionStorage every time it opens.
  it('a closed notice stays closed when the app is opened again', () => {
    const { unmount } = render(<AnnouncementBanner />)
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByText('New papers')).toBeNull()
    unmount()
    sessionStorage.clear()
    render(<AnnouncementBanner />)
    expect(screen.queryByText('New papers')).toBeNull()
  })

  // The bar keeps its pale colour at night, so its words may not follow the theme.
  it.each(['info', 'warn', 'success'])('%s: words can be read on their bar in every theme', (severity) => {
    h.severity = severity
    render(<AnnouncementBanner />)
    const bar = screen.getByText('New papers').closest('[style]')
    expect(bar.getAttribute('style')).not.toContain('var(')
    const [light, dark] = [luminance(bar.style.backgroundColor), luminance(bar.style.color)]
    expect((light + 0.05) / (dark + 0.05)).toBeGreaterThan(4.5)
  })

  it('waits while somebody is joining or setting up', () => {
    render(<AnnouncementBanner />, '/register?step=age')
    render(<AnnouncementBanner />, '/setup')
    expect(screen.queryByText('New papers')).toBeNull()
  })

  it('stops by itself after its last day, on the Zambian calendar', () => {
    h.showUntil = '2026-12-24'
    vi.useFakeTimers({ now: new Date('2026-12-24T21:30:00Z') }) // 23:30 in Zambia, still the 24th
    const { unmount } = render(<AnnouncementBanner />)
    expect(screen.getByText('New papers')).toBeInTheDocument()
    unmount()
    vi.setSystemTime(new Date('2026-12-24T22:30:00Z')) // 00:30 on the 25th
    render(<AnnouncementBanner />)
    expect(screen.queryByText('New papers')).toBeNull()
    vi.useRealTimers()
  })
})
