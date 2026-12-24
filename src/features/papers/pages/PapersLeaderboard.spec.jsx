/**
 * The past papers weekly board page. The rules are node-tested in
 * lib/papersBoardCore.test.js and the writer in
 * functions/papersLeaderboard/papersLeaderboard.test.js; this covers what
 * needs a DOM: the podium, the learner's own row ("That's you"), a row pinned
 * from below the top ten, the week switch, and the signed-out panel.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

const mockAuth = { currentUser: null, userProfile: null }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

const mockBoard = { thisWeek: [], lastWeek: [], mine: null, rank: null }
vi.mock('../services/papersBoardService', () => ({
  subscribeToPapersBoard: (_args, onUpdate) => { onUpdate({ entries: mockBoard.thisWeek, error: null }); return () => {} },
  getPapersBoard: () => Promise.resolve(mockBoard.lastWeek),
  getMyPapersEntry: () => Promise.resolve(mockBoard.mine),
  getMyPapersRank: () => Promise.resolve(mockBoard.rank),
}))

import PapersLeaderboard from './PapersLeaderboard'

const row = (uid, name, points, papers) => ({ uid, displayName: name, points, papers, lastPaperAt: 1 })

function mount() {
  return render(
    <MemoryRouter initialEntries={['/papers/leaderboard']}>
      <PapersLeaderboard />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockAuth.currentUser = { uid: 'me' }
  mockAuth.userProfile = { role: 'learner', grade: '7' }
  mockBoard.thisWeek = []
  mockBoard.lastWeek = []
  mockBoard.mine = null
  mockBoard.rank = null
})

describe('PapersLeaderboard', () => {
  it('asks a signed-out visitor to sign in', () => {
    mockAuth.currentUser = null
    mockAuth.userProfile = null
    mount()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?redirect=/papers/leaderboard')
  })

  it('draws the podium and the rest, and names the learner\'s own row', async () => {
    mockBoard.thisWeek = [
      row('a', 'Mwila K.', 486, 6), row('b', 'Natasha B.', 409, 5), row('c', 'Joseph T.', 388, 5),
      row('d', 'Thandiwe M.', 341, 4), row('me', 'Chanda M.', 263, 3),
    ]
    mount()
    const top = screen.getByRole('region', { name: 'Top three' })
    expect(within(top).getByText('Mwila K.')).toBeInTheDocument()
    const rest = screen.getByRole('region', { name: 'Everyone else' })
    expect(within(rest).getByText("That's you · 3 papers")).toBeInTheDocument()
    expect(await screen.findByText('You are 5th with 263 points')).toBeInTheDocument()
    expect(screen.getByText('One more paper could take you past Thandiwe M.')).toBeInTheDocument()
  })

  it('pins the learner\'s row when they are below the top ten', async () => {
    mockBoard.thisWeek = Array.from({ length: 12 }, (_, i) => row(`u${i}`, `Learner ${i}`, 500 - i * 10, 3))
    mockBoard.mine = row('me', 'Chanda M.', 120, 1)
    mockBoard.rank = 14
    mount()
    expect(await screen.findByText('14')).toBeInTheDocument()
    expect(screen.getByText("That's you · 1 paper")).toBeInTheDocument()
    expect(screen.getByText('You are 14th with 120 points')).toBeInTheDocument()
  })

  it('says so when nobody has finished a paper this week', () => {
    mount()
    expect(screen.getByRole('status')).toHaveTextContent('Nobody has finished a paper this week yet.')
  })

  it('switches to last week\'s final scores', async () => {
    mockBoard.lastWeek = [row('b', 'Natasha B.', 552, 7)]
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Last week' }))
    expect(await screen.findByText('Natasha B.')).toBeInTheDocument()
    expect(screen.getByText(/Last week, .*Final scores\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Last week' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says points need a whole paper in exam mode, which the free plan cannot sit', () => {
    mount()
    expect(screen.getByText(/Points come only from finishing a whole paper in exam mode/)).toBeInTheDocument()
    expect(screen.getByText(/sitting the whole paper as an exam needs a paid plan/)).toBeInTheDocument()
  })

  // Less crowded pass (2026-12-24): the rules are folded, but the line about
  // the free plan stays in view, outside the fold.
  it('folds the rules behind "How points work" and keeps the free plan line outside it', () => {
    mount()
    const rules = screen.getByText('How points work').closest('details')
    expect(rules).not.toHaveAttribute('open')
    expect(rules).toHaveTextContent('Only your first full go at each paper counts')
    expect(rules).toHaveTextContent('A new one starts every Monday at 00:00')
    expect(rules).not.toContainElement(screen.getByText(/needs a paid plan/))
  })

  it('moves to the new week at Monday 00:00 Lusaka without a reload', () => {
    vi.useFakeTimers()
    // Sunday 20 December 2026, 23:59 in Lusaka (UTC+2).
    vi.setSystemTime(new Date('2026-12-20T21:59:00Z'))
    try {
      mount()
      expect(screen.getByText(/This week, 14 to 20 December/)).toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(2 * 60 * 1000) })
      expect(screen.getByText(/This week, 21 to 27 December/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
