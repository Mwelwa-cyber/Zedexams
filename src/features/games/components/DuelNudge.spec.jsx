/**
 * The "a learner is ready to race" pop-up: shows only when a same-grade
 * learner is waiting, names nobody, caps itself, and respects the
 * guardian's Challenges switch and the learner's notification settings.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  auth: null,
  lobby: null,
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mocks.auth,
}))
vi.mock('../services/duelService', () => ({
  watchLobby: (grade, onChange) => { onChange(mocks.lobby); return () => {} },
}))

import DuelNudge from './DuelNudge'

const LEARNER = {
  currentUser: { uid: 'me' },
  userProfile: { role: 'learner', grade: 7, displayName: 'Mulenga' },
}

function mount(path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DuelNudge />
      <Routes>
        <Route path="/dashboard" element={<div>HOME</div>} />
        <Route path="/games" element={<div>GAMES HUB</div>} />
        <Route path="/games/duel/live" element={<div>LIVE RACE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const waitingNow = () => ({ online: 3, onlineUpdatedAtMs: Date.now(), waitingSince: [Date.now() - 3000] })

beforeEach(() => {
  window.localStorage.clear()
  mocks.auth = { ...LEARNER, userProfile: { ...LEARNER.userProfile } }
  mocks.lobby = waitingNow()
})

describe('DuelNudge', () => {
  it('appears when a same-grade learner is waiting, and Play opens the race', () => {
    mount()
    expect(screen.getByText('A Grade 7 learner is ready to race')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByText('LIVE RACE')).toBeInTheDocument()
  })

  it('stays away when nobody is waiting, even with learners online', () => {
    mocks.lobby = { online: 9, onlineUpdatedAtMs: Date.now(), waitingSince: [] }
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('stays off the games hub, which shows the same news on its card', () => {
    mount('/games')
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('never shows when a guardian has switched challenges off', () => {
    mocks.auth.userProfile.guardianControls = { challenges: false }
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('never shows to a teacher', () => {
    mocks.auth.userProfile.role = 'teacher'
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('follows the learner’s notification settings', () => {
    mocks.auth.userProfile.notificationPrefs = { categories: { learning: false } }
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('"Not now" closes it and it does not come straight back', () => {
    const first = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText(/ready to race/)).toBeNull()
    first.unmount()
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('shows at most once in the gap, even without a tap', () => {
    const first = mount()
    expect(screen.getByText(/ready to race/)).toBeInTheDocument()
    first.unmount()
    mount()
    expect(screen.queryByText(/ready to race/)).toBeNull()
  })

  it('names nobody', () => {
    mocks.lobby = { ...waitingNow(), names: { x: 'Chipo' } }
    mount()
    expect(screen.queryByText(/Chipo/)).toBeNull()
  })
})
