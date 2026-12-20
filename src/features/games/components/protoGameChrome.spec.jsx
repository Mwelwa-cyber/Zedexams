/**
 * The top bar every game round shares (GameTopBar).
 *
 * It was a tall indigo band with white text; the games mock-up draws a thin
 * orange bar on the page's own background, with the place in the round over
 * the bar and the game and stage as tags under it. These tests hold that
 * shape, and hold the one thing the mock-up drew that the app must not have:
 * a clock (see scripts/test-no-game-countdown.mjs).
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

import { GameTopBar, gameTags } from './protoGameChrome'

const css = readFileSync('src/features/games/gamesProto.css', 'utf8')
const rule = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1] || ''
}

describe('GameTopBar', () => {
  it('shows where the learner is over the bar, and the points beside it', () => {
    render(<GameTopBar onExit={() => {}} done={2} total={10} score={40} label="Question 3 of 10" />)
    expect(screen.getByText('Question 3 of 10')).toHaveClass('lhx-nt-label')
    const bar = screen.getByRole('progressbar', { name: '2 of 10 done' })
    expect(bar).toHaveAttribute('aria-valuenow', '2')
    expect(bar).toHaveAttribute('aria-valuemax', '10')
    expect(bar.firstChild).toHaveStyle({ width: '20%' })
    expect(screen.getByText('⭐ 40')).toHaveClass('lhx-nt-score')
  })

  it('shows the game and the stage as tags, and drops blank or repeated ones', () => {
    render(
      <GameTopBar
        onExit={() => {}}
        done={0}
        total={5}
        score={0}
        tags={['Story Trail', '', null, 'Stage 6', 'story trail', undefined]}
      />,
    )
    const tags = [...document.querySelectorAll('.lhx-nt-tag')].map((el) => el.textContent)
    expect(tags).toEqual(['Story Trail', 'Stage 6'])
  })

  it('draws no label row and no tag row when a game passes neither', () => {
    render(<GameTopBar onExit={() => {}} done={0} total={5} score={0} />)
    expect(document.querySelector('.lhx-nt-label')).toBeNull()
    expect(document.querySelector('.lhx-nt-tags')).toBeNull()
  })

  it('still leaves the round and still mutes', () => {
    const onExit = vi.fn()
    render(<GameTopBar onExit={onExit} done={0} total={5} score={0} label="Word 1 of 5" />)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /^(Mute|Unmute) game sounds$/ })).toBeInTheDocument()
  })

  it('has no clock: the solo games are not timed', () => {
    render(<GameTopBar onExit={() => {}} done={1} total={5} score={0} label="Question 2 of 5" />)
    expect(document.querySelector('[role="timer"]')).toBeNull()
    expect(document.querySelector('.lhx-nt-top').textContent).not.toMatch(/\d\d:\d\d/)
  })
})

describe('gameTags', () => {
  it('keeps the order, trims, and survives a missing list', () => {
    expect(gameTags([' Number Path ', 'Level 3'])).toEqual(['Number Path', 'Level 3'])
    expect(gameTags(undefined)).toEqual([])
    expect(gameTags('Number Path')).toEqual([])
  })
})

describe('the top bar styles', () => {
  it('is a thin orange bar on the page background, not the indigo band', () => {
    const head = rule('.lhx-nt-head')
    expect(head).not.toMatch(/gradient|#4a4fc9|#7c8bf5/)
    expect(head).toMatch(/color: var\(--lhx-ink\)/)
    expect(rule('.lhx-nt-progressbar')).toMatch(/height: 10px/)
    expect(rule('.lhx-nt-progressbar i')).toMatch(/#ff8a3d, #f06122/)
  })

  it('keeps the two round buttons big enough to tap', () => {
    const button = rule('.lhx-nt-x')
    expect(button).toMatch(/width: 44px/)
    expect(button).toMatch(/height: 44px/)
  })

  it('cuts a long label short before it can push the points off the screen', () => {
    const label = rule('.lhx-nt-label')
    expect(label).toMatch(/white-space: nowrap/)
    expect(label).toMatch(/text-overflow: ellipsis/)
  })
})
