import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SbaSheetCheck from './SbaSheetCheck'
import SbaTaskView from './SbaTaskView'

const sound = {
  header: { title: 'Food', subject: 'english', grade: 'G5', taskType: 'topic_task', totalMarks: 2 },
  instructions: 'Answer the question.',
  questions: [{ number: 1, prompt: 'Name a food.', marks: 2, answer: 'Nshima', markAllocation: [] }],
  markingScheme: { style: 'answer_key', criteria: [] },
}
const faulty = { ...sound, questions: [{ ...sound.questions[0], prompt: 'Complete the table.' }] }

describe('SbaSheetCheck', () => {
  it('says nothing about a sound sheet', () => {
    const { container } = render(<SbaSheetCheck task={sound} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('names the fault and offers to make the task again', () => {
    const again = vi.fn()
    render(<SbaSheetCheck task={faulty} onMakeAgain={again} />)
    expect(screen.getByRole('alert')).toHaveTextContent('asks learners to fill in a table, but there is no table')
    fireEvent.click(screen.getByRole('button', { name: 'Make it again' }))
    expect(again).toHaveBeenCalledOnce()
  })

  it('a fault in the marking alone does not stop the sheet', () => {
    render(<SbaSheetCheck task={{ ...sound, questions: [{ ...sound.questions[0], answer: '' }] }} />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('has no answer in the marking scheme')
  })
})

describe('SbaTaskView', () => {
  it('keeps the answer off the learner’s sheet', () => {
    render(<SbaTaskView task={sound} />)
    expect(screen.getByTestId('sba-sheet')).not.toHaveTextContent('Nshima')
    expect(screen.getByTestId('sba-scheme')).toHaveTextContent('Nshima')
  })
})
