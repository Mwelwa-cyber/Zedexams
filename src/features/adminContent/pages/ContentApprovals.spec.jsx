/** /admin/approvals: nothing is published unread, empty or with an answer nobody chose. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

const db = vi.hoisted(() => ({ getPendingApprovals: vi.fn(), approveContent: vi.fn(async () => {}), rejectContent: vi.fn(async () => {}), getQuestions: vi.fn() }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => db }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import ContentApprovals from './ContentApprovals'

const QUIZ = { id: 'q1', contentType: 'quiz', title: 'Fractions', subject: 'Mathematics', grade: '7', questionCount: 1, authorName: 'Mrs Banda' }
const GOOD = { id: 'a', type: 'mcq', text: 'Which is a noun?', options: ['run', 'table', 'red', 'fast'], correctAnswer: 1 }
const open = () => render(<MemoryRouter><ToastProvider><ContentApprovals /></ToastProvider></MemoryRouter>)

describe('ContentApprovals', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says who sent it and opens it to read', async () => {
    db.getPendingApprovals.mockResolvedValue([QUIZ, { id: 'n1', contentType: 'lesson', title: 'Soil' }])
    open()
    expect(await screen.findByText(/by Mrs Banda/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Open and read' }).map(a => a.getAttribute('href')))
      .toEqual(['/admin/quizzes/q1/edit', '/notes/n1'])
  })

  it('approves a finished quiz and says so', async () => {
    db.getPendingApprovals.mockResolvedValue([QUIZ])
    db.getQuestions.mockResolvedValue([GOOD])
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Approve and publish' }))
    expect(await screen.findByText('“Fractions” is published.')).toBeInTheDocument()
    expect(db.approveContent).toHaveBeenCalledWith('quiz', 'q1', 'admin1', QUIZ)
  })

  it('refuses one with no answer chosen, and one with no questions', async () => {
    db.getPendingApprovals.mockResolvedValue([QUIZ, { ...QUIZ, id: 'q2', title: 'Empty', questionCount: 0 }])
    db.getQuestions.mockResolvedValue([{ ...GOOD, correctAnswer: 0, answerKnown: false }])
    open()
    const [first, second] = await screen.findAllByRole('button', { name: 'Approve and publish' })
    expect(second).toBeDisabled()
    await userEvent.click(first)
    expect(await screen.findByRole('alert')).toHaveTextContent(/1 question with no answer chosen/)
    expect(db.approveContent).not.toHaveBeenCalled()
  })

  it('keeps the typed reason when the reject fails', async () => {
    db.getPendingApprovals.mockResolvedValue([QUIZ])
    db.rejectContent.mockRejectedValueOnce(new Error('offline'))
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    await userEvent.type(screen.getByLabelText(/What needs to be fixed/), 'Question 3 is wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Reject it' }))
    expect(await screen.findByText(/was not rejected/)).toBeInTheDocument()
    expect(screen.getByLabelText(/What needs to be fixed/)).toHaveValue('Question 3 is wrong')
  })

  it('a failed read is not "all caught up"', async () => {
    db.getPendingApprovals.mockRejectedValue(new Error('offline'))
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    await waitFor(() => expect(screen.queryByText(/caught up/)).not.toBeInTheDocument())
  })
})
