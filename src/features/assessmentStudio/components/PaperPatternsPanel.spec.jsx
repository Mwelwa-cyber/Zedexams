import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import PaperHealthModal from './PaperHealthModal.jsx'
import PaperPatternsPanel from './PaperPatternsPanel.jsx'
import { computePaperHealth } from '../lib/paperHealth.js'
import { analyseAnswerKey, planAnswerSpread } from '../lib/answerKeyBalance.js'
import { analyseTopicSpread, planTopicMix } from '../lib/topicSpread.js'

let seq = 0
function mcq(correct, topic = '') {
  seq += 1
  return {
    id: `s${seq}`,
    kind: 'standalone',
    question: {
      localId: `q${seq}`, type: 'mcq', text: `Q${seq}`, topic, partId: null,
      options: ['w', 'x', 'y', 'z'], correctAnswer: correct,
    },
  }
}

const health = computePaperHealth({ validation: { issues: [], summary: [] }, smartWarnings: [], stats: {} })

// A studio in miniature: the panel's buttons run the real planners against
// real state, exactly as AssessmentStudio wires them.
function Harness({ initial }) {
  const [sections, setSections] = useState(initial)
  return (
    <PaperHealthModal
      open
      health={health}
      onClose={() => {}}
      patterns={{
        answerKey: analyseAnswerKey(sections, { choiceCount: 4 }),
        topics: analyseTopicSpread(sections),
        onSpreadAnswers: () => setSections((prev) => planAnswerSpread(prev, { choiceCount: 4 }).sections),
        onMixTopics: () => setSections((prev) => planTopicMix(prev).sections),
      }}
    />
  )
}

describe('PaperPatternsPanel', () => {
  it('shows the key in question order and marks the run', () => {
    const sections = [mcq(1), mcq(1), mcq(1), mcq(0)]
    const { container } = render(
      <PaperPatternsPanel answerKey={analyseAnswerKey(sections, { choiceCount: 4 })} topics={null} />,
    )
    expect(screen.getByText('Answer key has a pattern')).toBeTruthy()
    expect(container.querySelectorAll('.sv-key-strip li')).toHaveLength(4)
    expect(container.querySelectorAll('.sv-key-strip li.in-run')).toHaveLength(3)
    expect(screen.getByText(/A 1 · B 3 · C 0 · D 0/)).toBeTruthy()
  })

  it('renders nothing for a paper with no keyed question and no topics', () => {
    const { container } = render(
      <PaperPatternsPanel answerKey={analyseAnswerKey([], {})} topics={analyseTopicSpread([])} />,
    )
    expect(container.innerHTML).toBe('')
  })

  it('offers to mix a question whose answers are printed in order', () => {
    const onMixOrder = vi.fn()
    const { rerender } = render(
      <PaperPatternsPanel answerKey={null} topics={null} order={[{ number: 4, type: 'matching' }]} onMixOrder={onMixOrder} />,
    )
    expect(screen.getByText('Question 4 gives its answer away.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mix the order' }))
    expect(onMixOrder).toHaveBeenCalledTimes(1)
    rerender(
      <PaperPatternsPanel answerKey={null} topics={null}
        order={[{ number: 4, type: 'matching' }, { number: 7, type: 'sequence' }]} onMixOrder={onMixOrder} />,
    )
    expect(screen.getByText('Questions 4, 7 give their answers away.')).toBeTruthy()
  })

  it('offers to put short choices on one line, and says how many there are', () => {
    const onChoicesOnOneLine = vi.fn()
    render(
      <PaperPatternsPanel answerKey={null} topics={null} order={[]}
        shortChoices={{ short: 8, total: 10 }} onChoicesOnOneLine={onChoicesOnOneLine} />,
    )
    expect(screen.getByText('8 of 10 questions have short choices. This saves paper.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Put short choices on one line' }))
    expect(onChoicesOnOneLine).toHaveBeenCalledTimes(1)
  })

  it('Spread the answers clears the pattern in the real studio state', () => {
    render(<Harness initial={[mcq(2), mcq(2), mcq(2), mcq(2), mcq(2), mcq(2)]} />)
    fireEvent.click(screen.getByRole('button', { name: /Spread the answers/ }))
    expect(screen.getByText('Answer key is spread out')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Spread the answers/ })).toBeNull()
  })

  it('Mix the topics separates neighbours in the real studio state', () => {
    render(<Harness initial={[mcq(0, 'F'), mcq(1, 'F'), mcq(2, 'D'), mcq(3, 'D')]} />)
    fireEvent.click(screen.getByRole('button', { name: /Mix the topics/ }))
    expect(screen.getByText('Topics are mixed')).toBeTruthy()
  })

  it('says so, and disables the fix, when nothing can move', () => {
    const locked = [mcq(1), mcq(1), mcq(1)].map((s) => ({ ...s, question: { ...s.question, locked: true } }))
    const onSpread = vi.fn()
    render(<PaperPatternsPanel answerKey={analyseAnswerKey(locked, { choiceCount: 4 })} onSpreadAnswers={onSpread} />)
    const button = screen.getByRole('button', { name: /Spread the answers/ })
    expect(button.disabled).toBe(true)
    expect(screen.getByText(/fixed in place/)).toBeTruthy()
  })
})
