/**
 * What a question card shows by default: one "Add picture" button, no oral part
 * on papers for older children, and choices that can be read on a phone.
 *
 * Run: npm run test:unit -- AssessmentQuestionBlock.card
 */
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { QuestionBlock } from './AssessmentQuestionBlock.jsx'
import { CardQuestionText, DataTableInputs, fromTypedText, toEditableText } from './AssessmentQuestionEditors.jsx'
import { richTextToPlainText } from '../../../utils/quizRichText'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'test-uid' }, userProfile: {} }),
}))
vi.mock('../services/suggestAnswer', () => ({ suggestAnswer: vi.fn() }))
vi.mock('../services/reviseQuestion', () => ({ reviseQuestion: vi.fn() }))
vi.mock('./PictureBankPicker', () => ({ default: () => null }))

function renderCard(over = {}, grade = '7') {
  const onUpdateQuestion = vi.fn()
  const question = {
    localId: 'q-1', type: 'mcq', text: 'Which animal is shown?', topic: 'Animals',
    options: ['Lion', 'Goat', 'Cow', 'Dog'], correctAnswer: 0, marks: 1, ...over,
  }
  const view = render(
    <QuestionBlock
      section={{ id: 's1', kind: 'standalone', question }}
      sectionIndex={0} parts={[]} questionNumbers={{ 'q-1': 1 }} paperMeta={{ grade }}
      onEditQuestion={vi.fn()} onMoveSection={vi.fn()} onRemoveSection={vi.fn()}
      onDuplicateSection={vi.fn()} onUpdateQuestion={onUpdateQuestion}
      onUploadImage={vi.fn()} onRemoveImage={vi.fn()} onUploadOptionImage={vi.fn()}
      onRemoveOptionImage={vi.fn()} onAssignSectionToPart={vi.fn()} onToggleLock={vi.fn()}
      onRewriteQuestion={vi.fn()}
    />,
  )
  return { ...view, onUpdateQuestion }
}
const oralBox = () => screen.queryByRole('checkbox', { name: /Oral item/ })

describe('QuestionBlock — what shows by default', () => {
  it('an empty picture is one button that opens the four ways to add one', () => {
    renderCard()
    expect(screen.queryByRole('button', { name: 'Camera' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add picture' }))
    for (const name of ['Picture bank', 'Shape · diagram', 'Camera', /Add a diagram or image/]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('a True / False question shows its two choices, and False can be picked', () => {
    const { container, onUpdateQuestion } = renderCard({ type: 'tf', options: ['True', 'False'], correctAnswer: 0 })
    expect(container.querySelector('.sv-block-head').textContent).toContain('True / False')
    expect(screen.getByDisplayValue('True')).toBeInTheDocument()
    fireEvent.click(screen.getByDisplayValue('False').closest('.sv-mcq-option'))
    expect(onUpdateQuestion).toHaveBeenCalledWith('correctAnswer', 1)
  })

  it('a diagram question starts with them open', () => {
    renderCard({ type: 'diagram', options: [] })
    expect(screen.getByRole('button', { name: 'Camera' })).toBeInTheDocument()
  })

  it('the oral part shows for early years, or once used, or when asked for', () => {
    const { unmount } = renderCard({}, 'ECE_R')
    expect(oralBox()).toBeInTheDocument()
    unmount()
    const used = renderCard({ oral: true })
    expect(oralBox()).toBeChecked()
    used.unmount()
    renderCard()
    expect(oralBox()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More actions for question 1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Ask it aloud/ }))
    expect(oralBox()).toBeInTheDocument()
    expect(oralBox()).not.toBeChecked()
  })

  it('offers a rewrite only where the kind of question can be kept', () => {
    const { unmount } = renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'AI' }))
    expect(screen.getByRole('menuitem', { name: 'Rewrite just this question' })).toBeInTheDocument()
    unmount()
    renderCard({ type: 'sequence', options: [] })
    fireEvent.click(screen.getByRole('button', { name: 'AI' }))
    expect(screen.queryByRole('menuitem', { name: 'Rewrite just this question' })).toBeNull()
  })

  it('a choice is a box that grows, and holds one line of text', () => {
    const { container, onUpdateQuestion } = renderCard()
    const box = container.querySelector('textarea.sv-opt-text')
    expect(box).toHaveValue('Lion')
    expect(box.parentElement).toHaveAttribute('data-text', 'Lion')
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false)
    fireEvent.change(box, { target: { value: 'a big\n  wild cat' } })
    expect(onUpdateQuestion).toHaveBeenCalledWith('options', ['a big wild cat', 'Goat', 'Cow', 'Dog'])
  })
})

describe('CardQuestionText — words in angle brackets', () => {
  function Box({ start = '', onValue }) {
    const [value, setValue] = useState(start)
    return <CardQuestionText value={value} onChange={(v) => { setValue(v); onValue?.(v) }} />
  }

  it('keeps a typed <word> as text, spaces and lines included', () => {
    const typed = 'Protect the <heart> \nand 3 < 5 & "x" '
    let stored
    render(<Box onValue={(v) => { stored = v }} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: typed } })
    expect(screen.getByRole('textbox')).toHaveValue(typed)
    expect(richTextToPlainText(stored)).toMatch(/Protect the <heart>/)
    expect(toEditableText(fromTypedText(typed))).toBe(typed)
  })

  it('stores everything else exactly as before', () => {
    for (const plain of ['', '3 < 5 and 7 > 2', 'Name & class', 'a  b\nc']) expect(fromTypedText(plain)).toBe(plain)
    expect(toEditableText('<p>Say &lt;b&gt; and <strong>why</strong></p>')).not.toContain('strong')
  })
})

describe('DataTableInputs — stand-in headings', () => {
  it('warns while they would print, and stops once they are typed over', () => {
    const { rerender } = render(<DataTableInputs tableData={{ headers: ['Column A', 'Column B'], rows: [['', '']] }} onChange={vi.fn()} />)
    expect(within(screen.getByRole('note')).getByText(/Column A and Column B will print/)).toBeInTheDocument()
    rerender(<DataTableInputs tableData={{ headers: ['Animal', 'Legs'], rows: [['', '']] }} onChange={vi.fn()} />)
    expect(screen.queryByRole('note')).toBeNull()
  })
})
