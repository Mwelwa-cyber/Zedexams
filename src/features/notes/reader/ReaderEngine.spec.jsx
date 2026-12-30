/**
 * Behaviour tests for the prototype-v3 note reader engine, driven by the
 * Conjunctions demo fixture (the prototype's working note): Learn-mode
 * paced reveal, keyword word-sheet, YOUR TURN practice, SECTION CHECK
 * remediation with retry, Revise mode visibility, and the label diagram
 * (tap-to-place path + scoring).
 */
import { describe, it, expect, vi } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ReaderEngine from './ReaderEngine'
import LabelDiagram from './LabelDiagram'
import { labelScoreLine } from './readerCore'
import { CONJUNCTIONS_NOTE, CONJUNCTIONS_BLOCKS } from './fixtures/conjunctionsDemo'

function renderEngine(props = {}) {
  return render(
    <MemoryRouter>
      <ReaderEngine
        note={{ title: CONJUNCTIONS_NOTE.title, kicker: CONJUNCTIONS_NOTE.kicker }}
        blocks={CONJUNCTIONS_BLOCKS}
        onBack={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

describe('ReaderEngine', () => {
  it('renders the header with a real reading-time meta line', () => {
    renderEngine()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Conjunctions')
    expect(screen.getByText(CONJUNCTIONS_NOTE.kicker)).toBeInTheDocument()
    // The number of sections is said once, on the bar at the top.
    expect(screen.getByText(/^\d+ min read$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /See all 3 sections/ })).toBeInTheDocument()
  })

  it('Learn mode paces the note: sections reveal behind Continue', () => {
    renderEngine()
    // Intro paragraph is visible; section 1's heading is not yet.
    expect(screen.getByText(/works like glue/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Coordinating — joining equals/ })).toBeNull()
    const begin = screen.getByRole('button', { name: /let's begin/i })
    fireEvent.click(begin)
    expect(screen.getByRole('heading', { name: /Coordinating — joining equals/ })).toBeInTheDocument()
    // Later sections stay hidden until their own Continue.
    expect(screen.queryByRole('heading', { name: /Subordinating — one idea/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('heading', { name: /Conjunction pairs — words that work as a team/ })).toBeInTheDocument()
    // Fully revealed → no Continue button remains.
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull()
  })

  it('keypoints are hidden in Learn and shown in Revise; practice inverts', () => {
    renderEngine()
    expect(screen.queryByText(/KEY POINTS/)).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: /revise/i }))
    // Whole note at once, no pacing.
    expect(screen.queryByRole('button', { name: /let's begin/i })).toBeNull()
    expect(screen.getAllByText(/KEY POINTS/).length).toBe(3)
    // Practice surfaces are revision-hidden.
    expect(screen.queryByText(/YOUR TURN/)).toBeNull()
    expect(screen.queryByText(/SECTION CHECK/)).toBeNull()
    expect(screen.queryByText(/Tap to see the answer/)).toBeNull()
  })

  it('Revise hoists the key points above the note body', () => {
    const { container } = renderEngine({ initialMode: 'revise' })
    const kps = container.querySelectorAll('.lhx-keypoints')
    expect(kps.length).toBe(3)
    // The first thing under the header is a key-points card, not the
    // note's opening paragraph — Revise leads with the summary.
    const body = container.querySelector('.lhx-page > div:last-of-type')
    expect(body.firstElementChild).toHaveClass('lhx-keypoints')
    // Hoisted, not re-entered: the words are the authored ones.
    expect(screen.getAllByText(/Pairs always travel together/).length).toBe(1)
  })

  it('Revise collapses the exercises into a closed accordion, not out of existence', () => {
    renderEngine({ initialMode: 'revise' })
    const head = screen.getByRole('button', { name: /practice these later/i })
    expect(head).toHaveAttribute('aria-expanded', 'false')
    // The fixture has 4 practice + 3 section-check blocks.
    expect(screen.getByText('7 exercises')).toBeInTheDocument()
    // Closed → the questions are not on the page at all.
    expect(screen.queryByText(/YOUR TURN/)).toBeNull()
    fireEvent.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByText(/YOUR TURN/).length).toBe(4)
    expect(screen.getAllByText(/SECTION CHECK/).length).toBe(3)
  })

  it('Revise shows the reveal card already open — no re-earning a known answer', () => {
    renderEngine({ initialMode: 'revise' })
    expect(screen.queryByText(/tap to see the answer/i)).toBeNull()
    expect(screen.getByText(/he kept on studying/)).toBeInTheDocument()
  })

  it('Revise offers the guided pass when the Learn pass is unfinished', () => {
    const onModeChange = vi.fn()
    renderEngine({ initialMode: 'revise', onModeChange })
    fireEvent.click(screen.getByRole('button', { name: /learn this properly/i }))
    expect(onModeChange).toHaveBeenCalledWith('learn')
    // Same note, now paced.
    expect(screen.getByRole('button', { name: /let's begin/i })).toBeInTheDocument()
  })

  it('Revise resumes the Learn pass at the first un-revealed section', () => {
    renderEngine({ initialMode: 'revise', resumeStep: 2 })
    fireEvent.click(screen.getByRole('button', { name: /learn this properly/i }))
    // Sections 1 and 2 are already revealed; section 3 is not.
    expect(screen.getByRole('heading', { name: /Coordinating — joining equals/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Conjunction pairs — words that work as a team/ })).toBeNull()
    expect(screen.getByRole('button', { name: /continue/i })).toBeInTheDocument()
  })

  it('a finished Learn pass is not asked to be learned again', () => {
    renderEngine({ initialMode: 'revise', resumeStep: 3 })
    expect(screen.queryByRole('button', { name: /learn this properly/i })).toBeNull()
  })

  it('the end of the Learn pass points at the same note in Revise', () => {
    const onModeChange = vi.fn()
    renderEngine({ onModeChange })
    expect(screen.queryByTestId('note-end')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('heading', { name: 'You finished it!' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Revise the key points' }))
    expect(onModeChange).toHaveBeenCalledWith('revise')
    expect(screen.getAllByText(/KEY POINTS/).length).toBe(3)
  })

  it('reports each section reached so the Learn pass can be resumed', () => {
    const onStepReached = vi.fn()
    renderEngine({ onStepReached })
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(onStepReached.mock.calls.map(([n]) => n)).toEqual([1, 2])
  })

  it('tapping a keyword opens the word-explainer sheet with its meaning and examples', () => {
    renderEngine()
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    const sheet = screen.getByRole('dialog', { name: /meaning of conjunction/i })
    expect(within(sheet).getByText('A joining word 🔗')).toBeInTheDocument()
    expect(within(sheet).getByText(/sticks two words/)).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: /close word meaning/i }))
    expect(screen.queryByRole('dialog', { name: /meaning of conjunction/i })).toBeNull()
  })

  it('keyword lookup folds case and ellipsis spacing (pairs section)', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('tab', { name: /revise/i }))
    fireEvent.click(screen.getAllByRole('button', { name: 'neither … nor' })[0])
    expect(screen.getByRole('dialog', { name: /meaning of neither … nor/i })).toBeInTheDocument()
  })

  it('practice: a wrong pick stays retryable, the right pick locks with its feedback', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    const card = screen.getByText('I like mangoes …… I do not like lemons.').closest('.lhx-try-card')
    fireEvent.click(within(card).getByRole('button', { name: 'because' }))
    expect(within(card).getByText(/not quite — try another answer/i)).toBeInTheDocument()
    // Still tappable after a miss.
    fireEvent.click(within(card).getByRole('button', { name: 'but' }))
    expect(within(card).getByText('✓ Correct! The two ideas pull against each other.')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'so' })).toBeDisabled()
  })

  it('section check: a wrong pick opens remediation; the retry celebrates recovery', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    const card = screen.getByText('It started raining, …… we ran inside.').closest('.lhx-check-card')
    // No remediation until a wrong pick.
    expect(within(card).queryByText(/let’s look at it again/i)).toBeNull()
    fireEvent.click(within(card).getByRole('button', { name: 'yet' }))
    expect(within(card).getByText(/let’s look at it again/i)).toBeInTheDocument()
    expect(within(card).getByText(/shows a/)).toBeInTheDocument() // the re-teach line
    expect(within(card).getByText(/The test was easy/)).toBeInTheDocument() // retry question
    // Retry picks live in the remediation's own chips row — the explain
    // line renders [[so]] as a keyword bubble, so scope past it.
    const retryChips = card.querySelector('.lhx-remed .lhx-try-chips')
    fireEvent.click(within(retryChips).getByRole('button', { name: 'or' }))
    expect(within(card).getByText('Hint: which word shows a RESULT?')).toBeInTheDocument()
    // Right retry → recovery.
    fireEvent.click(within(retryChips).getByRole('button', { name: 'so' }))
    expect(within(card).getByText('✓ Now you have it! 🎉')).toBeInTheDocument()
  })

  it('a correct section-check pick never shows remediation', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    const card = screen.getByText('It started raining, …… we ran inside.').closest('.lhx-check-card')
    fireEvent.click(within(card).getByRole('button', { name: 'so' }))
    expect(within(card).getByText(/correct — you understood this section/i)).toBeInTheDocument()
    expect(within(card).queryByText(/let’s look at it again/i)).toBeNull()
  })

  it('tap-to-reveal shows the answer in place', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    const reveal = screen.getByText(/Which joining word fits best/).closest('.lhx-reveal-card')
    expect(within(reveal).getByText(/tap to see the answer/i)).toBeInTheDocument()
    fireEvent.click(reveal)
    expect(within(reveal).getByText(/he kept on studying/)).toBeInTheDocument()
    expect(within(reveal).queryByText(/tap to see the answer/i)).toBeNull()
  })
})

describe('LabelDiagram', () => {
  const BLOCK = {
    type: 'labeldiagram',
    url: '/x.png',
    alt: 'Digestive system to label',
    instructions: 'Drag each word onto the right box — or tap a word, then tap a box.',
    items: [
      { key: 'mouth', label: 'Mouth', x: 0.2, y: 0.1 },
      { key: 'liver', label: 'Liver', x: 0.1, y: 0.5 },
    ],
  }

  it('tap word → tap box places the label; the chip leaves the bank', () => {
    render(<LabelDiagram block={BLOCK} />)
    // Bank is alphabetical.
    const chips = screen.getAllByRole('button', { name: /^(Liver|Mouth)$/ })
    expect(chips.map((c) => c.textContent)).toEqual(['Liver', 'Mouth'])
    // Tap-select Mouth (pointer down + up without travel), then tap a slot.
    const mouthChip = screen.getByRole('button', { name: 'Mouth' })
    fireEvent.pointerDown(mouthChip, { clientX: 10, clientY: 10 })
    fireEvent.pointerUp(document, { clientX: 10, clientY: 10 })
    expect(mouthChip).toHaveAttribute('aria-pressed', 'true')
    const slots = screen.getAllByRole('button', { name: 'Empty label box' })
    fireEvent.click(slots[0])
    expect(screen.getByRole('button', { name: /Mouth placed/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mouth' })).toBeNull() // gone from the bank
  })

  it('a tap just beside a box places the chosen word; without one it does nothing', () => {
    const { container } = render(<LabelDiagram block={BLOCK} />)
    const picture = container.querySelector('.lhx-lbl-diagram')
    picture.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 })
    fireEvent.click(picture, { clientX: 85, clientY: 30 })
    expect(screen.getAllByRole('button', { name: 'Empty label box' })).toHaveLength(2)
    const chip = screen.getByRole('button', { name: 'Mouth' })
    fireEvent.pointerDown(chip, { clientX: 5, clientY: 5 })
    fireEvent.pointerUp(document, { clientX: 5, clientY: 5 })
    fireEvent.click(picture, { clientX: 280, clientY: 190 })
    expect(screen.getAllByRole('button', { name: 'Empty label box' })).toHaveLength(2)
    fireEvent.click(picture, { clientX: 85, clientY: 30 })
    expect(screen.getByRole('button', { name: /Mouth placed/ })).toBeInTheDocument()
  })

  it('Check says what is left to do; a full correct placement is celebrated; Start again empties the boxes', () => {
    render(<LabelDiagram block={BLOCK} />)
    const placeByTap = (label, slotIndex) => {
      const chip = screen.getByRole('button', { name: label })
      fireEvent.pointerDown(chip, { clientX: 5, clientY: 5 })
      fireEvent.pointerUp(document, { clientX: 5, clientY: 5 })
      fireEvent.click(screen.getAllByRole('button', { name: 'Empty label box' })[slotIndex])
    }
    const check = () => fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    // Nothing in a box yet: there are no red boxes to fix.
    check()
    expect(screen.getByRole('status')).toHaveTextContent('Put a word in a box first.')
    // Wrong placement: Liver onto the mouth slot.
    placeByTap('Liver', 0)
    check()
    expect(screen.getByRole('status')).toHaveTextContent('Fix the red box and fill the empty one.')
    expect(screen.getByRole('button', { name: /Liver placed, not right/ })).toBeInTheDocument()
    // Fix it: start again, then place both correctly (slots render in item order).
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    placeByTap('Mouth', 0)
    check()
    expect(screen.getByRole('status')).toHaveTextContent('1 right so far. 1 box is still empty.')
    placeByTap('Liver', 0) // the remaining empty slot is the liver slot
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    expect(screen.getByText('🎉 Perfect! All 2 labelled correctly.')).toBeInTheDocument()
  })
})


describe('ReaderEngine — free preview (previewLimit)', () => {
  const LOCK = <div data-testid="lock">locked</div>
  const SECTION_3 = /Conjunction pairs — words that work as a team/

  it('Learn: stops after the free sections and shows the lock instead of Continue', () => {
    renderEngine({ previewLimit: 2, lockSlot: LOCK })
    expect(screen.queryByTestId('lock')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
    expect(screen.getByTestId('lock')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull()
    expect(screen.queryByRole('heading', { name: SECTION_3 })).toBeNull()
    // The card that announces a finished note must not show.
    expect(screen.queryByTestId('note-end')).toBeNull()
  })

  it('Revise: renders only the free sections, then the lock', () => {
    renderEngine({ previewLimit: 2, lockSlot: LOCK, initialMode: 'revise' })
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: SECTION_3 })).toBeNull()
    expect(screen.getByTestId('lock')).toBeInTheDocument()
  })

  it('a stored resume step beyond the limit cannot reopen locked sections', () => {
    renderEngine({ previewLimit: 2, lockSlot: LOCK, resumeStep: 3 })
    expect(screen.queryByRole('heading', { name: SECTION_3 })).toBeNull()
    expect(screen.getByTestId('lock')).toBeInTheDocument()
  })

  it('no limit: behaves exactly as before — whole note, no lock', () => {
    renderEngine({ previewLimit: null, lockSlot: LOCK, initialMode: 'revise' })
    expect(screen.getByRole('heading', { name: SECTION_3 })).toBeInTheDocument()
    expect(screen.queryByTestId('lock')).toBeNull()
  })
})

describe('going to Revise and back', () => {
  it('keeps the sections opened on this visit', () => {
    renderEngine()
    fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    fireEvent.click(screen.getByRole('tab', { name: /revise/i }))
    fireEvent.click(screen.getByRole('tab', { name: /learn/i }))
    expect(screen.getByRole('heading', { name: /Subordinating — one idea/ })).toBeInTheDocument()
  })
})

describe('LabelDiagram with a keyboard', () => {
  it('picks a word with Enter (a click with no pointer) and places it', () => {
    const block = { url: '/x.png', items: [{ key: 'a', label: 'Stem', x: 0.2, y: 0.2 }, { key: 'b', label: 'Root', x: 0.8, y: 0.8 }] }
    render(<LabelDiagram block={block} />)
    const chip = screen.getByRole('button', { name: 'Stem' })
    fireEvent.click(chip, { detail: 0 })
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getAllByRole('button', { name: 'Empty label box' })[0])
    expect(screen.getByRole('button', { name: /^Stem placed/ })).toBeInTheDocument()
  })
})

describe('opening a section', () => {
  it('goes to the heading of the section just opened', () => {
    vi.useFakeTimers()
    const seen = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scrolled(opts) { seen.push([this.textContent, opts.block]) }
    try {
      renderEngine()
      fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
      act(() => { vi.advanceTimersByTime(100) })
      expect(seen).toHaveLength(1)
      expect(seen[0][0]).toMatch(/Coordinating — joining equals/)
      expect(seen[0][1]).toBe('start')
    } finally {
      Element.prototype.scrollIntoView = original
      vi.useRealTimers()
    }
  })
})

describe('how the questions went', () => {
  const option = (text, correct = false) => ({ text, correct, feedback: '' })
  const BLOCKS = [
    { id: 'p', type: 'paragraph', text: 'Intro' },
    { id: 'h1', type: 'heading', level: 2, text: 'Blood' },
    { id: 'q1', type: 'practice', q: 'One?', options: [option('no 1'), option('yes 1', true)] },
    { id: 'h2', type: 'heading', level: 2, text: 'Heart' },
    { id: 'q2', type: 'practice', q: 'Two?', options: [option('no 2'), option('yes 2', true)] },
  ]
  const begin = () => fireEvent.click(screen.getByRole('button', { name: /let's begin/i }))
  const carryOn = () => fireEvent.click(screen.getByRole('button', { name: /^continue/i }))
  const pick = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }))

  it('says nothing when no question was answered', () => {
    renderEngine({ blocks: BLOCKS })
    begin(); carryOn()
    expect(screen.queryByTestId('first-try')).toBeNull()
  })

  it('counts first tries only, and points back to the section with a miss', () => {
    renderEngine({ blocks: BLOCKS })
    begin()
    pick('no 1'); pick('yes 1')
    expect(screen.queryByTestId('first-try')).toBeNull()
    carryOn()
    pick('yes 2')
    const card = screen.getByTestId('first-try')
    expect(card).toHaveTextContent('You got 1 out of 2 questions right first time.')
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['Section 1: Blood'])
  })

  it('praises a clean run, and does not blame a learner who missed them all', () => {
    const first = renderEngine({ blocks: BLOCKS })
    begin(); pick('yes 1'); carryOn(); pick('yes 2')
    expect(screen.getByTestId('first-try')).toHaveTextContent('You got all 2 questions right first time. Well done!')
    first.unmount()
    renderEngine({ blocks: BLOCKS })
    begin(); pick('no 1'); carryOn()
    expect(screen.getByTestId('first-try')).toHaveTextContent('You tried 1 question in this note.')
  })
})

describe('words and labels', () => {
  const open = (blocks) => renderEngine({ blocks: [{ id: 'g', type: 'glossary', entries: [{ word: 'cell', meaning: 'the smallest part of a living thing' }] }, ...blocks] })

  it('draws a word ending inside the tappable word', () => {
    open([{ id: 'p', type: 'paragraph', text: 'We are made of [[cell]]s.' }])
    fireEvent.click(screen.getByRole('button', { name: /^cells/ }))
    expect(screen.getByText(/smallest part of a living thing/)).toBeInTheDocument()
  })

  it('only a term with a meaning card looks and works like a button', () => {
    open([{ id: 'k', type: 'keyterms', rows: [{ term: 'cell', def: 'a' }, { term: 'tissue', def: 'b' }] }])
    expect(screen.getByRole('button', { name: 'cell' })).toBeInTheDocument()
    expect(screen.getByText('tissue').tagName).toBe('SPAN')
  })
})

describe('labelScoreLine', () => {
  const line = (placed, correct, total) => labelScoreLine({ placed, correct, total, perfect: correct === total })
  it('names only the boxes that are really red or empty', () => {
    expect(line(0, 0, 10)).toBe('Put a word in a box first.')
    expect(line(1, 1, 10)).toBe('1 right so far. 9 boxes are still empty.')
    expect(line(9, 9, 10)).toBe('9 right so far. 1 box is still empty.')
    expect(line(10, 8, 10)).toBe('You got 8 of 10. Fix the 2 red boxes.')
    expect(line(10, 9, 10)).toBe('You got 9 of 10. Fix the red box.')
    expect(line(7, 5, 10)).toBe('You got 5 of 10. Fix the 2 red boxes and fill the 3 empty ones.')
    expect(line(2, 0, 2)).toBe('Fix the 2 red boxes.')
    expect(line(10, 10, 10)).toBe('🎉 Perfect! All 10 labelled correctly.')
  })
})

describe('the bar at the top', () => {
  const next = () => fireEvent.click(screen.getByRole('button', { name: /let's begin|^continue/i }))
  const chip = () => document.querySelector('.lhx-note-where')

  it('always has the way back, Home and the reading settings', () => {
    const onBack = vi.fn()
    renderEngine({ onBack, backLabel: 'Back to Science' })
    const back = screen.getByRole('button', { name: 'Back to Science' })
    // A phone shows the short word, a wider screen the whole label.
    expect([...back.querySelectorAll('span')].map((s) => [s.className, s.textContent])).toEqual([['lhx-back-pill-full', 'Back to Science'], ['lhx-back-pill-short', 'Back']])
    fireEvent.click(back)
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('button', { name: 'Reading settings' })).toBeInTheDocument()
  })

  it('does not offer Home twice', () => {
    renderEngine({ backLabel: 'Back to Home' })
    expect(screen.queryByRole('link', { name: 'Home' })).toBeNull()
  })

  it('opens the list of sections, with the ones not reached yet grey, and says why', () => {
    renderEngine()
    expect(chip()).toHaveTextContent('Sections1 to 3')
    next()
    fireEvent.click(chip())
    const sheet = screen.getByRole('dialog', { name: 'In this note' })
    expect(within(sheet).getByRole('button', { name: /Coordinating/ })).toBeEnabled()
    expect(within(sheet).getByRole('button', { name: /Subordinating/ })).toBeDisabled()
    expect(sheet).toHaveTextContent('The grey sections open as you read on.')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'In this note' })).toBeNull()
  })

  it('says a locked section needs a plan', () => {
    renderEngine({ previewLimit: 2, lockSlot: <p>lock</p>, initialMode: 'revise' })
    fireEvent.click(chip())
    expect(screen.getByRole('dialog', { name: 'In this note' })).toHaveTextContent('The grey sections need a plan.')
  })

  it('goes to the section picked, closes the list and moves the keyboard there', () => {
    vi.useFakeTimers()
    const original = Element.prototype.scrollIntoView
    const seen = []
    Element.prototype.scrollIntoView = function scrolled(opts) { seen.push([this.id, opts]) }
    try {
      renderEngine({ initialMode: 'revise' })
      fireEvent.click(chip())
      fireEvent.click(within(screen.getByRole('dialog', { name: 'In this note' })).getByRole('button', { name: /Subordinating/ }))
      expect(screen.queryByRole('dialog', { name: 'In this note' })).toBeNull()
      act(() => { vi.advanceTimersByTime(100) })
      expect(seen).toEqual([['lhx-sec-2', { behavior: 'smooth', block: 'start' }]])
      expect(document.activeElement.id).toBe('lhx-sec-2')
    } finally {
      Element.prototype.scrollIntoView = original
      vi.useRealTimers()
    }
  })

  it('with motion turned off it goes straight there', () => {
    vi.useFakeTimers()
    const original = Element.prototype.scrollIntoView
    const media = window.matchMedia
    const seen = []
    Element.prototype.scrollIntoView = function scrolled(opts) { seen.push(opts.behavior) }
    window.matchMedia = (query) => ({ matches: /reduced-motion/.test(query), addEventListener() {}, removeEventListener() {} })
    try {
      renderEngine()
      next()
      act(() => { vi.advanceTimersByTime(100) })
      expect(seen).toEqual(['auto'])
    } finally {
      Element.prototype.scrollIntoView = original
      window.matchMedia = media
      vi.useRealTimers()
    }
  })

  it('"Welcome back" does not stop a learner opening a section they have read', () => {
    renderEngine({ askResume: true, resumeStep: 2 })
    expect(screen.getByTestId('resume-prompt')).toBeInTheDocument()
    fireEvent.click(chip())
    fireEvent.click(within(screen.getByRole('dialog', { name: 'In this note' })).getByRole('button', { name: /Coordinating/ }))
    expect(screen.queryByTestId('resume-prompt')).toBeNull()
    expect(screen.getByRole('heading', { name: /Coordinating — joining equals/ })).toBeInTheDocument()
  })
})

describe('the word sheet', () => {
  it('closes on Escape', () => {
    renderEngine()
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /meaning of conjunction/i })).toBeNull()
  })
})

describe('the card that ends the note', () => {
  const QUIZ_BLOCKS = [...CONJUNCTIONS_BLOCKS, { id: 'qz', type: 'quiz', quizId: 'q1', quizTitle: 'Conjunctions Quiz' }]
  const finish = (props) => {
    renderEngine({ blocks: QUIZ_BLOCKS, resumeStep: 3, name: 'Chanda', ...props })
    return screen.getByTestId('note-end')
  }
  // The main button, then the others, in order.
  const choices = (card) => [...card.querySelectorAll('.lhx-btn')].map((b) => b.textContent)
  const NEXT = { title: 'Adverbs', open: vi.fn() }

  it('has one main button: the quiz first, and the quiz is not drawn above it as well', () => {
    const card = finish({ endQuiz: { quizId: 'q1' }, nextNote: NEXT })
    expect(card).toHaveTextContent('You finished it, Chanda!')
    expect(choices(card)).toEqual(['Take the quiz', 'Next note: Adverbs', 'Revise the key points', 'Back to Notes'])
    expect(card.querySelectorAll('.lhx-btn-primary')).toHaveLength(1)
    expect(within(screen.getByTestId('note-body')).getAllByRole('link', { name: /quiz/i })).toHaveLength(1)
  })

  it('leads with the next note once the quiz has a score', () => {
    const card = finish({ endQuiz: { quizId: 'q1', best: { score: 4, totalMarks: 5 } }, nextNote: NEXT })
    expect(choices(card)).toEqual(['Next note: Adverbs', 'Try the quiz again', 'Revise the key points', 'Back to Notes'])
    expect(card).toHaveTextContent('Your best quiz score: 4 out of 5.')
  })

  it('holds the main button still while the next note is found', () => {
    const card = finish({ endQuiz: { quizId: 'q1', best: { score: 4, totalMarks: 5 } }, nextNote: { finding: true } })
    expect(within(card).getByRole('button', { name: 'Finding your next note…' })).toBeDisabled()
  })

  it('a quiz that needs a plan never leads while there is a note to read', () => {
    const card = finish({ endQuiz: { quizId: 'q1', locked: true }, nextNote: NEXT })
    expect(choices(card)).toEqual(['Next note: Adverbs', 'See plans', 'Revise the key points', 'Back to Notes'])
  })

  it('Revise ends on Test yourself, and with nothing left to do, on the way back', () => {
    const first = finish({ initialMode: 'revise', endQuiz: { quizId: 'q1' } })
    expect(first).toHaveTextContent('Test yourself')
    expect(choices(first)).toEqual(['Take the quiz', 'Back to Notes'])
  })

  it('is never without a main button', () => {
    const card = finish({ blocks: CONJUNCTIONS_BLOCKS, initialMode: 'revise' })
    expect(choices(card)).toEqual(['Back to Notes'])
    expect(card.querySelector('.lhx-btn-primary')).toHaveTextContent('Back to Notes')
  })
})
