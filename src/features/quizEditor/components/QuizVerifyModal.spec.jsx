import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
})
