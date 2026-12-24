/** The matching and ordering editors: the marks of a pair stay with it, and every box says what it is. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MatchingInputs, SequenceInputs } from './AssessmentQuestionEditors'

describe('matching pairs', () => {
  const props = { left: ['Heart', 'Lungs'], right: ['Breathing', 'Pumping'], answer: [1, 0] }

  it('names each box and saves what is picked', () => {
    const onChangeLeft = vi.fn(); const onChangeAnswer = vi.fn()
    render(<MatchingInputs {...props} onChangeLeft={onChangeLeft} onChangeRight={vi.fn()} onChangeAnswer={onChangeAnswer} />)
    expect(screen.getByRole('textbox', { name: 'Right B' })).toHaveValue('Pumping')
    fireEvent.change(screen.getByRole('textbox', { name: 'Left 1' }), { target: { value: 'The heart' } })
    expect(onChangeLeft.mock.calls[0][0].slice(0, 2)).toEqual(['The heart', 'Lungs'])
    fireEvent.change(screen.getByRole('combobox', { name: 'Match for 2' }), { target: { value: '1' } })
    expect(onChangeAnswer.mock.calls[0][0].slice(0, 2)).toEqual([1, 1])
  })

  it('uses the layout that gives a phone full-width boxes', () => {
    const { container } = render(<MatchingInputs {...props} onChangeLeft={vi.fn()} onChangeRight={vi.fn()} onChangeAnswer={vi.fn()} />)
    const row = container.querySelector('.sv-match-row:not(.sv-match-head)')
    expect(row.getAttribute('style')).toBeNull()
  })
})

describe('ordering items', () => {
  it('names each box and saves the position', () => {
    const onChangeAnswer = vi.fn()
    render(<SequenceInputs items={['Egg', 'Chick', 'Hen']} answer={[1, 0, 0]} onChangeItems={vi.fn()} onChangeAnswer={onChangeAnswer} />)
    expect(screen.getByRole('textbox', { name: 'Item 3' })).toHaveValue('Hen')
    fireEvent.change(screen.getByRole('combobox', { name: 'Correct position of item 2' }), { target: { value: '2' } })
    expect(onChangeAnswer.mock.calls[0][0].slice(0, 2)).toEqual([1, 2])
  })
})
