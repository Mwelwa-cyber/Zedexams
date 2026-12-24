import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const SUBJECT = 'Mathematics Syllabus (Grades 4-6)'
const row = (TOPIC, sub, extra = {}) => ({ type: 'data', cells: { TOPIC, 'SUB-TOPIC': sub }, ...extra })

const syllabi = () => ({
  [SUBJECT]: {
    'Form 1': {
      title: 'Form 1',
      columns: ['TOPIC', 'SUB-TOPIC'],
      rows: [
        row('1.1 Cells', 'Plant cells'),
        row('', 'Animal cells'),
        row('1.3 Extra', 'Added here', { __base: { topic: '1.3 Extra', subtopic: 'Added here', occurrence: 0 }, __override: { kind: 'inserted', id: 'doc-9' } }),
        row('1.2 Renamed', 'Food', {
          __base: { topic: '1.2 Nutrition', subtopic: 'Food', occurrence: 0 },
          __override: { kind: 'edited', id: 'doc-1' },
        }),
      ],
    },
  },
})
const saveSyllabusRow = vi.fn()
const removeSyllabusRow = vi.fn()
const saveCbcTopic = vi.fn()
const restoreSyllabusRow = vi.fn()
const listDeletedRows = vi.fn()
const mergedSyllabi = vi.fn()

vi.mock('../../../utils/syllabusKbService', () => ({
  getMergedSyllabi: () => mergedSyllabi(),
  saveSyllabusRow: (...a) => saveSyllabusRow(...a),
  removeSyllabusRow: (...a) => removeSyllabusRow(...a),
  restoreSyllabusRow: (...a) => restoreSyllabusRow(...a),
  invalidateSyllabiCache: vi.fn(),
}))
vi.mock('../services/deletedRows', () => ({ listDeletedRows: (...a) => listDeletedRows(...a) }))
vi.mock('../../../utils/adminCbcKbService', () => ({
  getActiveKbVersion: async () => 'v1',
  KB_VERSION: 'v1',
  listCbcTopics: async () => [],
  saveCbcTopic: (...a) => saveCbcTopic(...a),
  deleteCbcTopic: vi.fn(),
  subtopicName: (s) => s?.name || s || '',
  ASSESSMENT_FORMAT_TYPES: [],
  ASSESSMENT_FORMAT_BANDS: [],
  listAssessmentFormats: async () => [],
  listAssessmentFormatDrafts: async () => [],
  listExamPaperSamples: async () => [],
  saveAssessmentFormat: vi.fn(),
  deleteAssessmentFormat: vi.fn(),
  importBuiltInAssessmentFormats: vi.fn(),
  uploadAssessmentFormatSample: vi.fn(),
  extractAssessmentFormat: vi.fn(),
  deleteAssessmentFormatDraft: vi.fn(),
  approveAssessmentFormatDraft: vi.fn(),
  listPastPapersForExtraction: async () => [],
  analyzeExamPaper: vi.fn(),
  deleteExamPaperSample: vi.fn(),
  synthesizeAssessmentFormat: vi.fn(),
}))
vi.mock('../../../utils/teacherTools', async () => {
  const { TEACHER_GRADES, TEACHER_SUBJECTS } = await import('../../../config/teacherTaxonomy')
  return { TEACHER_GRADES, TEACHER_SUBJECTS }
})
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'a1' } }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../components/SyllabusPdfUploadPanel', () => ({ default: () => null }))
vi.mock('../components/BulkGenerateButton', () => ({ default: () => null }))
vi.mock('../components/BulkPublishQuizzesButton', () => ({ default: () => null }))
vi.mock('../components/ExamPaperLibraryPanel', () => ({ default: () => null }))

import CbcKbAdmin from './CbcKbAdmin'
import { ToastProvider } from '../../../shared/components/Toast'

let goBack
function Address() {
  const { search } = useLocation()
  const navigate = useNavigate()
  goBack = () => navigate(-1)
  return <output data-testid="address">{decodeURIComponent(search)}</output>
}
const show = (at = '/admin/cbc-kb') => render(
  <MemoryRouter initialEntries={[at]}><ToastProvider><CbcKbAdmin /><Address /></ToastProvider></MemoryRouter>,
)
const GONE = { studioSubject: SUBJECT, sheet: 'Form 1', topic: '1.1 Cells', subtopic: 'Root cells', occurrence: 0, overrideId: 'gone-1' }

async function openSheet() {
  show()
  fireEvent.click((await screen.findAllByText(/^Math/))[0])
  await screen.findByText('Animal cells')
}

beforeEach(() => {
  saveSyllabusRow.mockReset().mockResolvedValue({ ok: true })
  removeSyllabusRow.mockReset().mockResolvedValue({ ok: true, id: 'gone-2' })
  restoreSyllabusRow.mockReset().mockResolvedValue({ ok: true })
  listDeletedRows.mockReset().mockResolvedValue([])
  mergedSyllabi.mockReset().mockImplementation(async () => syllabi())
  saveCbcTopic.mockReset().mockResolvedValue('id')
})

describe('CbcKbAdmin rows', () => {
  it('saves a row with a blank TOPIC cell under the topic it sits in, and leaves the cell blank', async () => {
    await openSheet()
    fireEvent.click(screen.getAllByText('edit')[1])
    expect(screen.getByPlaceholderText(/Leave blank to keep this row under “1\.1 Cells”/)).toHaveValue('')
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(saveSyllabusRow).toHaveBeenCalled())
    expect(saveSyllabusRow.mock.calls[0][0]).toMatchObject({
      mode: 'update', topic: '1.1 Cells', subtopic: 'Animal cells', occurrence: 0, overrideId: '',
      cells: { TOPIC: '' },
    })
  })

  it('names a renamed row by its original name and saved change', async () => {
    await openSheet()
    fireEvent.click(screen.getAllByText('edit')[3])
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(saveSyllabusRow).toHaveBeenCalled())
    expect(saveSyllabusRow.mock.calls[0][0]).toMatchObject({
      topic: '1.2 Nutrition', subtopic: 'Food', overrideId: 'doc-1',
    })
  })
})

describe('CbcKbAdmin topics', () => {
  it('saves a new topic under a subject key from the list, not a display label', async () => {
    show()
    fireEvent.click((await screen.findAllByRole('button', { name: /add.*topic/i }))[0])
    const name = document.querySelectorAll('.ss-field input')[0]
    fireEvent.change(name, { target: { value: 'Energy' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add topic' }).at(-1))
    await waitFor(() => expect(saveCbcTopic).toHaveBeenCalled())
    expect(saveCbcTopic.mock.calls[0][0]).toMatchObject({ subject: 'integrated_science', topic: 'Energy' })
  })
})

describe('CbcKbAdmin deleted rows', () => {
  const dialog = () => screen.getByRole('alertdialog')

  it('says the row can come back, and Undo brings the same row back', async () => {
    await openSheet()
    fireEvent.click(screen.getAllByText('delete')[1])
    expect(dialog()).toHaveTextContent('Animal cells')
    expect(dialog()).toHaveTextContent('You can bring it back from “Deleted rows”.')
    listDeletedRows.mockResolvedValue([{ ...GONE, subtopic: 'Animal cells', overrideId: 'gone-2' }])
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Delete' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(restoreSyllabusRow).toHaveBeenCalled())
    expect(restoreSyllabusRow.mock.calls[0][0]).toMatchObject({
      studioSubject: SUBJECT, sheet: 'Form 1', topic: '1.1 Cells', subtopic: 'Animal cells', overrideId: 'gone-2',
    })
    expect(await screen.findByText('The row is back.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('lists rows deleted before, each with a way back', async () => {
    listDeletedRows.mockResolvedValue([GONE, { ...GONE, sheet: 'Form 2', subtopic: 'Other form', overrideId: 'gone-3' }])
    await openSheet()
    const list = screen.getByRole('region', { name: 'Deleted rows' })
    expect(list).toHaveTextContent('Deleted rows (1)')
    expect(list).not.toHaveTextContent('Other form')
    fireEvent.click(within(list).getByRole('button', { name: 'Bring it back' }))
    await waitFor(() => expect(restoreSyllabusRow).toHaveBeenCalledWith(expect.objectContaining({ overrideId: 'gone-1' })))
  })

  it('does not promise a way back for a row that was added here', async () => {
    await openSheet()
    fireEvent.click(screen.getAllByText('delete')[2])
    expect(dialog()).toHaveTextContent('cannot be brought back')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('The row is deleted.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('says when the deleted rows could not be read, never that there are none', async () => {
    listDeletedRows.mockRejectedValue(new Error('offline'))
    await openSheet()
    expect(screen.getByText(/could not load the deleted rows/)).toBeInTheDocument()
  })

  it('asks before putting an edited row back as it was', async () => {
    await openSheet()
    fireEvent.click(screen.getByText('undo change'))
    expect(restoreSyllabusRow).not.toHaveBeenCalled()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Put it back' }))
    await waitFor(() => expect(restoreSyllabusRow).toHaveBeenCalledWith(expect.objectContaining({ overrideId: 'doc-1' })))
  })
})

describe('CbcKbAdmin place', () => {
  it('keeps the subject in the address, and Back returns to the subjects', async () => {
    await openSheet()
    expect(screen.getByTestId('address')).toHaveTextContent(`subject=${SUBJECT.replaceAll(' ', '+')}`)
    fireEvent.change(screen.getByPlaceholderText('Find a row here'), { target: { value: 'animal' } })
    expect(screen.getByTestId('address')).toHaveTextContent('find=animal')
    await waitFor(() => expect(screen.queryByText('Plant cells')).not.toBeInTheDocument())
    act(() => goBack())
    expect(await screen.findByText('Subjects')).toBeInTheDocument()
    expect(screen.queryByText('Animal cells')).not.toBeInTheDocument()
  })

  it('opens where the address says, and on the subjects when it names none it knows', async () => {
    const first = show(`/admin/cbc-kb?subject=${encodeURIComponent(SUBJECT)}&level=Form%201&find=plant`)
    expect((await screen.findByText('Plant')).closest('td')).toHaveTextContent('Plant cells')
    expect(screen.queryByText('Animal cells')).not.toBeInTheDocument()
    first.unmount()
    show('/admin/cbc-kb?subject=Nothing')
    expect(await screen.findByText('Subjects')).toBeInTheDocument()
  })

  it('offers another try when the syllabus did not load', async () => {
    mergedSyllabi.mockRejectedValueOnce(new Error('HTTP 500'))
    show()
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }))
    expect(await screen.findByText('Subjects')).toBeInTheDocument()
  })
})

describe('CbcKbAdmin editor', () => {
  it('asks before typed work is closed, and keeps it when a save fails', async () => {
    saveSyllabusRow.mockResolvedValue({ ok: false, error: 'internal' })
    await openSheet()
    fireEvent.click(screen.getAllByText('edit')[1])
    fireEvent.change(document.querySelectorAll('.ss-field textarea, .ss-field input')[1], { target: { value: 'Animal cells and tissues' } })
    fireEvent.click(screen.getByText('Save changes'))
    expect(await screen.findByText(/The row was not saved/)).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'Keep typing' }))
    expect(screen.getByDisplayValue('Animal cells and tissues')).toBeInTheDocument()
  })
})
