/**
 * Settings > Theme colour. The rules are node-tested in
 * shared/utils/learnerThemeColour.test.js; what needs a DOM is that Teal is
 * picked at first, and that a pick is shown, colours the page at once (the
 * attribute on <html> the stylesheet reads) and is remembered on the device.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import ThemeColourPage from './ThemeColourPage'

const onPage = () => document.documentElement.getAttribute('data-learner-theme')

function mount() {
  return render(
    <MemoryRouter initialEntries={['/settings/theme']}>
      <ThemeColourPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-learner-theme')
})

describe('ThemeColourPage', () => {
  it('offers Teal, Royal blue, Purple and Green, with Teal picked at first', () => {
    mount()
    expect(screen.getAllByRole('radio').map((o) => o.querySelector('.zs-themep-name').textContent))
      .toEqual(['Teal', 'Royal blue', 'Purple', 'Green'])
    expect(screen.getByRole('radio', { name: /Teal/ })).toHaveAttribute('aria-checked', 'true')
    expect(onPage()).toBeNull()
  })

  it('an old menu colour does not carry over: the learner starts on Teal', () => {
    window.localStorage.setItem('zs:menu', 'orange')
    mount()
    expect(screen.getByRole('radio', { name: /Teal/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('colours the page at once, remembers the pick, and goes back to Teal', () => {
    const { unmount } = mount()
    fireEvent.click(screen.getByRole('radio', { name: /Purple/ }))
    expect(screen.getByRole('radio', { name: /Purple/ })).toHaveAttribute('aria-checked', 'true')
    expect(onPage()).toBe('purple')
    expect(screen.getByRole('status')).toHaveTextContent('Purple is on.')
    unmount()
    mount()
    expect(screen.getByRole('radio', { name: /Purple/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: /Teal/ }))
    expect(onPage()).toBeNull()
  })
})
