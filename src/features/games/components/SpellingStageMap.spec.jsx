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
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import SpellingStageMap, { StageIntroSheet, stageMinutes, twoStarRange } from './SpellingStageMap'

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
  it('is the back pill, the title and the star chip, as direct children', () => {
    renderMap({ title: 'Story Trail' })
    const head = document.querySelector('header.lhx-sp-map-head')
    const classes = [...head.children].map((node) => node.className)
    expect(classes).toEqual(['lhx-back-pill', 'lhx-sp-map-title', 'lhx-sp-starchip'])
    expect(screen.getByRole('button', { name: 'Back to Games' })).toBe(head.children[0])
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Story Trail')
  })

  it('gives the back pill a row of its own, so the title keeps the full width', () => {
    has('.lhx .lhx-sp-map-head { flex-wrap: wrap; row-gap: 6px; }')
    has('.lhx .lhx-sp-map-head > .lhx-back-pill { order: -1; }')
    // The line break between the pill and the title.
    has(".lhx .lhx-sp-map-head::after { content: ''; order: 0; flex-basis: 100%; height: 0; }")
    has('.lhx .lhx-sp-map-head > .lhx-sp-map-title,\n.lhx .lhx-sp-map-head > .lhx-sp-starchip { order: 1; }')
    // Written without `:has()`, which the old WebViews the build targets lack.
    const block = css.slice(css.indexOf('.lhx .lhx-sp-map-head { flex-wrap'), css.indexOf('.lhx .lhx-sp-starchip {'))
    expect(block).not.toContain(':has(')
  })
})

describe('SpellingStageMap stage to play', () => {
  it('labels the current stage "Play now", right under its circle', () => {
    renderMap()
    const circle = screen.getByRole('button', { name: 'Stage 1, play now' })
    expect(circle.className).toContain('is-current')
    expect(circle.nextElementSibling.className).toBe('lhx-sp-node-lab')
    expect(circle.nextElementSibling.textContent).toBe('Play now')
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
