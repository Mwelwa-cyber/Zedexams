/**
 * Behaviour tests for the Know Zambia menu (/games/know-zambia).
 *
 * The page exists because the games hub now shows ONE Know Zambia card
 * where it showed six rows (2026-12-18). So the thing to pin is that the
 * card took nothing away: every map game the hub used to list is on this
 * page, under its own play link, with its own best score — and the page
 * answers "which games exist" exactly as the hub does (the learner's grade,
 * live-or-seed, minus permanently deleted games).
 *
 * Layout (two columns, wrapping lines) is not asserted: jsdom has no
 * layout engine and the suite runs with `css: false`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  listGames: vi.fn(),
  getMyHistory: vi.fn(),
  getMyBestForGame: vi.fn(async () => null),
  loadDeletedGameIds: vi.fn(),
  getTodaysChallenge: vi.fn(),
  sub: { canAccessFullContent: true },
  auth: { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } },
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mocks.auth,
}))
// Fully replaced: the real module imports the Firebase client, which
// cannot initialise in jsdom.
vi.mock('../services/gamesService', () => ({
  listGames: mocks.listGames,
  getMyHistory: mocks.getMyHistory,
  getMyBestForGame: mocks.getMyBestForGame,
  HISTORY_WINDOW: 40,
}))
vi.mock('../../../utils/gameTombstones', () => ({
  loadDeletedGameIds: mocks.loadDeletedGameIds,
  resetDeletedGameCache: () => {},
  isDeletedGame: () => false,
}))
vi.mock('../../../hooks/useSubscription', () => ({ useSubscription: () => mocks.sub }))
vi.mock('../../../utils/dailyChallengeService', () => ({ getTodaysChallenge: mocks.getTodaysChallenge }))
vi.mock('../../../shared/components/SeoHelmet', () => ({
  default: () => null,
}))

import KnowZambiaMenu from './KnowZambiaMenu'

// The six bundled Grade 7 map games, in the order the menu shows them.
const SIX = [
  ['Provinces', 'social_know_zambia_g7'],
  ['Capitals', 'social_know_zambia_capitals_g7'],
  ['Journey', 'social_know_zambia_journey_g7'],
  ['Odd one out', 'social_know_zambia_odd_g7'],
  ['Neighbours', 'social_know_zambia_neighbours_g7'],
  ['Ceremonies', 'social_know_zambia_ceremony_g7'],
]

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={['/games/know-zambia']}>
      <KnowZambiaMenu />
    </MemoryRouter>,
  )
}

/** The menu's cards as [name, href], in page order. */
function cards() {
  return [...document.querySelectorAll('.lhx-kz-card')].map((a) => [
    a.querySelector('b').textContent,
    a.getAttribute('href'),
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.auth = { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } }
  // No live map pack, so the bundled six answer for the type — what a
  // learner has today.
  mocks.sub = { canAccessFullContent: true }
  mocks.getTodaysChallenge.mockResolvedValue({ game: null })
  mocks.listGames.mockResolvedValue([])
  mocks.getMyHistory.mockResolvedValue([])
  mocks.loadDeletedGameIds.mockResolvedValue(new Set())
})

describe('KnowZambiaMenu', () => {
  it('lists all six map games, each under its own play link', async () => {
    renderMenu()
    await screen.findByText('Provinces')

    // Six cards, in the modes' order, and each opens the SAME
    // /games/play/:id its row on the hub used to — which is what keeps a
    // game's score history, leaderboard points and daily-rotation slot its
    // own. A card that opened a different id would quietly start a new
    // history for the learner.
    expect(cards()).toEqual(SIX.map(([name, id]) => [name, `/games/play/${id}`]))

    expect(screen.getByRole('heading', { level: 1, name: 'Know Zambia' })).toBeInTheDocument()
    expect(screen.getByText('Social Studies · Grade 7')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '6 ways to play, one map' })).toBeInTheDocument()
    // Each card says what the learner does in that game.
    expect(screen.getByText('Put each province in its place')).toBeInTheDocument()
    expect(screen.getByText('Find where each ceremony is held')).toBeInTheDocument()
  })

  it('asks for the learner\'s own grade, like the hub', async () => {
    renderMenu()
    await screen.findByText('Provinces')
    expect(mocks.listGames).toHaveBeenCalledWith({ grade: 7 })
  })

  it('shows each game\'s own best score, and Play on the ones not played', async () => {
    mocks.getMyHistory.mockResolvedValue([
      { gameId: 'social_know_zambia_capitals_g7', score: 30 },
      { gameId: 'social_know_zambia_capitals_g7', score: 75 },
      // A score in another game is not a score here.
      { gameId: 'english_word_power_g7', score: 200 },
    ])
    renderMenu()

    const capitals = (await screen.findByText('Capitals')).closest('a')
    expect(within(capitals).getByText('Best 75')).toBeInTheDocument()
    const journey = screen.getByText('Journey').closest('a')
    expect(within(journey).getByText('Play')).toBeInTheDocument()
    expect(screen.getAllByText('Play')).toHaveLength(5)
    expect(screen.getByText('Pick one. Your best score is kept for each.')).toBeInTheDocument()
  })

  it('finds a best score older than the last 40 rounds', async () => {
    mocks.auth = { currentUser: { uid: 'learner-1' }, userProfile: { grade: 7 } }
    mocks.getMyHistory.mockResolvedValue(Array.from({ length: 40 }, () => ({ gameId: 'other', score: 10 })))
    mocks.getMyBestForGame.mockImplementation(async (id) => (id === 'social_know_zambia_odd_g7' ? 777 : null))
    renderMenu()
    expect(await screen.findByText(/777/)).toBeInTheDocument()
  })

  it('marks the games a free learner cannot open, and never today’s challenge', async () => {
    mocks.sub = { canAccessFullContent: false }
    mocks.getTodaysChallenge.mockResolvedValue({ game: { id: 'social_know_zambia_journey_g7' } })
    renderMenu()
    const odd = (await screen.findByText('Odd one out')).closest('a')
    expect(within(odd).getByText('Premium')).toBeInTheDocument()
    const journey = screen.getByText('Journey').closest('a')
    expect(within(journey).getByText('Play')).toBeInTheDocument()
  })

  it('leaves out a game an admin permanently deleted', async () => {
    // The six are bundled in the app, so deleting the Firestore doc alone
    // would not take a card off this page — the deleted list has to.
    mocks.loadDeletedGameIds.mockResolvedValue(new Set(['social_know_zambia_odd_g7']))
    renderMenu()
    await screen.findByText('Provinces')

    expect(screen.queryByText('Odd one out')).toBeNull()
    expect(cards()).toHaveLength(5)
    expect(screen.getByRole('heading', { level: 2, name: '5 ways to play, one map' })).toBeInTheDocument()
  })

  it('lists the live map games instead of the bundled ones when there are any', async () => {
    // Live-or-seed per type, the hub's rule: a live pack answers for the
    // type and the bundled ones stand down, so the menu cannot show a game
    // the hub's card did not count.
    mocks.listGames.mockResolvedValue([
      { id: 'kz-live-journey', title: 'Zambia: Journey', type: 'map_place', mode: 'journey', grade: 7, subject: 'social studies' },
      { id: 'kz-live-place', title: 'Know Zambia', type: 'map_place', grade: 7, subject: 'social studies' },
      // Another grade's map game is never this learner's.
      { id: 'kz-live-g6', title: 'Know Zambia', type: 'map_place', mode: 'capital', grade: 6, subject: 'social studies' },
    ])
    renderMenu()
    await screen.findByText('Provinces')

    expect(cards()).toEqual([
      ['Provinces', '/games/play/kz-live-place'],
      ['Journey', '/games/play/kz-live-journey'],
    ])
  })

  it('still lists the games when the reads fail', async () => {
    mocks.listGames.mockRejectedValue(new Error('offline'))
    mocks.getMyHistory.mockRejectedValue(new Error('offline'))
    mocks.loadDeletedGameIds.mockRejectedValue(new Error('offline'))
    renderMenu()
    await screen.findByText('Provinces')

    expect(cards()).toHaveLength(6)
  })

  it('does not promise a saved score to a signed-out visitor', async () => {
    mocks.auth = { currentUser: null, userProfile: null }
    renderMenu()
    await screen.findByText('Provinces')

    expect(screen.getByText('Pick one to start.')).toBeInTheDocument()
    expect(screen.queryByText(/best score/i)).toBeNull()
  })

  it('says so, and offers the way back, for a grade with no map game', async () => {
    mocks.auth = { currentUser: { uid: 'learner-1' }, userProfile: { grade: 4 } }
    renderMenu()

    expect(await screen.findByText('No map games for your grade yet.')).toBeInTheDocument()
    expect(document.querySelectorAll('.lhx-kz-card')).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Back to Games' })).toHaveLength(2)
  })
})
