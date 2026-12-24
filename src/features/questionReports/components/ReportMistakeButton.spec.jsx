/**
 * ReportMistakeButton.spec — the learner's side of "Report a mistake":
 * nothing without a uid, a reason before Send, and what the learner is told
 * for each answer the service can give.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { installPopGuard } from '../../../shared/utils/navHistoryCore'

const mocks = vi.hoisted(() => ({ submitQuestionReport: vi.fn() }))
vi.mock('../../../services/questionReports', () => ({
  submitQuestionReport: mocks.submitQuestionReport,
}))

import ReportMistakeButton from './ReportMistakeButton'

let n = 0
const question = () => ({ id: `q${++n}`, text: 'What is 2+2?', options: ['3', '4'] })

describe('ReportMistakeButton', () => {
  beforeEach(() => mocks.submitQuestionReport.mockReset())

  it('renders nothing for a guest or a question it cannot point at', () => {
    const { container, rerender } = render(<ReportMistakeButton uid={null} surface="quiz" quizId="qz" question={question()} />)
    expect(container.innerHTML).toBe('')
    rerender(<ReportMistakeButton uid="u1" surface="quiz" quizId={null} question={question()} />)
    expect(container.innerHTML).toBe('')
  })

  it('asks what is wrong, sends the report, and then shows Reported', async () => {
    mocks.submitQuestionReport.mockResolvedValue('sent')
    const q = question()
    render(<ReportMistakeButton uid="u1" surface="past_paper" quizId="qz" question={q} questionNumber={3} chosenIndex={0} context="Paper 1" />)
    fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    expect(screen.getByRole('dialog', { name: /what's wrong/i })).toBeTruthy()

    const send = screen.getByRole('button', { name: /send report/i })
    expect(send.disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Wrong answer' }))
    fireEvent.change(screen.getByLabelText(/tell us more/i), { target: { value: 'B is right' } })
    expect(send.disabled).toBe(false)
    fireEvent.click(send)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.submitQuestionReport).toHaveBeenCalledWith(expect.objectContaining({
      uid: 'u1',
      surface: 'past_paper',
      questionPath: `quizzes/qz/questions/${q.id}`,
      reason: 'wrong_answer',
      note: 'B is right',
      questionNumber: 3,
      questionText: 'What is 2+2?',
      options: ['3', '4'],
      chosenIndex: 0,
      context: 'Paper 1',
    }))
    const done = screen.getByRole('button', { name: /you reported this question/i })
    expect(done.disabled).toBe(true)
  })

  it('says so when the question was already reported or the daily limit is reached', async () => {
    mocks.submitQuestionReport.mockResolvedValueOnce('limit')
    render(<ReportMistakeButton uid="u1" surface="quiz" quizId="qz" question={question()} />)
    fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    fireEvent.click(screen.getByRole('radio', { name: 'Spelling or typing' }))
    fireEvent.click(screen.getByRole('button', { name: /send report/i }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringMatching(/try again tomorrow/i))
    expect(screen.queryByRole('button', { name: /send report/i })).toBeNull()
  })

  it('keeps the sheet open with a retry when sending fails, and Escape closes it', async () => {
    mocks.submitQuestionReport.mockResolvedValueOnce('failed')
    render(<ReportMistakeButton uid="u1" surface="quiz" quizId="qz" question={question()} />)
    fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    fireEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    fireEvent.click(screen.getByRole('button', { name: /send report/i }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringMatching(/didn't send/i))
    expect(screen.getByRole('button', { name: /send report/i }).disabled).toBe(false)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not carry a cancelled reason and note onto the next question', () => {
    const { rerender } = render(<ReportMistakeButton uid="u1" surface="quiz" quizId="qz" question={question()} />)
    fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    fireEvent.click(screen.getByRole('radio', { name: 'Wrong answer' }))
    fireEvent.change(screen.getByLabelText(/tell us more/i), { target: { value: 'B is right' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    rerender(<ReportMistakeButton uid="u1" surface="quiz" quizId="qz" question={question()} />)
    if (!screen.queryByRole('dialog')) fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    expect(screen.getByRole('button', { name: /send report/i }).disabled).toBe(true)
    expect(screen.getByLabelText(/tell us more/i).value).toBe('')
  })

  it('closes with the browser Back and stays on the page, even the first of a visit', async () => {
    const settle = () => act(() => new Promise((done) => { setTimeout(done, 60) }))
    window.history.replaceState({ outside: true }, '', '/outside')
    window.history.pushState(null, '', '/daily')
    const remove = installPopGuard()
    const view = render(<BrowserRouter><ReportMistakeButton uid="u1" surface="daily" quizId="qz" question={question()} /></BrowserRouter>)
    fireEvent.click(screen.getByRole('button', { name: /report a mistake/i }))
    await settle()
    act(() => { window.history.back() })
    await settle()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.location.pathname).toBe('/daily')
    view.unmount()
    remove()
  })
})
