/**
 * The game page's own screens in the learner look (2026-12-20).
 *
 * Every game reached two old screens on /games/play/:id: the loading card
 * and, for a learner without Premium, the "This game is part of Premium"
 * lock. Both sat in the legacy GamesShell, whose breadcrumb printed
 * "Games › Games › <title>". This pins the new page: one "Back to Games"
 * control, no breadcrumb, no old shell header, and the lock's two actions.
 * Who is locked is unchanged: it is still `!isDemoGame(game) && !canAccessFullContent`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  getGame: vi.fn(),
  loadDeletedGameIds: vi.fn(),
  auth: { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } },
  sub: { canAccessFullContent: false },
}))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mocks.auth }))
vi.mock('../../../hooks/useSubscription', () => ({ useSubscription: () => mocks.sub }))
vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../services/gamesService', () => ({
  getGame: mocks.getGame,
  gradeByValue: (g) => (g ? { label: `Grade ${g}` } : null),
  subjectBySlug: (s) => (s === 'mathematics' ? { slug: 'mathematics', label: 'Mathematics' } : null),
}))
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
})

describe('PlayGame — learner look', () => {
  it('shows the loading card on the learner page, not the old games header', () => {
    mocks.getGame.mockReturnValue(new Promise(() => {}))
    const { container } = renderPage()
    expect(screen.getByText('Setting up your game…')).toBeInTheDocument()
    expect(container.querySelector('.lhx')).not.toBeNull()
    expect(screen.queryByText('ZedExams Games')).not.toBeInTheDocument()
  })

  it('shows the Premium lock with one way back and no doubled breadcrumb', async () => {
    const { container } = renderPage()
    expect(await screen.findByText('This game is part of Premium')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Ratio & Percentage' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upgrade to play' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to games' })).toHaveAttribute('href', '/games')
    expect(screen.queryByText('ZedExams Games')).not.toBeInTheDocument()
    expect(screen.queryByText('Play • Learn • Level up')).not.toBeInTheDocument()
    // The old breadcrumb's "Games" link to /games appeared twice; now only
    // the back control and the lock's button lead there.
    expect(container.querySelector('.lhx .lhx-gp-note')).not.toBeNull()
    expect(container.querySelector('.border-slate-900')).toBeNull()
  })

  it('asks a signed-out visitor to log in instead', async () => {
    mocks.auth = { currentUser: null, userProfile: null }
    renderPage()
    expect(await screen.findByRole('link', { name: 'Log in to unlock' })).toHaveAttribute('href', '/login')
    mocks.auth = { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } }
  })
})
