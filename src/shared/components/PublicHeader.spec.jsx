import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

let auth = {}
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }))

import PublicHeader from './PublicHeader'
import PublicFooter from './PublicFooter'

const show = (ui, next = {}) => {
  auth = { currentUser: null, userProfile: null, ...next }
  return render(<MemoryRouter initialEntries={['/pricing']}>{ui}</MemoryRouter>)
}
const signedIn = (role) => ({ currentUser: { uid: 'u1' }, userProfile: { role } })

describe('PublicHeader', () => {
  it('gives a visitor Sign in and Get started, and the page links', () => {
    show(<PublicHeader register="/register?role=teacher" />)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/register?role=teacher')
    const [nav] = screen.getAllByRole('navigation', { name: 'Pages' })
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/papers', '/games', '/pricing', '/teachers', '/blog'])
    expect(within(nav).getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page')
  })

  it.each([
    ['learner', 'Home', '/dashboard'],
    ['teacher', 'Dashboard', '/teacher'],
    ['admin', 'Dashboard', '/admin'],
  ])('takes a signed-in %s to their own front page', (role, label, href) => {
    show(<PublicHeader />, signedIn(role))
    expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href)
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Get started' })).toBeNull()
  })

  // Tailwind makes no rule for a see-through `bg-[color:var(--bg)]/85`, so the
  // bar had no colour at all and its words were lost over the main page photo.
  it('has the page colour behind its words when the page is scrolled', () => {
    show(<PublicHeader />)
    expect(screen.getByRole('banner')).toHaveClass('sticky', 'theme-bg')
  })

  it('does not send a signed-in learner to the page for teachers', () => {
    show(<><PublicHeader /><PublicFooter /></>, signedIn('learner'))
    expect(document.body.textContent).not.toMatch(/teacher/i)
  })
})

describe('PublicFooter', () => {
  it('links the pages a parent or a teacher looks for', () => {
    show(<PublicFooter />)
    for (const [name, href] of [
      ['Pricing', '/pricing'], ['For teachers', '/teachers'], ['Child safety', '/child-safety'],
      ['Delete account', '/delete-account'], ['Privacy Policy', '/privacy'], ['Create a free account', '/register'],
    ]) expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
    expect(screen.queryByRole('button', { name: /contact form/i })).toBeNull()
  })

  it('shows the contact form button only where a page can open it', async () => {
    const onContact = vi.fn()
    show(<PublicFooter onContact={onContact} />, signedIn('teacher'))
    await userEvent.click(screen.getByRole('button', { name: /contact form/i }))
    expect(onContact).toHaveBeenCalledOnce()
    expect(screen.queryByRole('link', { name: 'Create a free account' })).toBeNull()
  })

  it.each([
    ['a visitor', {}, {}, '260973384005'],
    ['a teacher', signedIn('teacher'), {}, '260973384005'],
    ['a learner', signedIn('learner'), {}, '260977740465'],
    ['a safety or legal page', {}, { person: true }, '260977740465'],
  ])('gives %s the right WhatsApp number', (_who, next, props, number) => {
    show(<PublicFooter {...props} />, next)
    const link = screen.getByRole('link', { name: /whatsapp/i })
    expect(link).toHaveAttribute('href', `https://wa.me/${number}`)
    expect(link.textContent.replace(/\D/g, '')).toBe(`0${number.slice(3)}`)
  })
})
