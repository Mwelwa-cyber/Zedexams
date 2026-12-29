/** The shared "you finished" block: true words, one main button, calm motion. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FinishCard from './FinishCard'
import { TAP_GUARD_MS, tapClock } from '../hooks/useTapGuard'
import { finishCelebrates, finishLine, finishPercent, finishPose, finishTitle } from './finishCardCore'

const show = (props) => render(<MemoryRouter><FinishCard {...props} /></MemoryRouter>)
const paper = (c) => c.querySelectorAll('[style*="zx-confetti-fall"]').length

afterEach(() => { vi.restoreAllMocks(); delete window.matchMedia; document.body.className = '' })

describe('finishCardCore', () => {
  it('never reads "no score" as nought', () => {
    for (const none of [null, undefined, '', 'x', NaN]) expect(finishPercent(none)).toBeNull()
    expect(finishPercent(0)).toBe(0)
    expect(finishPercent(140)).toBe(100)
  })

  it('says something true in every band, and nothing unkind', () => {
    const words = [null, 0, 10, 39, 40, 59, 60, 79, 80, 99, 100].map((p) => `${finishTitle(p, 'Chanda')} ${finishLine(p)}`)
    for (const w of words) {
      expect(w).toContain('Chanda')
      expect(w).not.toMatch(/fail|bad|poor|wrong|only|sorry/i)
    }
    expect(finishLine(100)).toBe('You got every one right.')
    expect(finishLine(99)).not.toMatch(/every/)
    expect(finishTitle(80)).toBe('Great work!')
  })

  it('is kind below 60 and celebrates from 80', () => {
    expect([finishPose(59), finishPose(60), finishPose(null)]).toEqual(['oops', 'celebrate', 'celebrate'])
    expect([finishCelebrates(79), finishCelebrates(80), finishCelebrates(null)]).toEqual([false, true, false])
  })
})

describe('FinishCard', () => {
  it('shows the result, one main button, the other choices and a way home', () => {
    const again = vi.fn()
    const { container } = show({
      percent: 80, name: 'Chanda', result: '8 of 10 right', facts: ['+20 XP', '', 'Day 6'],
      next: { label: 'Read the note', to: '/notes/abc' }, more: [{ label: 'Try another quiz', onClick: again }],
    })
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Great work, Chanda!')
    expect(screen.getByText('8 of 10 right')).toBeInTheDocument()
    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['+20 XP', 'Day 6'])
    expect(container.querySelectorAll('.lhx-btn-primary')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Read the note' })).toHaveAttribute('href', '/notes/abc')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/dashboard')
    fireEvent.click(screen.getByRole('button', { name: 'Try another quiz' }))
    expect(again).toHaveBeenCalledTimes(1)
  })

  it('shows one other choice and folds the rest behind More, still in the page', () => {
    const map = vi.fn()
    const { container } = show({
      percent: 70,
      next: { label: 'Next stage', to: '/n' },
      more: [{ label: 'Try again', to: '/a' }, { label: 'Back to the map', onClick: map }],
      tucked: <button type="button">Send to my parent</button>,
    })
    const more = container.querySelector('details.lhx-finish-more')
    expect(more.open).toBe(false)
    expect(more.querySelector('summary')).toHaveTextContent('More')
    // On the first look: the main button, one other, and Home.
    const first = [...container.querySelectorAll('.lhx-finish-go .lhx-btn')].filter((b) => !more.contains(b))
    expect(first.map((b) => b.textContent)).toEqual(['Next stage', 'Try again', 'Home'])
    // Folded, not removed.
    const folded = [...more.querySelectorAll('button')]
    expect(folded.map((b) => b.textContent)).toEqual(['Back to the map', 'Send to my parent'])
    fireEvent.click(folded[0])
    expect(map).toHaveBeenCalledTimes(1)
  })

  it('draws no More when there is nothing to fold', () => {
    const { container } = show({ percent: 70, next: { label: 'Go', to: '/n' }, more: [{ label: 'Again', to: '/a' }] })
    expect(container.querySelector('.lhx-finish-more')).toBeNull()
  })

  it('draws no ring and no score when there is none to show', () => {
    const { container } = show({ next: { label: 'Next note', to: '/notes/b' }, home: null })
    expect(container.querySelector('.lhx-finish-ring')).toBeNull()
    expect(container.textContent).not.toMatch(/%/)
    expect(screen.queryByRole('link', { name: 'Home' })).toBeNull()
  })

  it('shows a real nought as 0%, with an empty ring', () => {
    const { container } = show({ percent: 0, result: '0 of 10 right' })
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(container.querySelector('.lhx-finish-fill')).toBeNull()
  })

  it.each([
    [100, 'six'], [80, 'six'], [79, 'right'], [60, 'right'], [59, 'again'], [0, 'again'], [undefined, 'right'],
  ])('is Zing at the end of every quiz, whatever the seed: %s percent', (percent, act) => {
    for (const seed of [0, 1, 2]) {
      const { container, unmount } = show({ percent, seed })
      expect(container.querySelector('.lhx-finish-face .zing-friend')).toHaveAttribute('data-act', act)
      unmount()
    }
  })

  it('leaves no hole when the picture of the character cannot be fetched', () => {
    const { container } = show({ percent: 90, seed: 0 })
    fireEvent.error(container.querySelector('.lhx-finish-face img'))
    expect(container.querySelector('.lhx-finish-face')).toBeNull()
  })

  it('can be the page title and take the focus', () => {
    show({ percent: 50, headingLevel: 1, focusTitle: true })
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('the second tap of a double tap opens nothing on the page that has just come', () => {
    let now = 1000
    vi.spyOn(tapClock, 'now').mockImplementation(() => now)
    const send = vi.fn()
    const menu = vi.fn()
    const card = (
      <MemoryRouter>
        <FinishCard focusTitle percent={100} next={{ label: 'Try again', onClick: send }} />
        <button type="button" onClick={menu}>Notes</button>
      </MemoryRouter>
    )
    const { unmount } = render(card)
    now += TAP_GUARD_MS - 1
    // false: the browser was told not to follow the link.
    expect(fireEvent.click(screen.getByRole('link', { name: 'Home' }))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(send).not.toHaveBeenCalled()
    expect(menu).not.toHaveBeenCalled()
    now += 1
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(send).toHaveBeenCalledTimes(1)
    expect(menu).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('drops paper for a high score only, and never with motion off or Data Saver on', () => {
    expect(paper(show({ percent: 90 }).container)).toBe(14)
    expect(paper(show({ percent: 70 }).container)).toBe(0)
    expect(paper(show({ percent: 90, calm: true }).container)).toBe(0)
    window.matchMedia = () => ({ matches: true })
    expect(paper(show({ percent: 90 }).container)).toBe(0)
    delete window.matchMedia
    document.body.className = 'data-saver'
    expect(paper(show({ percent: 90 }).container)).toBe(0)
  })
})
