import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AppWelcome from './AppWelcome'

const open = () => render(<MemoryRouter><AppWelcome /></MemoryRouter>)

describe('the app’s welcome screen', () => {
  it('leads to an account, signing in, the papers and the three small pages', () => {
    open()
    const goes = (name) => screen.getByRole('link', { name }).getAttribute('href')
    expect(goes('Create account')).toBe('/register')
    expect(goes('Sign in')).toBe('/login')
    expect(goes(/^Past papers/)).toBe('/papers')
    expect(goes('Privacy')).toBe('/privacy')
    expect(goes('Child safety')).toBe('/child-safety')
    expect(document.querySelectorAll('.lhx-btn-primary')).toHaveLength(1)
  })

  it('Help opens a way to write to us', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Email us' }).getAttribute('href')).toContain('support@zedexams.com')
  })

  it('names no price and no way of paying', () => {
    const { container } = open()
    expect(container.textContent).not.toMatch(/\bK\s?\d|kwacha|price|pay|mobile money|premium/i)
  })
})
