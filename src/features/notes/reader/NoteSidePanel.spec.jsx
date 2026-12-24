/**
 * NoteSidePanel — the note's contents in the wide-screen gutter.
 * Pure helpers plus the render rules: sections in authored order, only
 * rendered sections can be tapped, the end quiz respects the preview lock.
 */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import NoteSidePanel, { noteSections, noteEndQuiz, noteSectionId } from './NoteSidePanel'

const BLOCKS = [
  { type: 'paragraph', text: 'Intro' },
  { type: 'heading', level: 2, text: 'What a **constitution** is' },
  { type: 'paragraph', text: 'Body one' },
  { type: 'heading', level: 3, text: 'A sub-heading' },
  { type: 'heading', level: 2, text: 'Why it matters' },
  { type: 'heading', level: 2, text: 'Check yourself' },
  { type: 'quiz', quizId: 'q123' },
]

describe('noteSections', () => {
  it('lists level-2 headings in authored order with plain labels', () => {
    expect(noteSections(BLOCKS)).toEqual([
      { number: 1, id: noteSectionId(1), label: 'What a constitution is' },
      { number: 2, id: noteSectionId(2), label: 'Why it matters' },
      { number: 3, id: noteSectionId(3), label: 'Check yourself' },
    ])
  })
  it('copes with no blocks', () => {
    expect(noteSections(undefined)).toEqual([])
  })
})

describe('noteEndQuiz', () => {
  it('finds the quiz and the section it sits in', () => {
    expect(noteEndQuiz(BLOCKS)).toEqual({ quizId: 'q123', step: 3 })
  })
  it('hides the quiz past the free preview', () => {
    expect(noteEndQuiz(BLOCKS, 2)).toBeNull()
    expect(noteEndQuiz(BLOCKS, 3)).toEqual({ quizId: 'q123', step: 3 })
  })
})

describe('<NoteSidePanel>', () => {
  const renderPanel = (props) => render(
    <MemoryRouter>
      <NoteSidePanel blocks={BLOCKS} sections={noteSections(BLOCKS)} progress={42.4} {...props} />
    </MemoryRouter>,
  )

  it('enables only the sections on the page and shows progress and the quiz', () => {
    const onPick = vi.fn()
    renderPanel({ open: new Set([1]), current: 1, onPick })
    expect(screen.getByText('42% read')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /What a constitution is/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /What a constitution is/ })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('button', { name: /What a constitution is/ }))
    expect(onPick).toHaveBeenCalledWith(1)
    expect(screen.getByRole('button', { name: /Why it matters/ })).toBeDisabled()
    expect(screen.getByRole('link', { name: /Take the end quiz/ })).toHaveAttribute('href', '/quiz/q123')
  })

  it('renders nothing for a note with one section and no quiz', () => {
    const ONE = [{ type: 'heading', level: 2, text: 'Only' }]
    const { container } = render(
      <MemoryRouter>
        <NoteSidePanel blocks={ONE} sections={noteSections(ONE)} open={new Set()} onPick={() => {}} />
      </MemoryRouter>,
    )
    expect(container.firstChild).toBeNull()
  })
})
