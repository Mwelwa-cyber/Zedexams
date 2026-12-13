/**
 * Fields the paper-quiz importer saves that the learner's quiz used to drop.
 * Found by comparing every field on 1,690 live past-paper questions with what
 * QuestionCard draws (2026-12-13):
 *   - `sharedInstruction` / `sharedInstructionJSON` — "Choose the word that is
 *     correctly spelt." (137 questions in 4 quizzes, English 2021 among them)
 *   - `optionMedia[i]` — option pictures kept beside text options on scanned
 *     papers (CTS 2021 Q22, Technology Studies 2025 Q19)
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import QuestionCard, { optionPicture } from './QuestionCard'

const props = { chosen: null, revealed: false, correctIndex: null, onChoose: () => {}, shakingIndex: null }
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

describe('the shared instruction', () => {
  it('draws the instruction above the question, before any figure', () => {
    const question = {
      id: 'q21', text: 'Which word is correctly spelt?', options: ['recieve', 'receive'],
      sharedInstruction: '<p>Choose the word that is correctly spelt.</p>',
      // As stored by the importer: a doc whose text node holds the real doc as a string.
      sharedInstructionJSON: doc(JSON.stringify(doc('Choose the word that is correctly spelt.'))),
      imageUrl: 'https://example.com/fig.png',
    }
    const { container } = render(<QuestionCard question={question} {...props} />)
    const box = screen.getByTestId('pq-instruction')
    expect(box.textContent).toContain('Choose the word that is correctly spelt.')
    expect(box.textContent).not.toContain('"type"')
    const fig = container.querySelector('.pq-figure')
    expect(box.compareDocumentPosition(fig) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('falls back to the HTML copy when there is no JSON', () => {
    render(<QuestionCard question={{ id: 'q', text: 'x', options: ['a'], sharedInstruction: '<p>Study the diagrams below.</p>' }} {...props} />)
    expect(screen.getByTestId('pq-instruction').textContent).toContain('Study the diagrams below.')
  })

  it('draws nothing for a question with no instruction or an empty one', () => {
    const { rerender } = render(<QuestionCard question={{ id: 'q', text: 'x', options: ['a'] }} {...props} />)
    expect(screen.queryByTestId('pq-instruction')).toBeNull()
    rerender(<QuestionCard question={{ id: 'q', text: 'x', options: ['a'], sharedInstruction: '<p></p>' }} {...props} />)
    expect(screen.queryByTestId('pq-instruction')).toBeNull()
  })
})

describe('option pictures stored beside text options', () => {
  const question = {
    id: 'q22', text: 'Which tool is used for cutting cloth?',
    options: ['(picture: knife)', '(picture: razor blade)', 'scissors'],
    optionMedia: [
      { imageUrl: 'https://example.com/knife.png', alt: 'A knife' },
      { imageUrl: 'https://example.com/blade.png' },
      null,
    ],
  }

  it('draws each option picture inside its option', () => {
    const { container } = render(<QuestionCard question={question} {...props} />)
    const opts = container.querySelectorAll('.pq-opt')
    expect(opts[0].querySelector('img').getAttribute('src')).toBe('https://example.com/knife.png')
    expect(opts[0].querySelector('img').getAttribute('alt')).toBe('A knife')
    expect(opts[1].querySelector('img').getAttribute('alt')).toBe('Option B')
    expect(opts[2].querySelector('img')).toBeNull()
  })

  it('still reads a picture kept on an object option', () => {
    expect(optionPicture({ options: [{ text: 'a', imageUrl: 'https://x/a.png' }] }, 0)).toEqual({ imageUrl: 'https://x/a.png', alt: '' })
    expect(optionPicture({ options: ['a'], optionMedia: [{ diagram: { libraryKey: 'hexagon' } }] }, 0).diagram.libraryKey).toBe('hexagon')
    expect(optionPicture({ options: ['a'] }, 0)).toBeNull()
  })
})
