import { describe, it, expect, vi, beforeEach } from 'vitest'
// Downloads are for trial, Pro and Max teachers (teacherDownloads.js); a Pro
// teacher here so the export paths under test run.
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

import ResultsAnalysisView from './ResultsAnalysisView'
import MarkEntryGrid from './MarkEntryGrid'

const downloadResultsAnalysisDocx = vi.fn(async () => {})
vi.mock('../../../engines/export-engine/resultsAnalysisToDocx', () => ({
  downloadResultsAnalysisDocx: (...args) => downloadResultsAnalysisDocx(...args),
}))
vi.mock('../../../utils/classRecords', () => ({ saveRecordMarks: vi.fn() }))
vi.mock('../../../shared/components/Toast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}))

const columns = [
  { key: 'q1', label: '1', max: 1, topic: 'Plants' },
  { key: 'q2', label: '2', max: 2, topic: 'Food chains' },
]
const record = {
  id: 'rec-1',
  type: 'assessment',
  title: 'Science Test 1',
  subject: 'Integrated Science',
  term: 'Term 3',
  year: 2026,
  columns,
  rosterSnapshot: [
    { rosterId: 'a', fullName: 'Mary Banda', gender: 'F' },
    { rosterId: 'b', fullName: 'John Phiri', gender: 'M' },
    { rosterId: 'c', fullName: 'Peter Mumba', gender: 'M' },
  ],
  marks: {
    a: { q1: 1, q2: 2 },
    b: { q1: 0, q2: 0 },
    // c absent
  },
}
const register = { id: 'c1', className: '7A', grade: '7', school: 'Test School' }

describe('ResultsAnalysisView', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the pass rate, boys and girls, and the questions to re-teach', () => {
    render(<ResultsAnalysisView record={record} register={register} onBack={() => {}} />)
    expect(screen.getByText('2/3')).toBeInTheDocument()
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0)
    expect(screen.getByText('Boys')).toBeInTheDocument()
    expect(screen.getByText('Girls')).toBeInTheDocument()
    expect(screen.getByText(/^Re-teach th/)).toBeInTheDocument()
    expect(screen.getAllByText('Q2').length).toBeGreaterThan(0)
    expect(screen.getByText('Failed Q1, Q2')).toBeInTheDocument()
    expect(screen.getByText('Absent (1)')).toBeInTheDocument()
    expect(screen.getByText('Peter Mumba')).toBeInTheDocument()
  })

  it('opens a question tile to show who failed it', () => {
    render(<ResultsAnalysisView record={record} register={register} />)
    const tile = screen.getByRole('button', { name: /^Q1: \d+% failed$/ })
    fireEvent.click(tile)
    expect(tile).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/^Failed:/).parentElement.textContent).toMatch(/John Phiri/)
  })

  it('prints a separate report page, not the screen', () => {
    const doc = { open: vi.fn(), write: vi.fn(), close: vi.fn() }
    const print = vi.fn()
    const open = vi.spyOn(window, 'open').mockReturnValue({ document: doc, focus: vi.fn(), print })
    vi.useFakeTimers()
    render(<ResultsAnalysisView record={record} register={register} />)
    fireEvent.click(screen.getByRole('button', { name: 'Print report' }))
    expect(open).toHaveBeenCalledTimes(1)
    const html = doc.write.mock.calls[0][0]
    expect(html).toContain('Results Analysis')
    expect(html).toContain('Test School')
    // The page opens the dialog: the site refuses scripts inside the report.
    expect(html).not.toContain('<script')
    vi.advanceTimersByTime(500)
    vi.useRealTimers()
    expect(print).toHaveBeenCalledTimes(1)
    open.mockRestore()
  })

  it('uses the live marks it is given over the saved ones', () => {
    render(<ResultsAnalysisView record={record} register={register} marks={{ a: { q1: 1, q2: 2 }, b: { q1: 1, q2: 2 }, c: { q1: 1, q2: 1 } }} />)
    expect(screen.getByText('3/3')).toBeInTheDocument()
    expect(screen.getByText('Every learner who sat passed.')).toBeInTheDocument()
  })

  it('shows an empty state before any marks are entered', () => {
    render(<ResultsAnalysisView record={{ ...record, marks: {} }} register={register} />)
    expect(screen.getByText('No marks yet')).toBeInTheDocument()
  })

  it('downloads the Word file with the school details', async () => {
    render(<ResultsAnalysisView record={record} register={register} />)
    fireEvent.click(screen.getByRole('button', { name: /Download Word/i }))
    await waitFor(() => expect(downloadResultsAnalysisDocx).toHaveBeenCalledTimes(1))
    const [analysis, meta, filename] = downloadResultsAnalysisDocx.mock.calls[0]
    expect(analysis.overall.sat).toBe(2)
    expect(meta.school).toBe('Test School')
    expect(meta.gradeLabel).toBe('Grade 7')
    expect(filename).toBe('7a-science-test-1-results-analysis.docx')
  })

  it('tells the teacher how to get a question breakdown for a one-score test', () => {
    const single = { ...record, columns: [{ key: 's', label: 'Score', max: 50 }], marks: { a: { s: 30 } } }
    render(<ResultsAnalysisView record={single} register={register} />)
    expect(screen.getByText(/one column per question/i)).toBeInTheDocument()
    expect(screen.queryByText('Re-teach these questions')).not.toBeInTheDocument()
  })
})

describe('MarkEntryGrid results analysis button', () => {
  it('hands the grid’s live marks to the analysis', () => {
    const onOpenAnalysis = vi.fn()
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} onOpenAnalysis={onOpenAnalysis} />)
    fireEvent.change(screen.getByLabelText('1 mark for Peter Mumba'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Results analysis' }))
    expect(onOpenAnalysis).toHaveBeenCalledTimes(1)
    expect(onOpenAnalysis.mock.calls[0][0].c).toEqual({ q1: 1 })
  })

  it('has no analysis button when none is offered (SBA records)', () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Results analysis' })).not.toBeInTheDocument()
  })

  it('shows each learner’s sex from the class list beside their name', () => {
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.getByRole('columnheader', { name: 'Sex' })).toBeInTheDocument()
    const row = screen.getByText('Peter Mumba').closest('tr')
    expect(row.textContent).toContain('M')
  })

  it('lets a teacher mark one learner at a time with big number buttons', () => {
    const onOpenAnalysis = vi.fn()
    render(<MarkEntryGrid classId="c1" record={record} onClose={() => {}} onSaved={() => {}} onOpenAnalysis={onOpenAnalysis} />)
    fireEvent.click(screen.getByRole('tab', { name: 'One learner' }))
    const q2 = screen.getByRole('group', { name: '2 mark for Mary Banda' })
    fireEvent.click(within(q2).getByRole('button', { name: '1' }))
    fireEvent.click(screen.getByRole('button', { name: /Next learner/ }))
    expect(screen.getByRole('group', { name: '1 mark for John Phiri' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Results analysis' }))
    expect(onOpenAnalysis.mock.calls[0][0].a).toEqual({ q1: 1, q2: 1 })
  })
})
