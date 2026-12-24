/**
 * Sticker Collection — the chrome is the mockup's, the stickers are the
 * real award system. Pinned: earned state comes from the badges doc,
 * a locked sticker teaches its real unlock hint (never an invented
 * criterion), and the signed-out state invites rather than mislabels.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

// The learnerHome front door pulls the dashboard hook (and through it the
// Functions SDK); the page only needs the skeleton primitive.
vi.mock('../../learnerHome', async () => {
  const actual = await vi.importActual('../../learnerHome/components/LearnerPrimitives')
  return { SectionSkeleton: actual.SectionSkeleton }
})

let mockUser
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser }),
}))

let mockBadges
vi.mock('../../../utils/gameBadgesService', () => ({
  getMyGameBadges: () => Promise.resolve(mockBadges),
}))

import { GAME_BADGES } from '../../../data/gameBadges'
import StickerCollection from './StickerCollection'

function mount() {
  return render(
    <MemoryRouter initialEntries={['/games/stickers']}>
      <StickerCollection />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockUser = { uid: 'u1' }
  mockBadges = { byId: { 'first-game': { awardedAt: 1 } }, userId: 'u1' }
})

describe('StickerCollection', () => {
  it('renders every registry badge, earned from the badges doc', async () => {
    mount()
    expect(await screen.findByText(`You have won 1 of ${GAME_BADGES.length} stickers.`)).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(GAME_BADGES.length)
    expect(items.filter((li) => li.className.includes('is-earned'))).toHaveLength(1)
  })

  it('an earned sticker shows its icon and description; one not won yet shows its grey icon, a lock and the real hint', async () => {
    mount()
    await screen.findByText('First Game')
    const items = screen.getAllByRole('listitem')
    const earned = items.find((li) => li.className.includes('is-earned'))
    expect(earned.textContent).toContain('🌱')
    expect(earned.textContent).toContain('Played your very first learning game.')
    const locked = items.find((li) => li.className.includes('is-locked'))
    expect(locked.textContent).toContain('Not won yet.')
    expect(locked.querySelector('.lhx-sticker.is-off .lhx-sticker-mark svg')).not.toBeNull()
    expect(GAME_BADGES.some((b) => locked.textContent.includes(b.icon))).toBe(true)
    // The registry's own hint — an unlock the learner can actually perform.
    const hints = GAME_BADGES.map((b) => b.hint)
    expect(hints.some((h) => locked.textContent.includes(h))).toBe(true)
  })

  it('puts won ones first and names the next one to win, with a way to play', async () => {
    mockBadges = { byId: { [GAME_BADGES[3].id]: { awardedAt: 1 } }, userId: 'u1' }
    mount()
    const next = await screen.findByRole('region', { name: 'Next to win' })
    expect(next.textContent).toContain(GAME_BADGES[0].name)
    expect(next.textContent).toContain(GAME_BADGES[0].hint)
    expect(next.querySelector('button').textContent).toBe('Pick a game')
    const items = screen.getAllByRole('listitem')
    expect(items[0].className).toContain('is-earned')
    expect(items[0].textContent).toContain(GAME_BADGES[3].name)
    expect(items[0].querySelector('.lhx-sticker').className).toContain(`is-${GAME_BADGES[3].tier}`)
  })

  it('a failed read never says a learner has won nothing', async () => {
    mockBadges = Promise.reject(new Error('unavailable'))
    mockBadges.catch(() => {})
    mount()
    expect(await screen.findByText(/We couldn’t load the stickers you have won/)).toBeInTheDocument()
    expect(screen.queryByText(/You have won/)).toBeNull()
    expect(screen.queryByText('Not won yet.')).toBeNull()
  })

  it('invites sign-in instead of claiming zero progress when signed out', async () => {
    mockUser = null
    mockBadges = { byId: {}, userId: null }
    mount()
    expect(await screen.findByText(/Sign in to start collecting/)).toBeInTheDocument()
    expect(screen.queryByText(/0 of/)).toBeNull()
  })
})
