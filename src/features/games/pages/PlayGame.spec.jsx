/**
 * The game page's own screens in the learner look (2026-12-20).
 *
 * Every game reached two old screens on /games/play/:id: the loading card
 * and, for a learner without Premium, the "This game is part of Premium"
 * lock. Both sat in the legacy GamesShell, whose breadcrumb printed
 * "Games › Games › <title>". This pins the new page: one "Back to Games"
 * control, no breadcrumb, no old shell header, and the lock's two actions.
 * Who is locked: `!isDemoGame(game) && !canAccessFullContent`, and never today's
 * challenge, which is the same game for the whole grade.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  getGame: vi.fn(),
  listGames: vi.fn(),
  getTodaysChallenge: vi.fn(),
  loadDeletedGameIds: vi.fn(),
  auth: { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } },
  sub: { canAccessFullContent: false },
}))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mocks.auth }))
vi.mock('../../../hooks/useSubscription', () => ({ useSubscription: () => mocks.sub }))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../services/gamesService', () => ({
  getGame: mocks.getGame,
  listGames: mocks.listGames,
  gradeByValue: (g) => (g ? { label: `Grade ${g}` } : null),
}))
vi.mock('../../../utils/dailyChallengeService', () => ({ getTodaysChallenge: mocks.getTodaysChallenge }))
vi.mock('../components/TimedQuizGame', () => ({ default: ({ game }) => <div>PLAYING {game.title}</div> }))
vi.mock('../../../utils/gameTombstones', () => ({
  loadDeletedGameIds: mocks.loadDeletedGameIds,
  resetDeletedGameCache: () => {},
  isDeletedGame: () => false,
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../components/subscription/UpgradeModal', () => ({ default: () => <div>Upgrade sheet</div> }))

import PlayGame from './PlayGame'

const RATIO = {
  id: 'math_ratio_percent_g7',
  title: 'Ratio & Percentage',
  type: 'timed_quiz',
  grade: 7,
  subject: 'mathematics',
  isDemo: false,
  description: 'Work out ratios and percentages.',
  questions: [],
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/games/play/math_ratio_percent_g7']}>
      <Routes>
        <Route path="/games/play/:gameId" element={<PlayGame />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sub = { canAccessFullContent: false }
  mocks.loadDeletedGameIds.mockResolvedValue(new Set())
  mocks.getGame.mockResolvedValue(RATIO)
  mocks.listGames.mockResolvedValue([])
  mocks.getTodaysChallenge.mockResolvedValue({ game: { id: 'g-other', title: 'Meaning Match', type: 'memory_match', grade: 7 } })
})

describe('PlayGame — learner look', () => {
  it('shows the loading card on the learner page, not the old games header', async () => {
    mocks.getGame.mockReturnValue(new Promise(() => {}))
    const { container } = renderPage()
    expect(await screen.findByText('Getting your game ready…')).toBeInTheDocument()
    expect(container.querySelector('.lhx')).not.toBeNull()
    expect(screen.queryByText('ZedExams Games')).not.toBeInTheDocument()
  })

  it('shows the Premium lock with one way back and no doubled breadcrumb', async () => {
    const { container } = renderPage()
    expect(await screen.findByText('This game is part of Premium')).toBeInTheDocument()
    expect(screen.getByText('With Zing')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Ratio & Percentage'])
    expect(screen.getByRole('button', { name: 'Upgrade to play' })).toBeInTheDocument()
    // One way back, at the top: the lock card used to repeat it.
    expect(screen.getAllByRole('button', { name: /Back to/ }).map((b) => b.textContent)).toEqual(['Back to Games'])
    expect(screen.queryByText('ZedExams Games')).not.toBeInTheDocument()
    expect(screen.queryByText('Play • Learn • Level up')).not.toBeInTheDocument()
    // The old breadcrumb's "Games" link to /games appeared twice; now only
    // the back control leads there.
    expect(container.querySelector('.lhx .lhx-gp-note')).not.toBeNull()
    expect(container.querySelector('.border-slate-900')).toBeNull()
  })

  it('today’s challenge opens for a free learner, whatever game it is', async () => {
    mocks.getTodaysChallenge.mockResolvedValue({ game: RATIO })
    renderPage()
    expect(await screen.findByText('PLAYING Ratio & Percentage')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ratio & Percentage')
    expect(mocks.getTodaysChallenge).toHaveBeenCalledWith({ grade: 7 })
    expect(screen.queryByText('This game is part of Premium')).toBeNull()
  })

  it('never opens a locked game before the challenge has been read', () => {
    mocks.getTodaysChallenge.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.queryByText(/PLAYING/)).toBeNull()
  })

  it('a failed challenge read leaves the lock on', async () => {
    mocks.getTodaysChallenge.mockRejectedValue(new Error('offline'))
    renderPage()
    expect(await screen.findByText('This game is part of Premium')).toBeInTheDocument()
  })

  it('the lock lists the games that are free, today’s challenge first', async () => {
    mocks.listGames.mockResolvedValue([
      { id: 'g-free', title: 'Free Quiz', type: 'timed_quiz', grade: 7, subject: 'science', isDemo: true },
      { id: 'g-paid', title: 'Paid Quiz', type: 'timed_quiz', grade: 7, subject: 'science', isDemo: false },
    ])
    renderPage()
    await screen.findByText('Free Quiz')
    const links = [...document.querySelectorAll('.lhx-gp-free a')].map((a) => a.getAttribute('href'))
    expect(links).toEqual(['/games/play/g-other', '/games/play/g-free'])
  })

  it('a visitor sees what Premium opens first, then a way to sign in to this game', async () => {
    mocks.auth = { currentUser: null, userProfile: null }
    renderPage()
    const premium = await screen.findByRole('link', { name: 'See what Premium opens' })
    expect(premium).toHaveAttribute('href', '/pricing')
    expect(premium).toHaveClass('lhx-btn-primary')
    expect(screen.getByRole('link', { name: 'Already have Premium? Sign in' }))
      .toHaveAttribute('href', '/login?next=%2Fgames%2Fplay%2Fmath_ratio_percent_g7')
    mocks.auth = { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } }
  })

  it('a game that is not there says so on the Games page', async () => {
    mocks.getGame.mockResolvedValue(null)
    function Games() { return <p>GAMES {String(useLocation().state?.gameGone)}</p> }
    render(
      <MemoryRouter initialEntries={['/games/play/nope']}>
        <Routes>
          <Route path="/games/play/:gameId" element={<PlayGame />} />
          <Route path="/games" element={<Games />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('GAMES true')).toBeInTheDocument()
  })
})
