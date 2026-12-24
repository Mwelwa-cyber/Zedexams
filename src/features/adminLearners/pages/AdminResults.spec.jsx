/** /admin/results: names people, says what it covers, and never calls a failed read empty. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const db = vi.hoisted(() => ({ getAllResults: vi.fn() }))
vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => db, ADMIN_QUERY_LIMIT: 200 }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import AdminResults from './AdminResults'

const open = (url = '/admin/results') => render(<MemoryRouter initialEntries={[url]}><AdminResults /></MemoryRouter>)
const row = (n, more = {}) => ({ id: `r${n}`, userId: `u${n}`, userName: `Learner ${n}`, quizTitle: `Quiz ${n}`, grade: '7', subject: 'English', percentage: 60, score: 6, totalMarks: 10, ...more })

describe('AdminResults', () => {
  beforeEach(() => db.getAllResults.mockReset())

  it('finds a learner by name and links to their page', async () => {
    db.getAllResults.mockResolvedValue([row(1, { userName: 'Chanda Mwale' }), row(2)])
    open()
    await userEvent.type(await screen.findByLabelText('Search results'), 'chanda')
    expect(await screen.findByText('Matching results')).toBeInTheDocument()
    expect(screen.queryByText('Learner 2')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Chanda Mwale/ }))
    expect(screen.getByRole('link', { name: 'Open Chanda Mwale’s page' })).toHaveAttribute('href', '/admin/learners/u1')
  })

  it('shows 25 at a time and calls a full read the newest 200', async () => {
    db.getAllResults.mockResolvedValue(Array.from({ length: 200 }, (_, i) => row(i)))
    open()
    expect(await screen.findByText('Newest 200')).toBeInTheDocument()
    expect(screen.getAllByText(/^Quiz \d+$/)).toHaveLength(25)
    await userEvent.click(screen.getByRole('button', { name: /more/i }))
    expect(screen.getAllByText(/^Quiz \d+$/)).toHaveLength(50)
  })

  it('opens on the filters in the address', async () => {
    db.getAllResults.mockResolvedValue([row(1), row(2, { grade: '6' })])
    open('/admin/results?grade=6')
    expect(await screen.findByText('Quiz 2')).toBeInTheDocument()
    expect(screen.queryByText('Quiz 1')).not.toBeInTheDocument()
  })

  it('a failed read offers Try again, and is not an empty list', async () => {
    db.getAllResults.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([row(1)])
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    expect(screen.queryByText('No results yet')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Quiz 1')).toBeInTheDocument()
    expect(db.getAllResults).toHaveBeenCalledWith(undefined, { throwOnError: true })
  })
})
