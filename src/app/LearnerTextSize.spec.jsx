/** Settings > Text size is on the page on learner addresses only, and never for a teacher. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'

const who = vi.hoisted(() => ({ isTeacher: false, isAdmin: false }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => who }))

import LearnerTextSize from './LearnerTextSize'

const onPage = () => document.documentElement.getAttribute('data-learner-text')
let go
function Nav() { go = useNavigate(); return null }
const mount = (at) => render(<MemoryRouter initialEntries={[at]}><Nav /><LearnerTextSize /></MemoryRouter>)

beforeEach(() => {
  window.localStorage.setItem('zs:text', 'large')
  document.documentElement.removeAttribute('data-learner-text')
  who.isTeacher = false
  who.isAdmin = false
})

describe('LearnerTextSize', () => {
  it('leaves with the learner pages and comes back with them', () => {
    mount('/quiz/abc')
    expect(onPage()).toBe('large')
    act(() => go('/pricing'))
    expect(onPage()).toBeNull()
    act(() => go('/notes'))
    expect(onPage()).toBe('large')
  })

  it('a teacher reading the papers keeps their own size; an admin sees what a learner sees', () => {
    who.isTeacher = true
    const { unmount } = mount('/papers')
    expect(onPage()).toBeNull()
    unmount()
    who.isAdmin = true
    mount('/papers')
    expect(onPage()).toBe('large')
  })

  it('Normal puts nothing on the page', () => {
    window.localStorage.setItem('zs:text', 'normal')
    mount('/dashboard')
    expect(onPage()).toBeNull()
  })
})
