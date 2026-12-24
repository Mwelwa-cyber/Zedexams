/**
 * RegisterPrintView — Print & Export.
 *
 * "What do you need?" picks the document (Monthly register, Term summary, One
 * learner); the dates, one main Download PDF button and the sheet itself
 * follow. Every format that could be exported before is still here, and what
 * is sent to the printer is the same document as before.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
// Downloads are for trial, Pro and Max teachers (teacherDownloads.js); a Pro
// teacher here so the export paths under test run.
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher-1' }, userProfile: { teacherPlan: 'pro' }, isAdmin: false }),
}))
import { render, screen, within, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../../../../shared/components/Toast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))
vi.mock('../../../../utils/schoolProfileService', () => ({
  getSchoolProfile: vi.fn(async () => ({ schoolName: 'Jemareen Academy', address: 'Lusaka' })),
}))

const printAttendanceHtml = vi.fn()
const downloadAttendancePdf = vi.fn(() => Promise.resolve())
const downloadAttendanceCsv = vi.fn(() => Promise.resolve())
const downloadAttendanceXlsx = vi.fn(() => Promise.resolve())
vi.mock('../../lib/attendanceExportService', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    printAttendanceHtml: (...a) => printAttendanceHtml(...a),
    downloadAttendancePdf: (...a) => downloadAttendancePdf(...a),
    downloadAttendanceCsv: (...a) => downloadAttendanceCsv(...a),
    downloadAttendanceXlsx: (...a) => downloadAttendanceXlsx(...a),
  }
})
const downloadTermSummaryDocx = vi.fn(() => Promise.resolve())
const downloadLearnerReportDocx = vi.fn(() => Promise.resolve())
vi.mock('../../../../engines/export-engine/attendanceToDocx', () => ({
  downloadTermSummaryDocx: (...a) => downloadTermSummaryDocx(...a),
  downloadLearnerReportDocx: (...a) => downloadLearnerReportDocx(...a),
}))

import RegisterPrintView from './RegisterPrintView'
import {
  buildOfficialRegisterHtml, buildTermSummaryHtml, buildLearnerReportHtml, buildRegisterExportModel,
} from '../../lib/attendanceExportService'
import { buildTermDays, resolveTermInfo } from '../../../../utils/attendanceCalendarResolver'

let clientWidth
beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  }
  // jsdom lays nothing out; give the preview column a width so the sheet draws.
  clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 })
})
afterAll(() => {
  if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth)
})

const TODAY = '2026-06-15'
const termInfo = resolveTermInfo({ term: 'Term 2', year: 2026 })
const days = buildTermDays({ termInfo, todayIso: TODAY })
const roster = [
  { id: 'b', fullName: 'Bwalya Mwansa', admissionNumber: 'ADM-2', learnerNumber: '2', order: 2, status: 'active' },
  { id: 'a', fullName: 'Amos Banda', admissionNumber: 'ADM-1', learnerNumber: '1', order: 1, status: 'active' },
]
const register = { id: 'c1', className: 'Grade 4 Blue', grade: '4', school: 'Jemareen Academy' }
const hook = {
  roster,
  termInfo,
  daysWithRecords: days.map((d) => ({ ...d, records: d.markable ? { a: { status: 'present' }, b: { status: d.date === TODAY ? 'absent' : 'present' } } : {} })),
  todayIso: TODAY,
}

function modelFor(range = null) {
  return buildRegisterExportModel({
    register, school: { schoolName: 'Jemareen Academy', address: 'Lusaka' }, teacherName: 'Mr M. Chisenga',
    termInfo, daysWithRecords: hook.daysWithRecords, roster, range, printedOn: TODAY,
  })
}
const JUNE = (() => {
  const june = days.filter((d) => d.date.startsWith('2026-06'))
  return { from: june[0].date, to: june[june.length - 1].date }
})()

async function renderView(props = {}) {
  render(<RegisterPrintView registerHook={hook} register={register} uid="t1" teacherName="Mr M. Chisenga" policy={undefined} {...props} />)
  await act(async () => {}) // the school profile settles
}

const sheet = () => document.querySelector('iframe[title="Print preview"]')

beforeEach(() => vi.clearAllMocks())

describe('RegisterPrintView', () => {
  it('asks what is needed first, and opens on this month\'s register', async () => {
    await renderView()
    const docs = screen.getByRole('radiogroup', { name: 'Document' })
    expect(within(docs).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'Monthly registerThe official sheet, month by month',
      'Term summaryTotals and rates for every learner',
      'One learnerA report to send home to a parent',
    ])
    expect(within(docs).getByRole('radio', { name: /Monthly register/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Month')).toHaveValue('2026-06')
    expect(screen.getByText('File name: Grade 4 Blue Register, June 2026.pdf')).toBeInTheDocument()
    expect(screen.getByText(/A4, landscape/)).toBeInTheDocument()
  })

  it('shows the sheet itself, one page for the chosen month', async () => {
    await renderView()
    expect(screen.getByText('Preview · page 1 of 1 · June 2026')).toBeInTheDocument()
    const html = sheet().getAttribute('srcdoc')
    expect(html).toContain('CLASS REGISTER')
    expect(html).toContain('June 2026')
    expect(html).toContain('Amos Banda')
  })

  it('downloads the monthly register as a PDF with a name a teacher can find again', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(downloadAttendancePdf).toHaveBeenCalledTimes(1)
    const [html, name, opts] = downloadAttendancePdf.mock.calls[0]
    expect(html).toBe(buildOfficialRegisterHtml(modelFor(JUNE)))
    expect(name).toBe('Grade 4 Blue Register, June 2026.pdf')
    expect(opts).toEqual({ orientation: 'landscape' })
  })

  it('prints, and still exports the register to Excel and CSV', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(printAttendanceHtml).toHaveBeenCalledWith(buildOfficialRegisterHtml(modelFor(JUNE)))

    await user.click(screen.getByRole('button', { name: 'Excel' }))
    expect(downloadAttendanceXlsx.mock.calls[0][1]).toBe('Grade 4 Blue Register, June 2026.xlsx')
    expect(downloadAttendanceXlsx.mock.calls[0][2]).toBe('Register')
    await user.click(screen.getByRole('button', { name: 'CSV' }))
    expect(downloadAttendanceCsv.mock.calls[0][1]).toBe('Grade 4 Blue Register, June 2026.csv')
    // The register has never had a Word version.
    expect(screen.queryByRole('button', { name: 'Word file' })).toBeNull()
  })

  it('prints the whole term one month to a page, and flips through the pages', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.selectOptions(screen.getByLabelText('Month'), 'term')
    expect(screen.getByText('File name: Grade 4 Blue Register, Term 2 2026.pdf')).toBeInTheDocument()
    // Future months are not on the sheet: May and June only, as of 15 June.
    expect(screen.getByText('Preview · page 1 of 2 · May 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('Preview · page 2 of 2 · June 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(downloadAttendancePdf.mock.calls[0][0]).toBe(buildOfficialRegisterHtml(modelFor()))
  })

  it('keeps choosing dates by hand', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.selectOptions(screen.getByLabelText('Month'), 'custom')
    await user.type(screen.getByLabelText('Range start'), '2026-06-08')
    await user.type(screen.getByLabelText('Range end'), '2026-06-12')
    expect(screen.getByText('5 register days in these dates')).toBeInTheDocument()
    expect(screen.getByText('File name: Grade 4 Blue Register, 8 Jun to 12 Jun 2026.pdf')).toBeInTheDocument()
  })

  it('term summary covers the whole term and comes as PDF, Word, Print, Excel and CSV', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.click(screen.getByRole('radio', { name: /Term summary/ }))
    expect(screen.getByLabelText('Dates')).toHaveValue('term')
    expect(screen.getByText('Preview · page 1 of 1')).toBeInTheDocument()
    expect(sheet().getAttribute('srcdoc')).toContain('TERM ATTENDANCE SUMMARY')

    await user.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(downloadAttendancePdf).toHaveBeenCalledWith(
      buildTermSummaryHtml(modelFor()), 'Grade 4 Blue Term summary, Term 2 2026.pdf', { orientation: 'landscape' },
    )
    await user.click(screen.getByRole('button', { name: 'Word file' }))
    await waitFor(() => expect(downloadTermSummaryDocx).toHaveBeenCalledTimes(1))
    expect(downloadTermSummaryDocx.mock.calls[0][1]).toBe('Grade 4 Blue Term summary, Term 2 2026.docx')
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(printAttendanceHtml).toHaveBeenCalledWith(buildTermSummaryHtml(modelFor()))
    await user.click(screen.getByRole('button', { name: 'Excel' }))
    expect(downloadAttendanceXlsx.mock.calls[0][2]).toBe('Summary')
    await user.click(screen.getByRole('button', { name: 'CSV' }))
    expect(downloadAttendanceCsv.mock.calls[0][1]).toBe('Grade 4 Blue Term summary, Term 2 2026.csv')
  })

  it('each document remembers its own dates', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.selectOptions(screen.getByLabelText('Month'), '2026-05')
    await user.click(screen.getByRole('radio', { name: /Term summary/ }))
    expect(screen.getByLabelText('Dates')).toHaveValue('term')
    await user.click(screen.getByRole('radio', { name: /Monthly register/ }))
    expect(screen.getByLabelText('Month')).toHaveValue('2026-05')
  })

  it('one learner: pick the learner, add a comment, and get the report as PDF, Word or print', async () => {
    const user = userEvent.setup()
    await renderView()
    await user.click(screen.getByRole('radio', { name: /One learner/ }))

    // List order, not the order the roster arrived in.
    const picker = screen.getByLabelText('Learner')
    expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual(['Amos Banda (ADM-1)', 'Bwalya Mwansa (ADM-2)'])
    expect(screen.getByText(/A4, portrait/)).toBeInTheDocument()
    expect(sheet().getAttribute('srcdoc')).toContain('LEARNER ATTENDANCE REPORT')

    await user.selectOptions(picker, 'b')
    await user.type(screen.getByLabelText('Teacher comment (optional)'), 'Missed one day.')
    expect(sheet().getAttribute('srcdoc')).toContain('Missed one day.')
    expect(screen.getByText('File name: Bwalya Mwansa attendance, Grade 4 Blue, Term 2 2026.pdf')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(downloadAttendancePdf).toHaveBeenCalledWith(
      buildLearnerReportHtml(modelFor(), 'b', { comment: 'Missed one day.' }),
      'Bwalya Mwansa attendance, Grade 4 Blue, Term 2 2026.pdf',
      { orientation: 'portrait' },
    )
    await user.click(screen.getByRole('button', { name: 'Word file' }))
    await waitFor(() => expect(downloadLearnerReportDocx).toHaveBeenCalledTimes(1))
    expect(downloadLearnerReportDocx.mock.calls[0].slice(1)).toEqual([
      'b', 'Bwalya Mwansa attendance, Grade 4 Blue, Term 2 2026.docx', { comment: 'Missed one day.' },
    ])
    await user.click(screen.getByRole('button', { name: 'Print' }))
    expect(printAttendanceHtml).toHaveBeenCalledWith(buildLearnerReportHtml(modelFor(), 'b', { comment: 'Missed one day.' }))
    // A single learner has no spreadsheet version, as before.
    expect(screen.queryByRole('button', { name: 'Excel' })).toBeNull()
  })

  it('says so when there is nothing marked in the dates, and cannot report on an empty class', async () => {
    const user = userEvent.setup()
    const empty = { ...hook, roster: [], daysWithRecords: [] }
    await renderView({ registerHook: empty })
    expect(screen.getByText(/No marked register days in these dates yet/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /One learner/ }))
    expect(screen.getByLabelText('Learner')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
  })
})
