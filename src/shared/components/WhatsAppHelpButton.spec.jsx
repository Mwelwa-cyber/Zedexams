import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const native = vi.hoisted(() => ({ value: false }))
vi.mock('../../utils/runtime.js', () => ({ isNativePlatform: () => native.value }))

import WhatsAppHelpButton from './WhatsAppHelpButton'
import {
  NUDGE_DELAY_MS,
  NUDGE_VISIBLE_MS,
  WHATSAPP_HELP_SESSION_KEY,
  WHATSAPP_HELP_STORAGE_KEY,
} from '../utils/whatsAppHelpCore.js'

const CONSENT_KEY = 'zedexams:analytics-consent'

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <WhatsAppHelpButton />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  native.value = false
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem(CONSENT_KEY, 'declined')
})
afterEach(() => { vi.useRealTimers() })

describe('WhatsAppHelpButton', () => {
  it('links to the support number with a greeting typed in', () => {
    renderAt('/')
    const a = screen.getByTestId('whatsapp-help-button')
    expect(a.getAttribute('href')).toBe(
      `https://wa.me/260977740465?text=${encodeURIComponent('Hi ZedExams, I have a question: ')}`,
    )
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toContain('noopener')
    expect(a).toHaveAccessibleName('Ask us a question on WhatsApp')
  })

  it('stays on quiz pages', () => {
    renderAt('/quiz/abc')
    expect(screen.getByTestId('whatsapp-help-button')).toBeInTheDocument()
  })

  describe('which corner it sits in', () => {
    // On a phone, every row of the games list ends in a Play button on the
    // right edge, and the button sat on top of one (live site, 2026-12-20).
    const width = window.innerWidth
    const atWidth = (px) => { window.innerWidth = px }
    afterEach(() => { window.innerWidth = width })

    it('moves to the left on a phone on the games list, and still shows', () => {
      atWidth(360)
      renderAt('/games')
      const root = screen.getByTestId('whatsapp-help')
      expect(screen.getByTestId('whatsapp-help-button')).toBeInTheDocument()
      // `data-side` is the corner the inline style is keyed by. The style's
      // own `left` is a calc() around env(), which jsdom may not keep, so the
      // attribute is what is asserted.
      expect(root.dataset.side).toBe('left')
      // The bubble opens towards the middle of the screen, not off its edge.
      expect(root.style.flexDirection).toBe('row-reverse')
    })

    it('does the same on the Know Zambia list', () => {
      atWidth(360)
      renderAt('/games/know-zambia')
      expect(screen.getByTestId('whatsapp-help').dataset.side).toBe('left')
    })

    it('stays on the right on a wide screen, where the left holds the side menu', () => {
      atWidth(1366)
      renderAt('/games')
      const root = screen.getByTestId('whatsapp-help')
      expect(root.dataset.side).toBe('right')
      expect(root.style.flexDirection).toBe('row')
    })

    it('stays on the right everywhere else on a phone, a game being played included', () => {
      atWidth(360)
      for (const path of ['/', '/pricing', '/games/play/english_punctuation_g7', '/games/duel']) {
        const { unmount } = renderAt(path)
        expect(screen.getByTestId('whatsapp-help').dataset.side, path).toBe('right')
        unmount()
      }
    })
  })

  it('is not on admin pages', () => {
    renderAt('/admin/users')
    expect(screen.queryByTestId('whatsapp-help-button')).toBeNull()
  })

  it('is not in the Android app', () => {
    native.value = true
    renderAt('/')
    expect(screen.queryByTestId('whatsapp-help-button')).toBeNull()
  })

  it('nudges once after a while, then slides away by itself', () => {
    vi.useFakeTimers()
    renderAt('/')
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
    act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS) })
    expect(screen.getByTestId('whatsapp-help-nudge')).toHaveTextContent('Any questions?')
    expect(sessionStorage.getItem(WHATSAPP_HELP_SESSION_KEY)).toBe('1')
    expect(JSON.parse(localStorage.getItem(WHATSAPP_HELP_STORAGE_KEY)).lastShownAt).toBeTypeOf('number')
    act(() => { vi.advanceTimersByTime(NUDGE_VISIBLE_MS) })
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
  })

  it('waits for the cookie banner to be answered', () => {
    localStorage.removeItem(CONSENT_KEY)
    vi.useFakeTimers()
    renderAt('/')
    act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS * 3) })
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
  })

  it('does not nudge during a quiz', () => {
    vi.useFakeTimers()
    renderAt('/quiz/abc')
    act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS * 3) })
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
  })

  it('does not nudge over another pop-up', () => {
    vi.useFakeTimers()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    try {
      renderAt('/')
      act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS * 2) })
      expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
    } finally {
      dialog.remove()
    }
  })

  it('does not nudge again in the same session', () => {
    sessionStorage.setItem(WHATSAPP_HELP_SESSION_KEY, '1')
    vi.useFakeTimers()
    renderAt('/')
    act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS * 3) })
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
  })

  it('remembers a close so it stays quiet', () => {
    vi.useFakeTimers()
    renderAt('/')
    act(() => { vi.advanceTimersByTime(NUDGE_DELAY_MS) })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('whatsapp-help-nudge')).toBeNull()
    expect(JSON.parse(localStorage.getItem(WHATSAPP_HELP_STORAGE_KEY)).dismissedAt).toBeTypeOf('number')
  })
})
