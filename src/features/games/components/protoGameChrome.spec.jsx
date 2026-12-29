/**
 * The top bar every game round shares (GameTopBar).
 *
 * It was a tall indigo band with white text; the games mock-up draws a thin
 * orange bar on the page's own background, with the place in the round over
 * the bar and the game and stage as tags under it. These tests hold that
 * shape, and hold the one thing the mock-up drew that the app must not have:
 * a clock (see scripts/test-no-game-countdown.mjs).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'

import { MemoryRouter } from 'react-router-dom'

const learner = (guardian) => ({ role: 'learner', grade: 7, isMinor: true, guardian: { effective: guardian } })
const mocks = vi.hoisted(() => ({ profile: null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, userProfile: mocks.profile }),
}))
beforeEach(() => { mocks.profile = learner({ approved: true }) })

import { handleBackPress } from '../../../shared/utils/backHandlerCore'
import { GameTopBar, KeepInView, QLine, WinScreen, ZSays, buildSaveNote, gameTags } from './protoGameChrome'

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

  it('asks before leaving once there is something to lose', () => {
    const onExit = vi.fn()
    render(<GameTopBar onExit={onExit} done={1} total={5} score={10} askLeave />)
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    expect(onExit).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Leave this game?' })).toHaveTextContent('This round will not be saved.')
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leave the round' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('the phone\'s back button asks the same question', () => {
    const { rerender } = render(<GameTopBar onExit={() => {}} done={0} total={5} score={0} />)
    // Nothing answered yet: the press is left to history.
    expect(handleBackPress()).toBe(false)
    rerender(<GameTopBar onExit={() => {}} done={1} total={5} score={10} askLeave />)
    let handled
    act(() => { handled = handleBackPress() })
    expect(handled).toBe(true)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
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
  it('is a thin green bar on the page background, not the indigo band', () => {
    const head = rule('.lhx-nt-head')
    expect(head).not.toMatch(/gradient|#4a4fc9|#7c8bf5/)
    expect(head).toMatch(/color: var\(--lhx-ink\)/)
    expect(rule('.lhx-nt-progressbar')).toMatch(/height: 10px/)
    expect(rule('.lhx-nt-progressbar i')).toMatch(/background: var\(--lhx-green\)/)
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
  it('stands Zing beside the feedback and keeps the feedback as it was', () => {
    render(
      <ZSays tone="no">
        <div className="lhx-wp-feedback is-no" role="status">Not quite.</div>
      </ZSays>,
    )
    const feedback = screen.getByRole('status')
    expect(feedback).toHaveTextContent('Not quite.')
    const wrap = feedback.closest('.lhx-zs')
    expect(wrap).toHaveClass('is-no')
    const zing = wrap.querySelector('.lhx-zs-z')
    expect(zing).toHaveAttribute('data-act', 'again')
    // Decoration: the bubble's words carry the meaning.
    expect(zing).toHaveAttribute('aria-hidden', 'true')
  })

  it('has a move for right, wrong and a plain note, and falls back to the note', () => {
    const { container, rerender } = render(<ZSays tone="ok"><p>Right!</p></ZSays>)
    expect(container.querySelector('[data-act]')).toHaveAttribute('data-act', 'right')
    rerender(<ZSays tone="say"><p>Tap a name.</p></ZSays>)
    expect(container.querySelector('[data-act]')).toHaveAttribute('data-act', 'ready')
    rerender(<ZSays tone="something-else"><p>Tap a name.</p></ZSays>)
    expect(container.querySelector('.lhx-zs')).toHaveClass('is-say')
    expect(container.querySelector('[data-act]')).toHaveAttribute('data-act', 'ready')
  })
})

describe('keeping the feedback and the next question on the screen', () => {
  // jsdom has no layout and no scrollIntoView, so the calls are recorded.
  let calls
  beforeEach(() => {
    calls = []
    Element.prototype.scrollIntoView = function scrollIntoView(how) { calls.push([this.className, how.block]) }
  })
  afterEach(() => { delete Element.prototype.scrollIntoView; vi.restoreAllMocks() })

  it('a right or wrong bubble brings itself into view; a plain note does not', () => {
    render(<ZSays tone="no"><p>Not quite.</p></ZSays>)
    expect(calls).toEqual([['lhx-zs is-no', 'nearest']])
    render(<ZSays tone="say"><p>Tap a name.</p></ZSays>)
    render(<ZSays tone="ok" still><p>Right!</p></ZSays>)
    expect(calls).toHaveLength(1)
  })

  it('KeepInView moves only when its key changes', () => {
    const { rerender } = render(<KeepInView when="" className="box">a</KeepInView>)
    expect(calls).toEqual([])
    rerender(<KeepInView when="q1" className="box">a</KeepInView>)
    rerender(<KeepInView when="q1" className="box">b</KeepInView>)
    expect(calls).toEqual([['box', 'nearest']])
  })

  it('a new question goes back to the top, and only when the top is off the screen', () => {
    const top = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 20 })
    const page = (n) => <div className="lhx-page"><QLine n={n}>Question</QLine></div>
    const { rerender } = render(page(1))
    rerender(page(2))
    expect(calls).toEqual([])
    top.mockReturnValue({ top: -300 })
    rerender(page(3))
    expect(calls).toEqual([['lhx-page', 'start']])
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
    // It is the shared orange button in every game; the games' own rule only
    // places it.
    expect(rule('.lhx-wp-next')).not.toMatch(/background|color/)
    for (const file of ['WordPowerGame.jsx', 'PunctuationProGame.jsx', 'LabelItGame.jsx', 'StoryTrailGame.jsx', 'KnowZambiaModes.jsx']) {
      const source = readFileSync(`src/features/games/components/${file}`, 'utf8')
      expect(source, file).toMatch(/lhx-btn lhx-btn-primary lhx-btn-block lhx-wp-next/)
      expect(source, file).not.toMatch(/className="lhx-wp-next/)
    }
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

  it('the badge is the orange white words can be read on', () => {
    expect(rule('.lhx-qbadge')).toMatch(/background: var\(--lhx-action\); color: var\(--lhx-action-ink\)/)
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

  it('shows the stars, the points and a way to the leaderboard', () => {
    win({ saved: true })
    expect(screen.getByLabelText('2 of 3 stars')).toBeInTheDocument()
    expect(points()).toHaveTextContent('+40 points')
    expect(points()).toHaveTextContent("Added to this week's leaderboard")
    expect(screen.getByRole('link', { name: 'See the leaderboard' })).toHaveAttribute('href', '/games/leaderboard')
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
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

  it('keeps the way out in sight and never behind "More"', () => {
    // Three choices: the orange one, one white one, and the way out as the
    // quiet link. The leaderboard link is the thing that waits.
    win({ onPlayAgain: () => {}, onExit: () => {} })
    const more = document.querySelector('.lhx-finish details.lhx-finish-more')
    expect([...more.querySelectorAll('.lhx-btn')].map((b) => b.textContent)).toEqual(['See the leaderboard'])
    const exit = screen.getByRole('button', { name: 'Back to Games' })
    expect(more.contains(exit)).toBe(false)
  })

  it('has one orange button and the rest plain, all the full width, then the answers', () => {
    win({ onPlayAgain: () => {}, onExit: () => {}, study: { to: '/study-topic', label: 'Read about it' }, missed: [{ q: 'Capital of Zambia', a: 'Lusaka' }] })
    const buttons = [...document.querySelectorAll('.lhx-finish .lhx-btn')]
    // Two buttons in sight; the rest is behind "More", closed until tapped,
    // and the way out is the quiet link beside it.
    expect(buttons.map((b) => b.textContent)).toEqual(['Continue', 'Play again', 'Read about it', 'See the leaderboard', 'Back to Games'])
    const more = document.querySelector('.lhx-finish details.lhx-finish-more')
    expect(more.open).toBe(false)
    expect([...more.querySelectorAll('.lhx-btn')].map((b) => b.textContent)).toEqual(['Read about it', 'See the leaderboard'])
    expect(buttons.filter((b) => b.classList.contains('lhx-btn-primary'))).toHaveLength(1)
    expect(buttons.every((b) => b.classList.contains('lhx-btn-block'))).toBe(true)
    expect(buttons.at(-1).compareDocumentPosition(screen.getByText('Lusaka')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('keeps an engine button under Continue, and can leave the leaderboard link out', () => {
    win({ leaderboard: false, children: <button type="button">Practise this stage again</button> })
    expect(screen.getByRole('button', { name: 'Practise this stage again' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See the leaderboard' })).toBeNull()
  })

  it('a child waiting for approval is told how to join the leaderboard, not that they are on it', () => {
    mocks.profile = learner({ approved: false })
    win({ saved: true })
    expect(points()).not.toHaveTextContent('Added to')
    expect(points()).toHaveTextContent(/after your parent or guardian approves/)
    expect(screen.getByRole('link', { name: 'See how' })).toHaveAttribute('href', '/settings/guardian')
  })

  it('a refused score never blames the connection of a child waiting for approval', () => {
    const note = buildSaveNote({ signedIn: true, saveResult: { ok: false, reason: 'permission-denied', standing: 'pending' } })
    expect(note).toMatch(/after your parent or guardian approves/)
    expect(note).not.toMatch(/connection/)
    expect(buildSaveNote({ signedIn: true, saveResult: { ok: false, reason: 'unavailable', standing: 'shown' } })).toMatch(/connection/)
  })

  it('a round with nothing right gets no confetti and no praise, and Play again comes first', () => {
    const onPlayAgain = vi.fn()
    win({ nothingRight: true, onPlayAgain, title: 'Amazing!', missed: [{ q: 'Capital of Zambia', a: 'Lusaka' }] })
    expect(document.querySelector('.lhx-confetti')).toBeNull()
    expect(screen.queryByText('Amazing!')).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'Good try. Let’s go again' })).toBeInTheDocument()
    expect(screen.getByText('Lusaka')).toBeInTheDocument()
    const again = screen.getByRole('button', { name: 'Play again' })
    expect(again).toHaveClass('lhx-btn-primary')
    fireEvent.click(again)
    expect(onPlayAgain).toHaveBeenCalledTimes(1)
  })

  it('offers another go, the missed answers and the notes', () => {
    win({ onPlayAgain: () => {}, missed: [{ q: '2 + 2', a: '4' }], study: { to: '/study-topic?subject=mathematics', label: 'Study this topic' } })
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Look at these again' })).toHaveTextContent('4')
    expect(screen.getByRole('link', { name: 'Study this topic' })).toHaveAttribute('href', '/study-topic?subject=mathematics')
  })

  it('does not send a signed-out visitor to notes they cannot open', () => {
    mocks.profile = null
    win({ study: { to: '/notes', label: 'Study this topic' } })
    expect(screen.queryByRole('link', { name: 'Study this topic' })).toBeNull()
  })

  it('every engine tells the end screen whether the score was saved', () => {
    for (const file of ['FractionLadderGame', 'KnowZambiaGame', 'LabelItGame', 'MeaningMatchGame', 'NumberTargetGame', 'PunctuationProGame', 'StoryTrailGame', 'WordPowerGame']) {
      const source = readFileSync(`src/features/games/components/${file}.jsx`, 'utf8')
      expect(source, file).toMatch(/<WinScreen\n\s+saved=\{/)
      // …and where to study the topic.
      expect(source, file).toMatch(/study=\{/)
    }
  })
})

describe('leaving a game', () => {
  it('no games screen pushes /games: the way out steps back, or takes the page’s place', () => {
    // A pushed "Back to games" is how the phone's back button walked a learner
    // through every game they had finished (shared/utils/navHistoryCore.js).
    const dirs = ['src/features/games/components', 'src/features/games/pages']
    for (const dir of dirs) {
      for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsx') && !f.endsWith('.spec.jsx'))) {
        expect(readFileSync(`${dir}/${file}`, 'utf8'), file).not.toMatch(/navigate\(['"]\/games['"]\)/)
      }
    }
  })
})
