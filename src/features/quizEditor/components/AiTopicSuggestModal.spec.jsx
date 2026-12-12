import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../../utils/aiAssistant', () => ({ aiSuggestQuestionTopics: vi.fn() }))
// Stand-in for getRichPlainText: drop tags until nothing changes.
vi.mock('../../../editor/RichContent.jsx', () => ({
  getRichPlainText: (v) => {
    let text = String(v ?? '')
    let previous
    do {
      previous = text
      text = text.replace(/<[^>]*>/g, '')
    } while (text !== previous)
    return text
  },
}))

import AiTopicSuggestModal from './AiTopicSuggestModal.jsx'

const items = [
  { id: 's1', number: 1, question: { text: '<p>Which part of a plant makes food?</p>', options: ['Leaf', 'Root'], topic: '' } },
  { id: 's2', number: 2, question: { text: '<p>Water turns to ice at what temperature?</p>', topic: 'Weather' } },
]

function renderModal(props = {}) {
  const onApply = vi.fn()
  const onClose = vi.fn()
  const suggest = vi.fn().mockResolvedValue([
    { id: 's1', topic: 'Plants', known: true },
    { id: 's2', topic: 'Changes of State', known: false },
  ])
  render(
    <AiTopicSuggestModal
      items={items}
      allQuestions={items.map(i => i.question)}
      subject="Integrated Science"
      grade="7"
      onApply={onApply}
      onClose={onClose}
      suggest={suggest}
      {...props}
    />,
  )
  return { onApply, onClose, suggest }
}

describe('AiTopicSuggestModal', () => {
  it('sends plain question text with the quiz topics already in use', async () => {
    const { suggest } = renderModal()
    await screen.findByLabelText('Suggested topic for question 1')
    expect(suggest).toHaveBeenCalledWith({
      subject: 'Integrated Science',
      grade: '7',
      knownTopics: ['Weather'],
      questions: [
        { id: 's1', text: 'Which part of a plant makes food?', options: ['Leaf', 'Root'] },
        { id: 's2', text: 'Water turns to ice at what temperature?', options: [] },
      ],
    })
  })

  it('starts with nothing ticked and writes nothing until topics are ticked', async () => {
    const { onApply } = renderModal()
    await screen.findByLabelText('Suggested topic for question 1')
    expect(screen.getByLabelText('Use this topic for question 1')).not.toBeChecked()
    expect(screen.getByLabelText('Use this topic for question 2')).not.toBeChecked()
    const apply = screen.getByRole('button', { name: /Use 0 ticked topics/ })
    expect(apply).toBeDisabled()
    fireEvent.click(apply)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('applies only the ticked rows, with any edit made first', async () => {
    const { onApply } = renderModal()
    const field = await screen.findByLabelText('Suggested topic for question 2')
    fireEvent.change(field, { target: { value: 'Matter and Its States' } })
    fireEvent.click(screen.getByLabelText('Use this topic for question 2'))
    fireEvent.click(screen.getByRole('button', { name: 'Use 1 ticked topic' }))
    expect(onApply).toHaveBeenCalledWith([{ id: 's2', topic: 'Matter and Its States' }])
  })

  it('says when the suggestions could not be made', async () => {
    renderModal({ suggest: vi.fn().mockRejectedValue(new Error('Daily AI limit reached. Please try again tomorrow.')) })
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Daily AI limit reached'))
    expect(screen.queryByRole('button', { name: /ticked/ })).not.toBeInTheDocument()
  })
})
