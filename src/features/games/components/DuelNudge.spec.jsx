/**
 * The "someone wants to race" pop-up: shows only when ANOTHER same-grade
 * learner is waiting, offers Play or No thanks, chimes, names nobody, caps
 * itself, and respects the guardian's Challenges switch and the learner's
 * notification settings.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  auth: null,
  lobby: null,
  ownEntry: null,
  chime: null,
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mocks.auth,
}))
vi.mock('../services/duelService', () => ({
  watchLobby: (grade, onChange) => { onChange(mocks.lobby); return () => {} },
  readMyQueueEntry: () => Promise.resolve(mocks.ownEntry),
}))
vi.mock('../lib/gameSounds', () => ({
  playChallengeInvite: () => mocks.chime(),
}))

import DuelNudge from './DuelNudge'
import { interruptionBudget } from '../../../services/entitlements/interruptionBudget'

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
  mocks.ownEntry = null
  mocks.chime = vi.fn()
})

const HEADLINE = 'A Grade 7 learner wants to race you'
const seen = () => screen.findByRole('dialog')
// The pop-up decides after one async read; give it the chance, then check.
async function staysAway() {
  await new Promise((r) => setTimeout(r, 20))
  expect(screen.queryByText(/wants? to race/)).toBeNull()
}

describe('DuelNudge', () => {
  it('pops up with a chime when another same-grade learner is waiting, and Play opens the race', async () => {
    mount()
    const dialog = await seen()
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText(HEADLINE)).toBeInTheDocument()
    expect(mocks.chime).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByText('LIVE RACE')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays away when nobody is waiting, even with learners online', async () => {
    mocks.lobby = { online: 9, onlineUpdatedAtMs: Date.now(), waitingSince: [] }
    mount()
    await staysAway()
    expect(mocks.chime).not.toHaveBeenCalled()
  })

  it('shows on the games hub too', async () => {
    mount('/games')
    expect(await seen()).toBeInTheDocument()
  })

  it('stays off the race screen itself', async () => {
    mount('/games/duel/live')
    await staysAway()
  })

  it('does not invite a learner to race themself (searching on another device)', async () => {
    mocks.ownEntry = { grade: 7, createdAtMs: Date.now() - 3000 }
    mount()
    await staysAway()
  })

  it('never shows when a guardian has switched challenges off', async () => {
    mocks.auth.userProfile.guardianControls = { challenges: false }
    mount()
    await staysAway()
  })

  it('never shows to a teacher', async () => {
    mocks.auth.userProfile.role = 'teacher'
    mount()
    await staysAway()
  })

  it('follows the learner’s notification settings', async () => {
    mocks.auth.userProfile.notificationPrefs = { categories: { learning: false } }
    mount()
    await staysAway()
  })

  it('waits while another pop-up is open', async () => {
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.appendChild(other)
    try {
      mount()
      await staysAway()
    } finally {
      other.remove()
    }
  })

  it('waits while a screen says the learner is busy', async () => {
    const pop = interruptionBudget.pushContext('quiz_active')
    try {
      mount()
      await staysAway()
    } finally {
      pop()
    }
  })

  it('waits while the focus timer is counting on another page', async () => {
    const pill = document.createElement('a')
    pill.className = 'zs-ftimer-pill'
    document.body.appendChild(pill)
    try {
      mount()
      await staysAway()
    } finally {
      pill.remove()
    }
  })

  it.each(['/take-quiz', '/focus', '/notes/n1', '/papers/p1/quiz'])('never opens over %s', async (path) => {
    mount(path)
    await staysAway()
  })

  it('"No thanks" closes it and it does not come straight back', async () => {
    const first = mount()
    await seen()
    fireEvent.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()
    mount()
    await staysAway()
  })

  it('Escape means No thanks', async () => {
    mount()
    await seen()
    // The Escape listener is attached by an effect that runs just after the
    // pop-up first paints, and the same effect moves focus into it. Wait for
    // that, so a slow test runner does not press Escape before anyone is
    // listening (the cause of a one-off CI failure on 2026-12-21).
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows at most once in the gap, even without a tap', async () => {
    const first = mount()
    await seen()
    first.unmount()
    mount()
    await staysAway()
  })

  it('names nobody', async () => {
    mocks.lobby = { ...waitingNow(), names: { x: 'Chipo' } }
    mount()
    await seen()
    expect(screen.queryByText(/Chipo/)).toBeNull()
  })
})
