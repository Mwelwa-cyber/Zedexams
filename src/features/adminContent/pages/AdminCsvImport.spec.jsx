/** /admin/import/csv: the choices can be checked, and a wrong file says so in plain words. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'
import { LEARNER_GRADES } from '../../../config/curriculum'
import { buildCsvTemplate } from '../../../utils/csvQuizImport'

const db = vi.hoisted(() => ({ createQuiz: vi.fn(async () => 'new1'), saveQuestions: vi.fn(async () => {}) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin1' } }) }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => db }))

import AdminCsvImport from './AdminCsvImport'

async function upload(text) {
  render(<MemoryRouter><ToastProvider><AdminCsvImport /></ToastProvider></MemoryRouter>)
  await userEvent.upload(screen.getByLabelText(/Upload your file/), new File([text], 'q.csv', { type: 'text/csv' }))
}

describe('AdminCsvImport', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows every choice with the right one marked, and starts on the open grade', async () => {
    await upload(buildCsvTemplate())
    expect((await screen.findByText(/A\. Mercury/)).closest('li')).toHaveTextContent('right answer')
    expect(screen.getByText(/B\. Venus/).closest('li')).not.toHaveTextContent('right answer')
    expect(screen.getByLabelText('Grade')).toHaveValue(String(LEARNER_GRADES[0]))
  })

  it('makes a draft, never a published quiz', async () => {
    await upload(buildCsvTemplate())
    await userEvent.type(await screen.findByLabelText('Title'), 'Planets')
    await userEvent.click(screen.getByRole('button', { name: /Make a draft quiz \(4 questions\)/ }))
    await waitFor(() => expect(db.saveQuestions).toHaveBeenCalled())
    expect(db.createQuiz.mock.calls[0][0]).toMatchObject({ isPublished: false, status: 'draft', questionCount: 4 })
    expect(await screen.findByText(/Learners do not see it yet/)).toBeInTheDocument()
  })

  it('says what to do about the wrong file, with no column code names', async () => {
    await upload('name,mark\nAnna,4\n')
    const said = await screen.findByText(/This is not the question template/)
    expect(said).not.toHaveTextContent('optionA')
  })

  it('keeps the rows when the save fails', async () => {
    db.createQuiz.mockRejectedValueOnce(new Error('offline'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await upload(buildCsvTemplate())
    await userEvent.type(await screen.findByLabelText('Title'), 'Planets')
    await userEvent.click(screen.getByRole('button', { name: /Make a draft quiz/ }))
    expect(await screen.findByText(/Your rows are still here/)).toBeInTheDocument()
    expect(screen.getByText(/A\. Mercury/)).toBeInTheDocument()
  })
})
