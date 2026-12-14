/**
 * Reading settings on the note reader: the "Aa" control changes the text
 * size, font and page style of the note body, remembers the choice on the
 * device, and offers the app's dark page when a theme is available.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ReaderEngine from './ReaderEngine'
import { CONJUNCTIONS_NOTE, CONJUNCTIONS_BLOCKS } from './fixtures/conjunctionsDemo'
import { READING_PREFS_KEY } from './readingPrefsCore'

const themeState = { ctx: null }
vi.mock('../../../contexts/ThemeContext', () => ({
  useOptionalTheme: () => themeState.ctx,
}))

function renderEngine() {
  return render(
    <MemoryRouter>
      <ReaderEngine
        note={{ title: CONJUNCTIONS_NOTE.title, kicker: CONJUNCTIONS_NOTE.kicker }}
        blocks={CONJUNCTIONS_BLOCKS}
        onBack={vi.fn()}
      />
    </MemoryRouter>,
  )
}

const openSettings = () => fireEvent.click(screen.getByRole('button', { name: 'Reading settings' }))

beforeEach(() => {
  window.localStorage.clear()
  themeState.ctx = null
})

describe('ReaderEngine reading settings', () => {
  it('starts on the lined page at normal size, with the panel closed', () => {
    renderEngine()
    const body = screen.getByTestId('note-body')
    expect(body.className).toBe('lhx-note-body rp-page-lines')
    expect(body.style.getPropertyValue('--rp-scale')).toBe('1')
    expect(screen.queryByRole('dialog', { name: 'Reading settings' })).toBeNull()
  })

  it('changes text size, font and page from the Aa panel', () => {
    renderEngine()
    openSettings()
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Book' }))
    expect(screen.getByRole('radio', { name: 'Lines' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Plain' }))
    expect(screen.getByTestId('note-body').className).not.toContain('rp-page-')
    fireEvent.click(screen.getByRole('radio', { name: 'Lines' }))
    const body = screen.getByTestId('note-body')
    expect(body.style.getPropertyValue('--rp-scale')).toBe('1.15')
    expect(body.className).toContain('rp-font-book')
    expect(body.className).toContain('rp-page-lines')
    expect(screen.getByRole('radio', { name: 'Lines' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Plain' })).toHaveAttribute('aria-checked', 'false')
  })

  it('remembers the choice on this device for the next note', () => {
    const first = renderEngine()
    openSettings()
    fireEvent.click(screen.getByRole('radio', { name: 'Squares' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Extra large' }))
    expect(JSON.parse(window.localStorage.getItem(READING_PREFS_KEY))).toMatchObject({ page: 'squares', size: 'xl' })
    first.unmount()
    renderEngine()
    const body = screen.getByTestId('note-body')
    expect(body.className).toContain('rp-page-squares')
    expect(body.style.getPropertyValue('--rp-scale')).toBe('1.3')
  })

  it('keeps a plain page that a learner already saved on this device', () => {
    window.localStorage.setItem(READING_PREFS_KEY, JSON.stringify({ size: 'm', font: 'rounded', page: 'plain' }))
    renderEngine()
    expect(screen.getByTestId('note-body').className).toBe('lhx-note-body')
  })

  it('closes with Escape', () => {
    renderEngine()
    openSettings()
    expect(screen.getByRole('dialog', { name: 'Reading settings' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Reading settings' })).toBeNull()
  })

  it('hides the dark page switch where the app theme is not available', () => {
    renderEngine()
    openSettings()
    expect(screen.queryByRole('switch', { name: 'Dark page' })).toBeNull()
  })

  it('the dark page switch turns the app Night palette on and off', () => {
    const setThemeMode = vi.fn()
    themeState.ctx = { theme: 'oatmeal', setThemeMode }
    const { rerender } = renderEngine()
    openSettings()
    const sw = screen.getByRole('switch', { name: 'Dark page' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(sw)
    expect(setThemeMode).toHaveBeenLastCalledWith('dark')

    themeState.ctx = { theme: 'midnight', setThemeMode }
    rerender(
      <MemoryRouter>
        <ReaderEngine note={{ title: CONJUNCTIONS_NOTE.title }} blocks={CONJUNCTIONS_BLOCKS} onBack={vi.fn()} />
      </MemoryRouter>,
    )
    const on = screen.getByRole('switch', { name: 'Dark page' })
    expect(on).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(on)
    expect(setThemeMode).toHaveBeenLastCalledWith('light')
  })
})
