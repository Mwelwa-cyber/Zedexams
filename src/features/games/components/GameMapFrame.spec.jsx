/**
 * GameMapFrame: the learner's menu beside a game's map on a computer.
 *
 * The games with a map mount bare, so a learner on a computer lost the side
 * menu the moment they opened one. The games mock-up draws the MAP screens
 * with the menu and the ROUNDS without it. These pin the three things that
 * decision consists of:
 *
 *   1. a round is always the bare frame, on any screen;
 *   2. a map on a phone is the bare frame too (its Play button owns the
 *      bottom of the screen), and the menu's code is never even fetched;
 *   3. a map on a computer is the learner shell's own root, with the same
 *      menu, the learner's menu colour and the three things the shell hands
 *      the menu.
 *
 * And one thing it must never do: remount the game when the menu comes or
 * goes. A map → round → map trip would otherwise throw the game's state away.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

let authValue = { currentUser: null, userProfile: null }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => authValue }))

// Counted so a test can say the menu's code was never fetched.
const { menuLoaded } = vi.hoisted(() => ({ menuLoaded: vi.fn() }))
vi.mock('../../learnerHome/index.js', () => {
  menuLoaded()
  return {
    LearnerBottomNav: ({ grade, learnerRoutesOpen, homePath }) => (
      <nav
        aria-label="Learner navigation"
        data-grade={String(grade)}
        data-open={String(learnerRoutesOpen)}
        data-home={String(homePath)}
      />
    ),
  }
})

import GameMapFrame, { MENU_MIN_WIDTH } from './GameMapFrame'
import { MENU_COLOUR_KEY } from '../../../shared/utils/learnerMenuColour.js'

/** Say how wide the screen is. jsdom has no matchMedia of its own. */
function screenIs(width) {
  window.matchMedia = vi.fn((query) => {
    const min = Number(/min-width: (\d+)px/.exec(query)?.[1])
    return {
      matches: width >= min,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
  })
}

const root = () => document.querySelector('.lhx')
const menu = () => screen.queryByRole('navigation', { name: 'Learner navigation' })

beforeEach(() => {
  menuLoaded.mockClear()
  window.localStorage.clear()
  authValue = { currentUser: null, userProfile: null }
})
afterEach(() => {
  delete window.matchMedia
})

describe('GameMapFrame', () => {
  it('shows the menu from the same width the learner pages do', () => {
    expect(MENU_MIN_WIDTH).toBe(1000)
  })

  it('a round is the bare frame on any screen', () => {
    screenIs(1440)
    render(<GameMapFrame><p>round</p></GameMapFrame>)
    expect(root().className).toBe('lhx lhx-bare')
    expect(menu()).toBeNull()
    expect(screen.getByText('round')).toBeInTheDocument()
  })

  it('a map on a phone is the bare frame, and the menu is never fetched', async () => {
    screenIs(390)
    render(<GameMapFrame menu><p>map</p></GameMapFrame>)
    expect(root().className).toBe('lhx lhx-bare')
    await Promise.resolve()
    expect(menu()).toBeNull()
    expect(menuLoaded).not.toHaveBeenCalled()
  })

  it('a device with no matchMedia at all gets the bare frame', () => {
    render(<GameMapFrame menu><p>map</p></GameMapFrame>)
    expect(root().className).toBe('lhx lhx-bare')
    expect(menu()).toBeNull()
  })

  it('a map on a computer is the learner shell\'s root with the menu beside it', async () => {
    screenIs(1280)
    authValue = { currentUser: { uid: 'learner-1' }, userProfile: { role: 'learner', grade: 7 } }
    render(<GameMapFrame menu><p>map</p></GameMapFrame>)
    // Not bare: `.lhx` alone is what reserves the sidebar's gutter.
    expect(root().classList.contains('lhx-bare')).toBe(false)
    expect(root().classList.contains('lhx-game-map')).toBe(true)
    // New learners get Light navy, as in the shell.
    expect(root().classList.contains('zs-menu-navy')).toBe(true)
    const nav = await screen.findByRole('navigation', { name: 'Learner navigation' })
    expect(nav.getAttribute('data-grade')).toBe('7')
    expect(nav.getAttribute('data-open')).toBe('true')
    expect(screen.getByText('map')).toBeInTheDocument()
  })

  it('wears the menu colour the learner chose in Settings', () => {
    screenIs(1280)
    window.localStorage.setItem(MENU_COLOUR_KEY, 'orange')
    render(<GameMapFrame menu><p>map</p></GameMapFrame>)
    expect(root().classList.contains('zs-menu-orange')).toBe(true)
    expect(root().classList.contains('zs-menu-navy')).toBe(false)
  })

  it('a signed-out visitor gets the menu with no grade', async () => {
    screenIs(1280)
    render(<GameMapFrame menu><p>map</p></GameMapFrame>)
    const nav = await screen.findByRole('navigation', { name: 'Learner navigation' })
    expect(nav.getAttribute('data-grade')).toBe('null')
    expect(nav.getAttribute('data-open')).toBe('true')
  })

  it('does not remount the game when the menu comes and goes', async () => {
    screenIs(1280)
    const view = render(<GameMapFrame menu><p data-testid="game">game</p></GameMapFrame>)
    await screen.findByRole('navigation', { name: 'Learner navigation' })
    const before = screen.getByTestId('game')
    const frame = root()
    // Map → round.
    view.rerender(<GameMapFrame><p data-testid="game">game</p></GameMapFrame>)
    expect(menu()).toBeNull()
    expect(root().className).toBe('lhx lhx-bare')
    expect(screen.getByTestId('game')).toBe(before)
    expect(root()).toBe(frame)
    // Round → map.
    view.rerender(<GameMapFrame menu><p data-testid="game">game</p></GameMapFrame>)
    await screen.findByRole('navigation', { name: 'Learner navigation' })
    expect(screen.getByTestId('game')).toBe(before)
  })
})
