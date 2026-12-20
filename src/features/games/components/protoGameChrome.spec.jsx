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

import { MemoryRouter } from 'react-router-dom'
import { GameTopBar, QLine, WinScreen, ZED_POSES, ZSays, gameTags } from './protoGameChrome'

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

  it('draws no score when a round has no points of its own', () => {
    render(<GameTopBar onExit={() => {}} done={3} total={10} label="Word 4 of 10" />)
    expect(document.querySelector('.lhx-nt-score')).toBeNull()
    expect(screen.getByText('Word 4 of 10')).toBeInTheDocument()
    // A score of 0 is still a score.
    render(<GameTopBar onExit={() => {}} done={0} total={10} score={0} />)
    expect(screen.getByText('⭐ 0')).toHaveClass('lhx-nt-score')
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

describe('ZSays', () => {
  it('stands Z beside the feedback and keeps the feedback as it was', () => {
    render(
      <ZSays tone="no">
        <div className="lhx-wp-feedback is-no" role="status">Not quite.</div>
      </ZSays>,
    )
    const feedback = screen.getByRole('status')
    expect(feedback).toHaveTextContent('Not quite.')
    const wrap = feedback.closest('.lhx-zs')
    expect(wrap).toHaveClass('is-no')
    const z = wrap.querySelector('img.lhx-zs-z')
    expect(z).toHaveAttribute('src', ZED_POSES.no)
    // Decoration: the bubble's words carry the meaning.
    expect(z).toHaveAttribute('alt', '')
  })

  it('has a pose for right, wrong and a plain note, and falls back to the note', () => {
    const { container, rerender } = render(<ZSays tone="ok"><p>Right!</p></ZSays>)
    expect(container.querySelector('img')).toHaveAttribute('src', ZED_POSES.ok)
    rerender(<ZSays tone="say"><p>Tap a name.</p></ZSays>)
    expect(container.querySelector('img')).toHaveAttribute('src', ZED_POSES.say)
    rerender(<ZSays tone="something-else"><p>Tap a name.</p></ZSays>)
    expect(container.querySelector('.lhx-zs')).toHaveClass('is-say')
    expect(container.querySelector('img')).toHaveAttribute('src', ZED_POSES.say)
  })
})

describe('every game has Z say the answer feedback', () => {
  // A scan of the source, in the same spirit as test-no-game-countdown: a
  // behaviour test proves the bubble on the path it drives, not on a screen
  // it never reached. Each feedback block an engine draws must sit in a ZSays.
  const engines = {
    'WordPowerGame.jsx': /className=\{`lhx-wp-feedback /g,
    'LabelItGame.jsx': /className=\{`lhx-wp-feedback /g,
    'PunctuationProGame.jsx': /className="lhx-wp-feedback is-no" role="status"/g,
    'MeaningMatchGame.jsx': /className="lhx-wp-feedback is-(ok|no)" role="status"/g,
    'StoryTrailGame.jsx': /className=\{`lhx-wp-feedback /g,
    'KnowZambiaModes.jsx': /className=\{`lhx-kz-fb /g,
    'FractionLadderGame.jsx': /className=\{`lhx-fl-fb /g,
  }
  for (const [file, blocks] of Object.entries(engines)) {
    it(`${file}`, () => {
      const source = readFileSync(`src/features/games/components/${file}`, 'utf8')
      const drawn = (source.match(blocks) || []).length
      // Z also says things that are not answer feedback (Story Trail's tip
      // before reading, tone "say"); those are not what is counted here.
      const wrapped = (source.match(/<ZSays (?!tone="say")/g) || []).length
      expect(drawn).toBeGreaterThan(0)
      expect(wrapped).toBe(drawn)
    })
  }
})

describe('the Next button', () => {
  it('is orange, not green', () => {
    const next = rule('.lhx-wp-next')
    expect(next).toMatch(/var\(--lhx-coral1\), var\(--lhx-coral2\)/)
    expect(next).not.toMatch(/green/)
  })
})

describe('QLine', () => {
  it('draws a Q badge the eye sees and a screen reader skips, then the question', () => {
    const { container } = render(<QLine n={3}>Which gas do plants take in?</QLine>)
    const badge = container.querySelector('.lhx-qbadge')
    expect(badge).toHaveTextContent('Q3')
    expect(badge).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('Which gas do plants take in?')).toHaveClass('lhx-qtext')
    expect(container.firstChild.tagName).toBe('P')
  })

  it('can be a heading, keeps a class it is given, and drops the badge with no number', () => {
    const { container } = render(<QLine as="h2" className="lhx-st-q-text">Who had the idea?</QLine>)
    expect(container.firstChild.tagName).toBe('H2')
    expect(container.firstChild).toHaveClass('lhx-qline', 'lhx-st-q-text')
    expect(container.querySelector('.lhx-qbadge')).toBeNull()
  })

  it('the badge is orange', () => {
    expect(rule('.lhx-qbadge')).toMatch(/var\(--lhx-coral1\), var\(--lhx-coral2\)/)
  })
})

describe('every question game letters its answers and shows the Q badge', () => {
  // A source scan again: the games reach these screens by different paths,
  // and one that forgot its letters would still pass its own behaviour tests.
  const read = (file) => readFileSync(`src/features/games/components/${file}`, 'utf8')
  for (const file of ['WordPowerGame.jsx', 'PunctuationProGame.jsx', 'LabelItGame.jsx', 'StoryTrailGame.jsx']) {
    it(`${file}`, () => {
      const source = read(file)
      expect(source).toMatch(/<QLine /)
      expect(source).toMatch(/className="lhx-opt-letter" aria-hidden="true"/)
    })
  }
  it('FractionLadderGame.jsx', () => {
    expect(read('FractionLadderGame.jsx')).toMatch(/className="lhx-qbadge" aria-hidden="true"/)
  })
})

describe('WinScreen', () => {
  const win = (props = {}) => render(
    <MemoryRouter>
      <WinScreen stars={2} title="Stage 6 done!" sub="4 of 5 questions right first time" score={40} onContinue={() => {}} {...props} />
    </MemoryRouter>,
  )
  const points = () => document.querySelector('.lhx-win-points')

  it('shows Z, the stars, the points and a way to the leaderboard', () => {
    win({ saved: true })
    expect(document.querySelector('.lhx-win-z')).toHaveAttribute('src', ZED_POSES.ok)
    expect(screen.getByLabelText('2 of 3 stars')).toBeInTheDocument()
    expect(points()).toHaveTextContent('+40 points')
    expect(points()).toHaveTextContent("Added to this week's leaderboard")
    expect(screen.getByRole('link', { name: 'See the leaderboard' })).toHaveAttribute('href', '/games/leaderboard')
    expect(screen.getByRole('button', { name: 'CONTINUE ▸' })).toBeInTheDocument()
  })

  it('does not say the points were added until the score is saved', () => {
    win()
    expect(points()).toHaveTextContent('+40 points')
    expect(points()).not.toHaveTextContent('leaderboard')
  })

  it('a practice round promises no points and still shows its score', () => {
    win({ xp: 0, saved: true, score: 40 })
    expect(points()).toHaveTextContent('+0 points')
    expect(points()).not.toHaveTextContent('Added')
    expect(points()).toHaveTextContent("This round's score: 40")
  })

  it('Z cheers for two stars or more and urges on for fewer', () => {
    win({ stars: 1 })
    expect(document.querySelector('.lhx-win-z')).toHaveAttribute('src', ZED_POSES.go)
  })

  it('keeps an engine button under Continue, and can leave the leaderboard link out', () => {
    win({ leaderboard: false, children: <button type="button">Practise this stage again</button> })
    expect(screen.getByRole('button', { name: 'Practise this stage again' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See the leaderboard' })).toBeNull()
  })

  it('every engine tells the end screen whether the score was saved', () => {
    for (const file of ['FractionLadderGame', 'KnowZambiaGame', 'LabelItGame', 'MeaningMatchGame', 'NumberTargetGame', 'PunctuationProGame', 'StoryTrailGame', 'WordPowerGame']) {
      const source = readFileSync(`src/features/games/components/${file}.jsx`, 'utf8')
      expect(source, file).toMatch(/<WinScreen\n\s+saved=\{/)
    }
  })
})
