/**
 * Deferred card drawing in QuizSectionsEditor (lib/deferredCards.js).
 *
 * Opening a long quiz used to draw every card, and every card builds up to
 * seven rich-text editors, so the page froze. Now only the first few cards
 * are drawn at once and the rest when they scroll near the screen or a jump
 * asks for them. jsdom has no IntersectionObserver, so each test here
 * installs a fake one; the other QuizSectionsEditor specs run without it and
 * keep drawing every card, as before.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, cleanup } from '@testing-library/react'
import { emptyQuestion } from '../../../utils/quizSections.js'
import { EAGER_CARD_COUNT } from '../lib/deferredCards.js'

vi.mock('./QuizRichField', () => ({
  default: ({ placeholder }) => <textarea placeholder={placeholder || ''} readOnly />,
}))
vi.mock('./QuestionAiAssistant.jsx', () => ({ default: () => null }))
vi.mock('./AiTopicSuggestModal.jsx', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramSvg.jsx', () => ({ default: () => null }))
vi.mock('../../../curriculum/diagrams/DiagramPicker.jsx', () => ({ default: () => null }))
vi.mock('../../../editor/RichContent', () => ({ default: () => null }))

import QuizSectionsEditor from './QuizSectionsEditor'

let observers = []
class FakeIntersectionObserver {
  constructor(callback, options) {
    this.callback = callback
    this.options = options
    this.elements = []
    this.disconnected = false
    observers.push(this)
  }
  observe(el) { this.elements.push(el) }
  unobserve() {}
  disconnect() { this.disconnected = true }
  takeRecords() { return [] }
}

beforeEach(() => {
  observers = []
  window.IntersectionObserver = FakeIntersectionObserver
})

afterEach(() => {
  cleanup()
  delete window.IntersectionObserver
})

function makeSections(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    kind: 'standalone',
    question: emptyQuestion({ localId: `q${i}`, text: `Question ${i}` }),
  }))
}

function editor(sections, props = {}) {
  return (
    <QuizSectionsEditor
      sections={sections}
      parts={[]}
      quizContext={{ subject: 'Mathematics', grade: '7' }}
      questionNumbers={{}}
      totalQuestions={sections.length}
      onStandaloneChange={() => {}}
      {...props}
    />
  )
}

const placeholders = (container) => container.querySelectorAll('[data-card-placeholder="true"]')
const isPlaceholder = (container, localId) => Boolean(
  container.querySelector(`[data-card-placeholder="true"][data-question-id="${localId}"]`),
)
const isDrawn = (container, localId) => Boolean(
  container.querySelector(`[data-question-id="${localId}"]:not([data-card-placeholder])`),
)

function bringNear(container, localId) {
  const el = container.querySelector(`[data-card-placeholder="true"][data-question-id="${localId}"]`)
  const observer = observers.find(o => !o.disconnected && o.elements.includes(el))
  expect(observer).toBeTruthy()
  act(() => observer.callback([{ isIntersecting: true, target: el }]))
}

describe('QuizSectionsEditor — deferred cards', () => {
  it('draws only the first few cards when a long quiz opens', () => {
    const { container } = render(editor(makeSections(10)))
    expect(placeholders(container)).toHaveLength(10 - EAGER_CARD_COUNT)
    for (let i = 0; i < EAGER_CARD_COUNT; i += 1) expect(isDrawn(container, `q${i}`)).toBe(true)
    expect(isPlaceholder(container, `q${EAGER_CARD_COUNT}`)).toBe(true)
    expect(isPlaceholder(container, 'q9')).toBe(true)
  })

  it('draws a card when it scrolls near the screen, and keeps it drawn', () => {
    const sections = makeSections(10)
    const { container, rerender } = render(editor(sections))
    bringNear(container, 'q6')
    expect(isDrawn(container, 'q6')).toBe(true)
    expect(isPlaceholder(container, 'q7')).toBe(true)
    rerender(editor([...sections]))
    expect(isDrawn(container, 'q6')).toBe(true)
  })

  it('draws a card a jump asks for', () => {
    const sections = makeSections(10)
    const { container, rerender } = render(editor(sections))
    expect(isPlaceholder(container, 'q8')).toBe(true)
    rerender(editor(sections, { revealQuestion: { localId: 'q8' } }))
    expect(isDrawn(container, 'q8')).toBe(true)
  })

  it('draws a newly added card at once, but not a whole import', () => {
    const sections = makeSections(10)
    const { container, rerender } = render(editor(sections))
    const one = makeSections(11)
    rerender(editor(one))
    expect(isDrawn(container, 'q10')).toBe(true)
    rerender(editor(makeSections(30)))
    expect(isPlaceholder(container, 'q29')).toBe(true)
  })

  it('draws every card where the browser cannot tell what is near', () => {
    delete window.IntersectionObserver
    const { container } = render(editor(makeSections(10)))
    expect(placeholders(container)).toHaveLength(0)
    expect(isDrawn(container, 'q9')).toBe(true)
  })
})
