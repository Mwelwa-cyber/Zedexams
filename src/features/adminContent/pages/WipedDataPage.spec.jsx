import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const h = vi.hoisted(() => ({ check: vi.fn(), fix: vi.fn(), download: vi.fn() }))
vi.mock('../services/wipedDataService', () => ({ checkWipedData: h.check, fixWipedTotals: h.fix }))
vi.mock('../../../utils/csvExport', () => ({ downloadCSV: h.download }))
const { default: WipedDataPage } = await import('./WipedDataPage')

const levels = { content: 'Passages or Parts lost (needs a backup)', counts: 'Only the totals are wrong' }
const row = { id: 'q1', type: 'quiz', result: 'content', name: 'Mock', grade: '7', lastWritten: '2026-12-01', whatWasLost: '1 passage missing' }
const clean = (kind) => ({ kind, checked: 4, rows: [], unread: 0, levels })

describe('WipedDataPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('checks nothing until asked, then lists what was lost and offers the list', async () => {
    h.check.mockImplementation(async (kind) => (kind === 'quizzes' ? { ...clean(kind), rows: [row] } : clean(kind)))
    render(<WipedDataPage />)
    expect(h.check).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
    expect(await screen.findByText('Mock')).toBeInTheDocument()
    expect(screen.getByText('4 quizzes were checked. 1 needs a look.')).toBeInTheDocument()
    expect(screen.getByText('4 classes were checked. None look wiped.')).toBeInTheDocument()
    expect(screen.queryByText(levels.counts)).not.toBeInTheDocument()
    // Saving a wiped quiz destroys the proof, so the page does not lead there.
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Download the list' }))
    expect(h.download).toHaveBeenCalledWith('wiped-data.csv', [row])
  })

  it('fixes only the totals group, and says what was not fixed', async () => {
    const wrong = (id) => ({ ...row, id, name: id, result: 'counts' })
    h.check.mockImplementation(async (kind) => (kind === 'quizzes'
      ? { ...clean(kind), levels: { ...levels, hidden: 'Hidden' }, rows: [row, wrong('a'), wrong('b'), { ...row, id: 'h', name: 'h', result: 'hidden' }] }
      : clean(kind)))
    h.fix.mockResolvedValue({ fixed: ['a'], left: [], failed: ['b'] })
    render(<WipedDataPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
    expect(await screen.findByText('4 quizzes were checked. 3 need a look.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fix the totals' }))
    expect(h.fix.mock.calls).toEqual([['quizzes', ['a', 'b']]])
    expect(await screen.findByRole('alert')).toHaveTextContent('1 quiz now has the right totals. 1 could not be confirmed.')
    expect(screen.queryByText('a')).not.toBeInTheDocument()
    expect(screen.getByText('b')).toBeInTheDocument()
    expect(screen.getByText('Mock')).toBeInTheDocument()
  })

  it('never shows a failed or partial check as a clean one', async () => {
    h.check.mockImplementation(async (kind) => {
      if (kind === 'classes') throw new Error('deadline-exceeded')
      return { ...clean(kind), rows: [row], unread: 2 }
    })
    render(<WipedDataPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
    const alerts = await screen.findAllByRole('alert')
    expect(alerts[0]).toHaveTextContent('2 quizzes could not be read, so this result is not complete.')
    expect(alerts[1]).toHaveTextContent('nothing is known about the classes')
    expect(screen.queryByText(/None look wiped/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Download the incomplete list' }))
    expect(h.download).toHaveBeenCalledWith('wiped-data-INCOMPLETE.csv', [row])
  })
})
