/**
 * The stage map Spelling and Story Trail share, at the sizes it is really
 * drawn (the 2026-12-20 size check, on the live site).
 *
 * Three things were right in the markup and wrong on the glass:
 *
 *   1. On a 360px phone the header put the wide "← Back to Games" pill, the
 *      title and the star chip on ONE line. "Spelling" was cut off under the
 *      chip, and "Story Trail" broke onto two lines.
 *   2. The "Play now" label under the stage to play was painted over by that
 *      stage's own circle, which is scaled up and ringed without taking any
 *      more room.
 *   3. On a laptop Story Trail's trail was a ~340px strip: it mounts this map
 *      inside a flex column, where auto margins with no width shrink it.
 *
 * jsdom has no layout, so the rendering half checks that the header really
 * is made of the three pieces the stylesheet arranges, and the stylesheet
 * half checks the arrangement.
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import SpellingStageMap, {
  StageIntroSheet, TRAIL_ROW, TRAIL_X, chapterCounts, chapterStatus, stageMinutes, trailPath, twoStarRange,
} from './SpellingStageMap'

const CHAPTER = {
  id: 'ch1', index: 1, total: 1, title: 'Sound it out', blurb: 'Words that behave.',
  locked: false, progressPct: 0,
  nodes: [
    { id: 's1', stage: 1, state: 'current', stars: 0 },
    { id: 's2', stage: 2, state: 'locked', stars: 0 },
  ],
}
const MAP = { chapters: [CHAPTER], currentStage: 1, currentChapter: CHAPTER, totalStars: 0 }

function renderMap(props = {}) {
  return render(
    <MemoryRouter>
      <SpellingStageMap map={MAP} grade={7} onPickStage={() => {}} onPickTricky={() => {}} onExit={() => {}} {...props} />
    </MemoryRouter>,
  )
}

const css = readFileSync('src/features/games/components/spelling.css', 'utf8')
const has = (text) => expect(css).toContain(text)

describe('SpellingStageMap header', () => {
  it('is the shared page top: Back above, then the title with the stars beside it', () => {
    renderMap({ title: 'Story Trail' })
    const head = document.querySelector('header.lhx-page-top')
    expect(screen.getByRole('button', { name: 'Back to Games' })).toBe(head.children[0])
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Story Trail')
    // The title shares a line with the star chip only, never with Back, so it
    // keeps its width on a small phone.
    expect(head.children[1].contains(screen.getByRole('heading', { level: 1 }))).toBe(true)
    expect(head.children[1].contains(screen.getByLabelText('0 stars earned'))).toBe(true)
  })
})

describe('SpellingStageMap where the page opens', () => {
  const open = (currentAt) => {
    const seen = vi.fn()
    const had = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = seen
    try {
      const nodes = Array.from({ length: 6 }, (_, i) => ({
        ...CHAPTER.nodes[0], stage: i + 1, id: `s${i + 1}`,
        state: i < currentAt ? 'done' : i === currentAt ? 'current' : 'locked',
      }))
      const chapter = { ...CHAPTER, nodes }
      renderMap({ map: { ...MAP, chapters: [chapter], currentChapter: chapter, currentStage: currentAt + 1 } })
    } finally { Element.prototype.scrollIntoView = had }
    return seen
  }

  it('stays at the top for the first stages, so the title and Back are on screen', () => {
    expect(open(0)).not.toHaveBeenCalled()
  })

  it('goes down to a stage further along the trail', () => {
    expect(open(4)).toHaveBeenCalled()
  })
})

describe('SpellingStageMap stage to play', () => {
  it('marks the current stage "Start here", beside its circle', () => {
    renderMap()
    const circle = screen.getByRole('button', { name: 'Stage 1, play now' })
    expect(circle.className).toContain('is-current')
    const info = circle.nextElementSibling
    expect(info.className).toBe('lhx-sp-node-info')
    expect(info.querySelector('.lhx-sp-node-name').textContent).toBe('Stage 1')
    expect(info.querySelector('.lhx-sp-node-chip').textContent).toBe('Start here')
  })

  it('says what opens a locked stage, and keeps it out of reach', () => {
    renderMap()
    const locked = screen.getByRole('button', { name: /Stage 2, locked/ })
    expect(locked).toBeDisabled()
    expect(locked.nextElementSibling).toHaveTextContent('Opens after stage 1')
  })

  it('leaves room under the circle for everything it paints outside its box', () => {
    const rule = /\.lhx \.lhx-sp-circ\.is-current \{([^}]*)\}/.exec(css)?.[1] || ''
    const size = Number(/\.lhx \.lhx-sp-circ \{[^}]*height: (\d+)px/.exec(css)?.[1])
    const scale = Number(/transform: scale\(([\d.]+)\)/.exec(rule)?.[1])
    const ring = Number(/0 0 0 (\d+)px/.exec(rule)?.[1])
    const room = Number(/margin-bottom: (\d+)px/.exec(rule)?.[1])
    expect(size).toBe(62)
    // The scaled circle's overhang, plus the ring around it.
    expect(room).toBeGreaterThanOrEqual((size * (scale - 1)) / 2 + ring)
  })
})

describe('SpellingStageMap on a wide screen', () => {
  it('has a width of its own, so a flex-column parent cannot shrink it', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 700px)'))
    expect(wide).toMatch(/\.lhx \.lhx-sp-map \{ width: 100%; \}/)
    expect(wide).toMatch(/max-width: 620px; margin: 0 auto;/)
    // The parent that makes it necessary: Story Trail mounts the map in it.
    const page = readFileSync('src/shared/styles/learnerTheme.css', 'utf8')
    expect(/\n\.lhx-page \{[^}]*display: flex;[^}]*flex-direction: column;/.test(page)).toBe(true)
    const storyTrail = readFileSync('src/features/games/components/StoryTrailGame.jsx', 'utf8')
    expect(storyTrail).toMatch(/className=\{`lhx-page [^`]*`\}>\s*\{screen === 'map' && \(\s*<>\s*<SpellingStageMap/)
  })
})

describe('SpellingStageMap, one chapter at a time', () => {
  const done = (stage, stars, extra = {}) => ({ id: `s${stage}`, kind: 'stage', stage, state: 'done', stars, ...extra })
  const ONE = {
    id: 'ch1', index: 1, total: 3, title: 'Sound it out', blurb: 'Words that behave.',
    locked: false, progressPct: 100, nodes: [done(1, 3), done(2, 2)],
  }
  const TWO = {
    id: 'ch2', index: 2, total: 3, title: 'Double trouble', blurb: 'Double letters.',
    locked: false, progressPct: 33,
    nodes: [
      done(3, 3, { title: 'Double l and s' }),
      { id: 'tricky', kind: 'tricky', state: 'tricky', words: 4 },
      { id: 's4', kind: 'stage', stage: 4, state: 'current', stars: 0, title: 'Adding -ing' },
      { id: 's5', kind: 'stage', stage: 5, state: 'locked', stars: 0 },
    ],
  }
  const THREE = {
    id: 'ch3', index: 3, total: 3, title: 'Silent letters', blurb: '',
    locked: true, progressPct: 0,
    nodes: [{ id: 's6', kind: 'stage', stage: 6, state: 'locked', stars: 0 }],
  }
  const BIG = { chapters: [ONE, TWO, THREE], currentStage: 4, currentChapter: TWO, totalStars: 8 }
  const big = (props = {}) => renderMap({ map: BIG, ...props })

  it('opens on the chapter the learner is in, and draws only its stops', () => {
    big()
    expect(screen.getByRole('heading', { level: 2, name: 'Double trouble' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stage 4, play now' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Stage 1,/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Stage 6,/ })).toBeNull()
    const card = screen.getByRole('region', { name: 'This chapter' })
    expect(card).toHaveTextContent('Chapter 2 of 3')
    expect(card).toHaveTextContent('1 of 3 stages done')
    expect(card).toHaveTextContent('2 to go')
  })

  it('names each stop, with stars, the practice stop and the trophy', () => {
    big()
    const stages = screen.getByRole('region', { name: 'Stages in this chapter' })
    expect(stages).toHaveTextContent('Double l and s')
    expect(stages).toHaveTextContent('Adding -ing')
    expect(stages).toHaveTextContent('Stage 5')
    expect(stages).toHaveTextContent('Tricky words')
    expect(stages).toHaveTextContent('4 words to fix')
    expect(stages).toHaveTextContent('Chapter 2 trophy')
    expect(stages).toHaveTextContent('Finish all 3 stages')
    const key = screen.getByRole('list', { name: 'Key' })
    expect([...key.children].map((li) => li.textContent)).toEqual(['Done', 'Practice stop', 'Next', 'Locked'])
  })

  it('the chapter list moves to another chapter, a locked one too', () => {
    big()
    const nav = screen.getByRole('navigation', { name: 'Chapters' })
    const buttons = [...nav.querySelectorAll('button')]
    expect(buttons.map((b) => b.querySelector('.lhx-sp-chapnav-s').textContent)).toEqual(['Done', '1 of 3', 'Locked'])
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(buttons[0])
    expect(screen.getByRole('heading', { level: 2, name: 'Sound it out' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Stage 1, cleared with 3 of 3 stars/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Stages in this chapter' })).toHaveTextContent('You won it!')
    fireEvent.click(buttons[2])
    expect(screen.getByRole('button', { name: /Stage 6, locked/ })).toBeDisabled()
  })

  it('"Next up" plays the stage to play, from any chapter', () => {
    const picked = []
    big({ onPickStage: (stage, chapter) => picked.push([stage, chapter.id]), nextMeta: ['8 words', 'About 3 min'] })
    const next = screen.getByRole('region', { name: 'Next up' })
    expect(next).toHaveTextContent('Stage 4: Adding -ing')
    expect(next).toHaveTextContent('8 words')
    fireEvent.click(screen.getAllByRole('button', { name: /Sound it out/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Play stage 4' }))
    expect(picked).toEqual([[4, 'ch2']])
  })

  it('shows the grade, and the subject, line and How to play a game passes', () => {
    big({ subject: 'English', description: 'Hear a word, then build it.', howTo: ['Listen.', 'Build.', 'Check.'] })
    const about = document.querySelector('.lhx-sp-map-about')
    expect(about).toHaveTextContent('Grade 7')
    expect(about).toHaveTextContent('English')
    expect(about).toHaveTextContent('Hear a word, then build it.')
    const how = screen.getByRole('region', { name: 'How to play' })
    expect([...how.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Listen.', 'Build.', 'Check.'])
  })

  it('a map with one chapter has no chapter list, and no Next up once everything is done', () => {
    const all = { ...ONE, total: 1 }
    renderMap({ map: { chapters: [all], currentStage: null, currentChapter: all, totalStars: 5 } })
    expect(screen.queryByRole('navigation', { name: 'Chapters' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Next up' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Stages in this chapter' })).toHaveTextContent('You won it!')
  })

  it('counts a chapter and words its place in the list', () => {
    expect(chapterCounts(TWO)).toEqual({ total: 3, done: 1, left: 2 })
    expect(chapterStatus(ONE)).toBe('Done')
    expect(chapterStatus(TWO)).toBe('1 of 3')
    expect(chapterStatus(THREE)).toBe('Locked')
  })
})

describe('the trail behind the stops', () => {
  it('is one curve through each row, from track to track', () => {
    expect(trailPath(0, 0)).toBe('')
    const d = trailPath(0, 2)
    expect(d.startsWith(`M ${TRAIL_X.right} ${TRAIL_ROW / 2}`)).toBe(true)
    expect(d.match(/ C /g)).toHaveLength(2)
    expect(d.endsWith(`${TRAIL_X.right} ${2 * TRAIL_ROW + TRAIL_ROW / 2}`)).toBe(true)
    expect(d).toContain(`${TRAIL_X.left} ${TRAIL_ROW + TRAIL_ROW / 2}`)
  })

  it('is green as far as the stage to play, and dotted ahead', () => {
    const TWO = {
      id: 'c', index: 1, total: 1, title: 'T', blurb: '', locked: false, progressPct: 50,
      nodes: [
        { id: 'a', kind: 'stage', stage: 1, state: 'done', stars: 3 },
        { id: 'b', kind: 'stage', stage: 2, state: 'current', stars: 0 },
        { id: 'c', kind: 'stage', stage: 3, state: 'locked', stars: 0 },
      ],
    }
    renderMap({ map: { chapters: [TWO], currentStage: 2, currentChapter: TWO, totalStars: 3 } })
    // Three stages and the trophy: four rows.
    expect(document.querySelector('.lhx-sp-trail-ahead').getAttribute('d')).toBe(trailPath(0, 3))
    expect(document.querySelector('.lhx-sp-trail-done').getAttribute('d')).toBe(trailPath(0, 1))
    expect(document.querySelector('.lhx-sp-path').style.height).toBe(`${4 * TRAIL_ROW}px`)
  })

  it('the styles put each circle on the track the curve runs through', () => {
    has(`.lhx .lhx-sp-node.is-left > .lhx-sp-circ { left: ${TRAIL_X.left}%; }`)
    has(`.lhx .lhx-sp-node.is-right > .lhx-sp-circ { left: ${TRAIL_X.right}%; }`)
    has(`.lhx .lhx-sp-node { position: relative; height: ${TRAIL_ROW}px; margin: 0; }`)
    has('vector-effect: non-scaling-stroke;')
  })
})

describe('the stage map on a computer', () => {
  it('is two columns from 1000px, on a page Spelling and Story Trail widen', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 1000px)'))
    expect(wide).toMatch(/\.lhx \.lhx-page\.lhx-sp-wide-page \{ max-width: 1040px; \}/)
    expect(wide).toMatch(/grid-template-columns: minmax\(0, 1fr\) 340px;/)
    expect(wide).toMatch(/\.lhx-sp-stages \{ grid-column: 1; grid-row: 1 \/ span 5; \}/)
    const spelling = readFileSync('src/features/games/components/WordBuilderGame.jsx', 'utf8')
    expect(spelling).toMatch(/className=\{`lhx-page \$\{screen === 'map' \|\| screen === 'intro' \? 'lhx-sp-wide-page' : ''\}`\}/)
    const storyTrail = readFileSync('src/features/games/components/StoryTrailGame.jsx', 'utf8')
    expect(storyTrail).toMatch(/screen === 'map' \? 'lhx-sp-wide-page'/)
  })

  it('keeps Next up at the bottom of a phone screen, and a card in the column on a computer', () => {
    has('.lhx .lhx-sp-nextup {\n  position: sticky; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); z-index: 5;')
    const wide = css.slice(css.indexOf('@media (min-width: 1000px)'))
    expect(wide).toMatch(/\.lhx-sp-nextup \{\s*position: static;/)
  })
})

describe('StageIntroSheet, the start sheet before a stage', () => {
  const WORDS8 = Array.from({ length: 8 }, (_, i) => ({ word: `w${i}` }))
  const sheet = (props = {}) => render(
    <StageIntroSheet
      stage={21}
      chapter={{ title: 'Double trouble', index: 3, blurb: 'Some short words double their last letter.' }}
      words={WORDS8}
      onStart={() => {}}
      onClose={() => {}}
      {...props}
    />,
  )

  it('says how long, how to play and what each star takes', () => {
    sheet()
    const dialog = screen.getByRole('dialog', { name: 'Stage 21' })
    expect(dialog).toHaveTextContent('About 3 min')
    expect(dialog).toHaveTextContent('How to play')
    expect(dialog).toHaveTextContent('Listen to the word.')
    expect(dialog).toHaveTextContent('Tap Check. A missed word comes back later in the stage.')
    const rules = screen.getByRole('list', { name: 'How the stars work' })
    expect(rules).toHaveTextContent('All 8 right first time')
    expect(rules).toHaveTextContent('6 or 7 right first time')
    expect(rules).toHaveTextContent('Finish the stage')
    expect(screen.getByRole('img', { name: '3 stars' })).toBeInTheDocument()
  })

  it("gives Z's tip from the chapter, and no tip when the chapter has none", () => {
    const { unmount } = sheet()
    expect(screen.getByText('Tip from Z')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('Some short words double their last letter.')
    unmount()
    sheet({ chapter: { title: 'Sight words', index: 2, blurb: '' } })
    expect(screen.queryByText('Tip from Z')).toBeNull()
  })

  it('shows the best so far only once the stage has stars', () => {
    const { unmount } = sheet()
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Best so far')
    unmount()
    sheet({ best: 2 })
    expect(screen.getByRole('dialog')).toHaveTextContent('Best so far: 2 stars')
  })

  it('has a Back to the map button that closes it, and Start still starts', () => {
    let closed = 0
    let started = 0
    sheet({ onClose: () => { closed += 1 }, onStart: () => { started += 1 } })
    fireEvent.click(screen.getByRole('button', { name: 'Back to the map' }))
    expect(closed).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Start stage 21' }))
    expect(started).toBe(1)
  })

  it('the tricky words stop keeps its how to play and drops the star rules', () => {
    sheet({ stage: 'tricky', chapter: null })
    expect(screen.getByRole('dialog')).toHaveTextContent('How to play')
    expect(screen.queryByRole('list', { name: 'How the stars work' })).toBeNull()
  })

  it('works out the two-star range and the minutes from the number of words', () => {
    expect(twoStarRange(8)).toBe('6 or 7')
    expect(twoStarRange(10)).toBe('8 or 9')
    expect(twoStarRange(12)).toBe('9 to 11')
    expect(twoStarRange(4)).toBe('3')
    expect(stageMinutes(8)).toBe(3)
    expect(stageMinutes(1)).toBe(1)
    expect(stageMinutes(0)).toBe(1)
  })
})
