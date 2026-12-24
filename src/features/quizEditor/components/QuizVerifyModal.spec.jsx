import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { emptyQuestion } from '../../../utils/quizSections.js'

const { verify } = vi.hoisted(() => ({ verify: vi.fn() }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => verify }))
vi.mock('../../../firebase/config', () => ({ default: {} }))

import QuizVerifyModal from './QuizVerifyModal'

describe('QuizVerifyModal', () => {
  it('checks once per opening, however often the Studio re-renders', async () => {
    verify.mockResolvedValue({ data: { verdict: 'pass', overallScore: 95, scores: {}, summary: 'Looks good', blockers: [], warnings: [] } })
    const props = () => ({
      open: true,
      quizId: 'q1',
      form: { grade: '7' },
      parts: [],
      sections: [{ id: 's', kind: 'standalone', question: emptyQuestion({ text: 'Name it', imageDiagram: { libraryKey: 'triangle', params: {} } }) }],
      onClose: () => {}, onPublish: () => {}, onFixIssues: () => {},
    })
    const { rerender } = render(<QuizVerifyModal {...props()} />)
    expect(await screen.findByText('Looks good')).toBeInTheDocument()
    rerender(<QuizVerifyModal {...props()} />)
    expect(screen.getByText('Looks good')).toBeInTheDocument()
    expect(verify).toHaveBeenCalledTimes(1)
    expect(verify.mock.calls[0][0].questions[0].imageDiagram).toEqual({ libraryKey: 'triangle' })

    rerender(<QuizVerifyModal {...props()} open={false} />)
    rerender(<QuizVerifyModal {...props()} />)
    expect(verify).toHaveBeenCalledTimes(2)
  })

  it('uses the caller’s words and takes the teacher to the question', async () => {
    verify.mockResolvedValue({ data: {
      verdict: 'fail', overallScore: 40, scores: {}, summary: 'One to fix', warnings: [],
      blockers: [{ severity: 'blocker', questionIndex: 1, category: 'answer', message: 'Two answers are right.' }],
    } })
    const onGoToQuestion = vi.fn()
    const base = { open: true, form: {}, parts: [], sections: [], onClose: () => {} }
    const { rerender } = render(
      <QuizVerifyModal
        {...base} quizId="p1" onGoToQuestion={onGoToQuestion}
        wording={{ badge: '', title: 'Paper check', blockers: n => `${n} to fix before printing`, blockerBadge: 'Fix' }}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Paper check' })).toBeInTheDocument()
    expect(await screen.findByText('1 to fix before printing')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/quiz|publish|blocker|vex/i)
    fireEvent.click(screen.getByRole('button', { name: 'Go to question 2' }))
    expect(onGoToQuestion).toHaveBeenCalledWith(1)

    // The quiz editor passes neither, and reads as it always did.
    rerender(<QuizVerifyModal {...base} quizId="q2" onPublish={() => {}} />)
    expect(await screen.findByText(/must fix before publishing/)).toBeInTheDocument()
    expect(screen.getByText('Quiz Quality Check')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Go to question/ })).toBeNull()
  })
})
