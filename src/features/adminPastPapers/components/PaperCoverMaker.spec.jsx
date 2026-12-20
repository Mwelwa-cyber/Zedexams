/**
 * "Make cover pictures" on /admin/papers: counts the published papers still
 * without a picture, makes them one at a time when pressed, and says what it
 * did, failures included.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'admin-1' } }) }))
const { makePaperCover } = vi.hoisted(() => ({ makePaperCover: vi.fn() }))
vi.mock('../services/paperCoverService', () => ({ makePaperCover }))

import PaperCoverMaker from './PaperCoverMaker'

const papers = [
  { id: 'a', title: 'Maths 2016', status: 'published', pdfPath: 'a.pdf' },
  { id: 'b', title: 'English 2016', status: 'published', pdfPath: 'b.pdf' },
  { id: 'c', title: 'Science 2016', status: 'published', pdfPath: 'c.pdf', coverTop: { url: 'https://firebasestorage.googleapis.com/c' } },
  { id: 'd', title: 'Draft', status: 'draft', pdfPath: 'd.pdf' },
]

beforeEach(() => makePaperCover.mockReset())

describe('PaperCoverMaker', () => {
  it('counts only published papers without a picture, and all of them with Make them again', () => {
    render(<PaperCoverMaker papers={papers} />)
    expect(screen.getByRole('button', { name: 'Make cover pictures (2)' })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Make them again' }))
    expect(screen.getByRole('button', { name: 'Make cover pictures (3)' })).toBeInTheDocument()
  })

  it('makes each picture, reports the made ones back and names a failure', async () => {
    const onMade = vi.fn()
    makePaperCover.mockImplementation(async (args) => {
      const { paper } = args || {}
      if (paper?.id === 'b') throw new Error('This paper has no question pages uploaded.')
      return { url: 'https://firebasestorage.googleapis.com/x', path: 'p', page: 1, madeAtMs: 1 }
    })
    render(<PaperCoverMaker papers={papers} onMade={onMade} />)
    fireEvent.click(screen.getByRole('button', { name: 'Make cover pictures (2)' }))
    await waitFor(() => expect(screen.getByText('Made 1 cover picture. 1 could not be made.')).toBeInTheDocument())
    expect(makePaperCover).toHaveBeenCalledTimes(2)
    expect(makePaperCover).toHaveBeenCalledWith({ uid: 'admin-1', paper: expect.objectContaining({ id: 'a' }) })
    expect(onMade).toHaveBeenCalledWith('a', expect.objectContaining({ page: 1 }))
    expect(screen.getByText(/English 2016: This paper has no question pages uploaded\./)).toBeInTheDocument()
  })

  it('has nothing to do when every paper has a picture', () => {
    render(<PaperCoverMaker papers={[papers[2]]} />)
    expect(screen.getByRole('button', { name: 'Make cover pictures (0)' })).toBeDisabled()
  })
})
