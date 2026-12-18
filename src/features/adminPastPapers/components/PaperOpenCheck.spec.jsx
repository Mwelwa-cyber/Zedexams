/**
 * Behaviour tests for PaperOpenCheck.jsx — the "Check papers and quizzes"
 * button on /admin/papers.
 *
 * Scope: what an admin sees. Nothing runs until the button is pressed; a
 * failing paper is listed by name with its reason and a link to the Studio;
 * a paper that merely carries a warning is not counted as failing; and a
 * check that cannot finish says so instead of showing an empty "all fine".
 *
 * The reads are mocked. The verdict rules are the real ones and have their
 * own plain-node test (lib/paperOpenCheckCore.test.js).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const mockCheck = vi.fn()
vi.mock('../services/paperOpenCheckService', () => ({
  checkPapersOpen: (...a) => mockCheck(...a),
}))

import PaperOpenCheck from './PaperOpenCheck'
import { FILE_STATE, QUIZ_READ, checkPaperOpens } from '../lib/paperOpenCheckCore.js'

const paper = (id, title, over = {}) => ({
  id,
  title,
  status: 'published',
  subject: 'english',
  grade: '7',
  quizId: `q-${id}`,
  quizStatus: 'attached',
  assets: [{ path: `papers/owner/${id}/paper.pdf`, filename: 'paper.pdf' }],
  ...over,
})

const quiz = (paperId, over = {}) => ({
  isPublished: true,
  publicAccess: true,
  quizType: 'past_paper',
  status: 'published',
  subject: 'english',
  grade: '7',
  linkedPaperId: paperId,
  questionCount: 60,
  ...over,
})

const verdict = (p, quizOver = {}) => checkPaperOpens({
  paper: p,
  quizRead: QUIZ_READ.FOUND,
  quiz: quiz(p.id, quizOver),
  questionCount: 60,
  fileStates: { [p.assets[0].path]: FILE_STATE.FOUND },
})

const FINE = paper('fine', 'Grade 7 English 2024')
const OFF = paper('off', 'Grade 7 Science 2020')
const LABELLED = paper('labelled', 'Grade 7 Maths 2023')
const DRAFT = paper('draft', 'Grade 7 Draft paper', { status: 'draft' })
const PAPERS = [FINE, OFF, LABELLED, DRAFT]

function renderCheck(props = {}) {
  return render(
    <MemoryRouter>
      <PaperOpenCheck papers={PAPERS} {...props} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockCheck.mockReset()
})

describe('PaperOpenCheck', () => {
  it('reads nothing until the button is pressed', () => {
    renderCheck()
    expect(screen.getByRole('button', { name: 'Check papers and quizzes' })).toBeEnabled()
    expect(screen.getByText(/It changes nothing/)).toBeInTheDocument()
    expect(mockCheck).not.toHaveBeenCalled()
  })

  it('cannot be pressed while the list is loading or when nothing is published', () => {
    const { unmount } = renderCheck({ disabled: true })
    expect(screen.getByRole('button', { name: 'Check papers and quizzes' })).toBeDisabled()
    unmount()
    renderCheck({ papers: [DRAFT] })
    expect(screen.getByRole('button', { name: 'Check papers and quizzes' })).toBeDisabled()
  })

  it('lists a paper whose quiz is switched off, with the reason and a Studio link', async () => {
    mockCheck.mockResolvedValue([
      verdict(FINE),
      verdict(OFF, { isPublished: false, publicAccess: false }),
      verdict(LABELLED, { status: 'draft' }),
    ])
    const user = userEvent.setup()
    renderCheck()
    await user.click(screen.getByRole('button', { name: 'Check papers and quizzes' }))

    expect(await screen.findByText(/1 of 3 published papers will not open properly\. Checked at \d{2}:\d{2}\./)).toBeInTheDocument()
    expect(mockCheck).toHaveBeenCalledTimes(1)
    expect(mockCheck.mock.calls[0][0]).toBe(PAPERS)

    const failing = screen.getByRole('region', { name: 'Will not open (1)' })
    expect(within(failing).getByText('Grade 7 Science 2020')).toBeInTheDocument()
    expect(within(failing).getByText(/The quiz is switched off \(not published and not public\)/)).toBeInTheDocument()
    expect(within(failing).getByRole('link', { name: 'Open in Studio' })).toHaveAttribute('href', '/admin/papers/off/edit')

    // A quiz that is on but labelled draft opens today: a warning, not a failure.
    const warnings = screen.getByRole('region', { name: 'Opens now, worth fixing (1)' })
    expect(within(warnings).getByText('Grade 7 Maths 2023')).toBeInTheDocument()
    expect(within(warnings).getByText(/still labelled "draft"/)).toBeInTheDocument()

    // The healthy paper is not listed anywhere.
    expect(screen.queryByText('Grade 7 English 2024')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled()
  })

  it('says so plainly when every paper opens', async () => {
    mockCheck.mockResolvedValue([verdict(FINE), verdict(OFF), verdict(LABELLED)])
    const user = userEvent.setup()
    renderCheck()
    await user.click(screen.getByRole('button', { name: 'Check papers and quizzes' }))

    expect(await screen.findByText(/3 published papers checked at \d{2}:\d{2}\. Nothing found that would stop a learner\./)).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('reports a check that could not finish instead of showing an empty result', async () => {
    mockCheck.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    renderCheck()
    await user.click(screen.getByRole('button', { name: 'Check papers and quizzes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The check could not finish. Nothing was changed.')
    expect(screen.queryByText(/Nothing found that would stop a learner/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check papers and quizzes' })).toBeEnabled()
  })
})
