import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const SUBJECT = 'Mathematics Syllabus (Grades 4-6)'
const row = (TOPIC, sub, extra = {}) => ({ type: 'data', cells: { TOPIC, 'SUB-TOPIC': sub }, ...extra })

const saveSyllabusRow = vi.fn()
const removeSyllabusRow = vi.fn()
const saveCbcTopic = vi.fn()

vi.mock('../../../utils/syllabusKbService', () => ({
  getMergedSyllabi: async () => ({
    [SUBJECT]: {
      'Form 1': {
        title: 'Form 1',
        columns: ['TOPIC', 'SUB-TOPIC'],
        rows: [
          row('1.1 Cells', 'Plant cells'),
          row('', 'Animal cells'),
          row('1.2 Renamed', 'Food', {
            __base: { topic: '1.2 Nutrition', subtopic: 'Food', occurrence: 0 },
            __override: { kind: 'edited', id: 'doc-1' },
          }),
        ],
      },
    },
  }),
  saveSyllabusRow: (...a) => saveSyllabusRow(...a),
  removeSyllabusRow: (...a) => removeSyllabusRow(...a),
  restoreSyllabusRow: vi.fn(),
  invalidateSyllabiCache: vi.fn(),
}))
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

async function openSheet() {
  render(<MemoryRouter><CbcKbAdmin /></MemoryRouter>)
  fireEvent.click((await screen.findAllByText(/^Math/))[0])
  await screen.findByText('Animal cells')
}

beforeEach(() => {
  saveSyllabusRow.mockReset().mockResolvedValue({ ok: true })
  removeSyllabusRow.mockReset().mockResolvedValue({ ok: true })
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
    fireEvent.click(screen.getAllByText('edit')[2])
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(saveSyllabusRow).toHaveBeenCalled())
    expect(saveSyllabusRow.mock.calls[0][0]).toMatchObject({
      topic: '1.2 Nutrition', subtopic: 'Food', overrideId: 'doc-1',
    })
  })
})

describe('CbcKbAdmin topics', () => {
  it('saves a new topic under a subject key from the list, not a display label', async () => {
    render(<MemoryRouter><CbcKbAdmin /></MemoryRouter>)
    fireEvent.click((await screen.findAllByRole('button', { name: /add.*topic/i }))[0])
    const name = document.querySelectorAll('.ss-field input')[0]
    fireEvent.change(name, { target: { value: 'Energy' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add topic' }).at(-1))
    await waitFor(() => expect(saveCbcTopic).toHaveBeenCalled())
    expect(saveCbcTopic.mock.calls[0][0]).toMatchObject({ subject: 'integrated_science', topic: 'Energy' })
  })
})
