/**
 * Timed practice and the Android back button.
 *
 * The run has no exit button, and leaving files the attempt as abandoned —
 * so back must ask first. Driven through handleBackPress(), the call the
 * Capacitor listener makes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, loading: false, authReady: true }),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/PdfPageStream', () => ({ default: () => <div>PDF</div> }))

const mocks = vi.hoisted(() => ({
  getPaper: vi.fn(),
  startPaperAttempt: vi.fn(),
  abandonPaperAttempt: vi.fn(),
  submitPaperAttempt: vi.fn(),
  resolvePaperUrl: vi.fn(),
}))
vi.mock('../../../utils/pastPapers', () => mocks)

import PastPaperPractice from './PastPaperPractice'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'

function renderRun() {
  return render(
    <MemoryRouter initialEntries={['/papers/p1/practice']}>
      <Routes>
        <Route path="/papers/:paperId/practice" element={<PastPaperPractice />} />
        <Route path="/papers/:paperId" element={<div>PAPER PAGE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  __resetBackHandlers()
  mocks.getPaper.mockResolvedValue({
    id: 'p1', status: 'published', title: 'Mathematics 2024', grade: 7, year: 2024,
    subject: 'mathematics', durationMinutes: 60,
  })
  mocks.startPaperAttempt.mockResolvedValue('att1')
  mocks.abandonPaperAttempt.mockResolvedValue()
  mocks.submitPaperAttempt.mockResolvedValue()
})

describe('timed practice — Android back', () => {
  it('asks before leaving a running attempt, and Keep going stays', async () => {
    renderRun()
    await screen.findByText('Mathematics 2024')
    await waitFor(() => expect(mocks.startPaperAttempt).toHaveBeenCalled())
    await screen.findByText('Submit')

    let handled
    await waitFor(() => {
      act(() => { handled = handleBackPress() })
      expect(handled).toBe(true)
    })
    expect(screen.getByText('Leave this practice run?')).toBeInTheDocument()
    expect(screen.getByText(/recorded as left early/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Keep going'))
    expect(screen.queryByText('Leave this practice run?')).toBeNull()
    expect(mocks.abandonPaperAttempt).not.toHaveBeenCalled()
  })

  it('Leave goes to the paper and files the attempt as abandoned', async () => {
    renderRun()
    await screen.findByText('Submit')
    await waitFor(() => {
      let handled
      act(() => { handled = handleBackPress() })
      expect(handled).toBe(true)
    })
    fireEvent.click(screen.getByText('Leave'))
    expect(await screen.findByText('PAPER PAGE')).toBeInTheDocument()
    expect(mocks.abandonPaperAttempt).toHaveBeenCalledWith('att1')
  })

  it('once the paper is submitted there is nothing to ask', async () => {
    renderRun()
    const submit = await screen.findByText('Submit')
    await waitFor(() => expect(submit).not.toBeDisabled())
    fireEvent.click(submit)
    await waitFor(() => expect(mocks.submitPaperAttempt).toHaveBeenCalled())
    await waitFor(() => expect(handleBackPress()).toBe(false))
    expect(screen.queryByText('Leave this practice run?')).toBeNull()
  })

  it('does not start the clock when the paper cannot be opened, and Try again does', async () => {
    mocks.getPaper.mockResolvedValue({
      id: 'p1', status: 'published', title: 'Mathematics 2024', grade: 7, year: 2024,
      subject: 'mathematics', durationMinutes: 60, pdfPath: 'papers/a/p1/paper.pdf',
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.resolvePaperUrl.mockRejectedValueOnce(new Error('offline')).mockResolvedValue('https://cdn.test/p.pdf')
    renderRun()
    const again = await screen.findByRole('button', { name: 'Try again' })
    expect(mocks.startPaperAttempt).not.toHaveBeenCalled()
    fireEvent.click(again)
    await waitFor(() => expect(mocks.startPaperAttempt).toHaveBeenCalled())
  })
})
