import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import QuestionJumpStrip from './QuestionJumpStrip'

const item = (localId, number, needsAnswer = false) => ({
  localId, number, needsAnswer, inPassage: false, sectionIndex: number - 1, collapsed: false,
})

const ITEMS = [item('a', 1), item('b', 2, true), item('c', 3), item('d', 4, true)]

describe('QuestionJumpStrip', () => {
  it('draws one chip per question, numbered as given', () => {
    render(<QuestionJumpStrip items={ITEMS} onJump={() => {}} />)
    expect(screen.getByRole('navigation', { name: 'Jump to a question' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Question 1' })).toHaveTextContent('1')
    expect(screen.getByRole('button', { name: 'Question 3' })).toBeInTheDocument()
  })

  it('names the questions that have no correct answer', () => {
    render(<QuestionJumpStrip items={ITEMS} onJump={() => {}} />)
    expect(screen.getByRole('button', { name: 'Question 2, no correct answer yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Question 4, no correct answer yet' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Question 1, no correct answer yet' })).toBeNull()
  })

  it('jumps to the tapped question', () => {
    const onJump = vi.fn()
    render(<QuestionJumpStrip items={ITEMS} onJump={onJump} />)
    fireEvent.click(screen.getByRole('button', { name: 'Question 3' }))
    expect(onJump).toHaveBeenCalledWith('c')
  })

  it('the count button goes to the next question with no answer', () => {
    const onJump = vi.fn()
    render(<QuestionJumpStrip items={ITEMS} onJump={onJump} />)
    const next = screen.getByRole('button', { name: /unanswered/ })
    expect(next).toHaveTextContent('2')
    fireEvent.click(next)
    // jsdom has no layout, so every card reads as the first: the next one
    // lacking an answer after question 1 is question 2.
    expect(onJump).toHaveBeenCalledWith('b')
  })

  it('says so when every question has an answer, with nothing to press', () => {
    render(<QuestionJumpStrip items={[item('a', 1), item('b', 2)]} onJump={() => {}} />)
    expect(screen.getAllByText('All answered').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /unanswered/ })).toBeNull()
  })

  it('draws nothing for fewer than two questions', () => {
    const { container } = render(<QuestionJumpStrip items={[item('a', 1, true)]} onJump={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
