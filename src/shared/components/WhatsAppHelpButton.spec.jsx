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
