/**
 * Pasting a whole question into Question Text, with the REAL rich editors.
 *
 * QuizSectionsEditor.spec.jsx stubs the editor, so it cannot show the two
 * things that only a real one can get wrong: that the boxes actually display
 * the split text (a rich editor re-reads its value only when remounted), and
 * that remounting them does not count as an edit and take the Undo away.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { emptyQuestion } from '../../../utils/quizSections.js'

vi.mock('./QuestionAiAssistant.jsx', () => ({ default: () => null }))
vi.mock('./AiTopicSuggestModal.jsx', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramSvg.jsx', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramPicker.jsx', () => ({ default: () => null }))

import QuizSectionsEditor from './QuizSectionsEditor'

afterEach(cleanup)

function Harness() {
  const [sections, setSections] = useState([{
    id: 's1',
    kind: 'standalone',
    question: emptyQuestion({ type: 'mcq', text: '', options: ['', '', '', ''], correctAnswer: 0 }),
  }])
  return (
    <QuizSectionsEditor
      sections={sections}
      parts={[]}
      quizContext={{ subject: 'Science', grade: '7' }}
      questionNumbers={{}}
      totalQuestions={1}
      onStandaloneChange={(index, field, value) => setSections(current => current.map((section, i) => (
        i === index ? { ...section, question: { ...section.question, [field]: value } } : section
      )))}
    />
  )
}

const editors = () => [...document.querySelectorAll('.ProseMirror')]
const editorFor = placeholder => editors().find(node => node.getAttribute('data-placeholder') === placeholder)

function paste(dom, text) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  event.clipboardData = { getData: type => (type === 'text/plain' ? text : ''), files: [], items: [], types: ['text/plain'] }
  dom.dispatchEvent(event)
}

describe('QuizSectionsEditor — pasting a whole question (real editors)', () => {
  it('shows the stem and each option in its own box, and Undo empties them again', async () => {
    render(<Harness />)
    await waitFor(() => expect(editorFor('Write your question here...')).toBeTruthy())

    paste(editorFor('Write your question here...'), '12. Which gas do plants take in?\nA. Oxygen\nB. Carbon dioxide\nC. Nitrogen\nAnswer: B')

    await waitFor(() => expect(editorFor('Write your question here...').textContent).toBe('Which gas do plants take in?'))
    expect(editorFor('Option A').textContent).toBe('Oxygen')
    expect(editorFor('Option B').textContent).toBe('Carbon dioxide')
    expect(editorFor('Option C').textContent).toBe('Nitrogen')
    expect(editorFor('Option D')).toBeUndefined()
    expect(screen.getByLabelText('Mark option B as correct').checked).toBe(true)
    // Remounting the boxes is not an edit: the Undo is still on offer.
    expect(screen.getByRole('status').textContent).toContain('Split into the question and 3 options.')

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(editorFor('Option D')).toBeTruthy())
    expect(editorFor('Write your question here...').textContent).toBe('')
    expect(editorFor('Option A').textContent).toBe('')
    expect(screen.getByLabelText('Mark option A as correct').checked).toBe(true)
  })

  it('pastes into a question that already has an option as ordinary text', async () => {
    render(<Harness />)
    await waitFor(() => expect(editorFor('Option A')).toBeTruthy())
    paste(editorFor('Option A'), 'Air')
    await waitFor(() => expect(editorFor('Option A').textContent).toBe('Air'))

    paste(editorFor('Write your question here...'), 'Which gas? A. Oxygen B. Nitrogen')

    await waitFor(() => expect(editorFor('Write your question here...').textContent).toBe('Which gas? A. Oxygen B. Nitrogen'))
    expect(editorFor('Option A').textContent).toBe('Air')
    expect(screen.queryByRole('status')).toBeNull()
  })
})
