/**
 * Timed practice and the Android back button.
 *
 * Leaving files the attempt as abandoned, so Leave and back both ask first. Driven through handleBackPress(), the call the
 * Capacitor listener makes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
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
import { tapClock } from '../../../shared/hooks/useTapGuard'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'

/** The clock is the learner's to start. */
async function startRun() {
  fireEvent.click(await screen.findByRole('button', { name: 'Start' }))
  await screen.findByRole('button', { name: 'Finish' })
}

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

let clock = 0
beforeEach(() => {
  vi.clearAllMocks()
  // Every tap here is a second after the last, so none is a double tap.
  vi.spyOn(tapClock, 'now').mockImplementation(() => { clock += 1000; return clock })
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
    await startRun()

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
    await startRun()
    await waitFor(() => {
      let handled
      act(() => { handled = handleBackPress() })
      expect(handled).toBe(true)
    })
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave' }))
    expect(await screen.findByText('PAPER PAGE')).toBeInTheDocument()
    expect(mocks.abandonPaperAttempt).toHaveBeenCalledWith('att1')
  })

  it('once the paper is submitted there is nothing to ask', async () => {
    renderRun()
    await startRun()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    // Finish asks first; Keep going leaves the run alone.
    expect(screen.getByText('Finish now?')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Keep going'))
    expect(mocks.submitPaperAttempt).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Finish' }).at(-1))
    await waitFor(() => expect(mocks.submitPaperAttempt).toHaveBeenCalled())
    await waitFor(() => expect(handleBackPress()).toBe(false))
    expect(screen.queryByText('Leave this practice run?')).toBeNull()
  })

  it('starts no clock and files nothing until the learner taps Start', async () => {
    renderRun()
    await screen.findByRole('button', { name: 'Start' })
    expect(screen.getByText(/You have 60 minutes\. The clock starts when you tap Start/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finish' })).toBeNull()
    expect(mocks.startPaperAttempt).not.toHaveBeenCalled()
    // Nothing is running, so back is not stopped.
    expect(handleBackPress()).toBe(false)
  })

  it('offers no Start when the paper cannot be opened, and Try again brings it', async () => {
    mocks.getPaper.mockResolvedValue({
      id: 'p1', status: 'published', title: 'Mathematics 2024', grade: 7, year: 2024,
      subject: 'mathematics', durationMinutes: 60, pdfPath: 'papers/a/p1/paper.pdf',
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.resolvePaperUrl.mockRejectedValueOnce(new Error('offline')).mockResolvedValue('https://cdn.test/p.pdf')
    renderRun()
    const again = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
    fireEvent.click(again)
    await startRun()
    expect(mocks.startPaperAttempt).toHaveBeenCalledTimes(1)
  })

  it('has a Leave button on screen that asks the same question, with staying first', async () => {
    renderRun()
    await startRun()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    const ask = screen.getByRole('alertdialog')
    expect(ask).toHaveTextContent('Leave this practice run?')
    expect([...ask.querySelectorAll('button')].map((b) => b.textContent.trim())).toEqual(['Keep going', 'Leave'])
    expect(mocks.abandonPaperAttempt).not.toHaveBeenCalled()
  })

  it('has a way back before the clock starts', async () => {
    renderRun()
    await screen.findByRole('button', { name: 'Start' })
    fireEvent.click(screen.getByRole('button', { name: 'Back to the paper' }))
    expect(await screen.findByText('PAPER PAGE')).toBeInTheDocument()
    expect(mocks.startPaperAttempt).not.toHaveBeenCalled()
  })

  it('ends on the time, with one main step and the way to the paper', async () => {
    renderRun()
    await startRun()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Finish' }).at(-1))
    expect(await screen.findByRole('heading', { level: 1, name: 'Time recorded' })).toBeInTheDocument()
    expect(document.querySelectorAll('.lhx-btn-primary')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Read this paper' }))
    expect(await screen.findByText('PAPER PAGE')).toBeInTheDocument()
  })
})

describe('after a timed practice', () => {
  it('shows the answers on the paper page, never the file in a new tab', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    mocks.getPaper.mockResolvedValue({
      id: 'p1', status: 'published', title: 'Mathematics 2024', grade: 7, year: 2024,
      subject: 'mathematics', durationMinutes: 60, markSchemePath: 'papers/a/p1/answers.pdf',
    })
    renderRun()
    await startRun()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    const sure = await screen.findByText('Keep going')
    fireEvent.click(within(sure.closest('button').parentElement).getByRole('button', { name: 'Finish' }))
    fireEvent.click(await screen.findByRole('button', { name: 'See the answers' }))
    expect(await screen.findByText('PAPER PAGE')).toBeInTheDocument()
    expect(opened).not.toHaveBeenCalled()
    expect(mocks.resolvePaperUrl).not.toHaveBeenCalled()
  })
})
