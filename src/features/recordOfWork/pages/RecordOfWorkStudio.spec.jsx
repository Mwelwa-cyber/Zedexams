import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const h = vi.hoisted(() => ({ save: vi.fn(), getGeneration: vi.fn(), draftArgs: [], listMyGenerations: vi.fn() }))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: { displayName: 'T' }, isAdmin: false }),
}))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => ({ settings: { featureFlags: {} } }) }))
vi.mock('../../../hooks/useCurriculumOptions', () => ({ useCurriculumOptions: () => ({ subjectOptions: [] }) }))
vi.mock('../../../utils/teacherTools', () => ({
  TEACHER_GRADES: [{ value: 'G4', label: 'Grade 4' }],
  TEACHER_SUBJECTS: [{ value: 'mathematics', label: 'Mathematics' }],
}))
vi.mock('../../../utils/teacherLibraryService', () => ({
  listMyGenerations: h.listMyGenerations,
  titleForGeneration: () => 'My scheme',
  saveRecordOfWorkGeneration: h.save,
  isFreePlanTeacher: () => false,
  getGeneration: h.getGeneration,
}))
vi.mock('../../../hooks/draft/useDraftManager', () => ({
  useDraftManager: (args) => {
    h.draftArgs.push(args)
    return { status: 'idle', recovery: { available: false }, clear: async () => {} }
  },
}))
vi.mock('../../studioFeedback', () => ({ noteStudioItemMade: () => {} }))
vi.mock('../../../engines/payment-engine/teacherDownloads', () => ({ requireTeacherDownload: () => true }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/Toast', () => ({ useToast: () => ({ success() {}, error() {}, info() {} }) }))

import RecordOfWorkStudio from './RecordOfWorkStudio'

const RECORD = {
  id: 'rec-1', ownerUid: 't1', tool: 'record_of_work',
  output: { header: { grade: 'G4', term: 1, year: '2026' }, weeks: [{ week: '1', topic: 'Fractions', workDone: [], coverage: 'full', remarks: 'good' }] },
}
const SCHEME = {
  id: 's1', inputs: { grade: 'G4', subject: 'mathematics' },
  output: { header: { term: 1 }, weeks: [{ week: 1, topic: 'Whole numbers', learningActivities: ['Count'] }] },
}

const Where = () => <output data-testid="where">{useLocation().search}</output>
const open = (path) => render(<MemoryRouter initialEntries={[path]}><RecordOfWorkStudio /><Where /></MemoryRouter>)

beforeEach(() => {
  h.save.mockReset()
  h.getGeneration.mockReset().mockResolvedValue(RECORD)
  h.listMyGenerations.mockReset().mockImplementation(async ({ tool }) => (tool === 'scheme_of_work' ? [SCHEME] : []))
  h.draftArgs.length = 0
})

describe('RecordOfWorkStudio', () => {
  it('keeps the one draft slot off while a saved record is open by id', async () => {
    open('/x?id=rec-1')
    await screen.findByDisplayValue('Fractions')
    expect(h.draftArgs.length).toBeGreaterThan(0)
    expect(h.draftArgs.every((a) => a.enabled === false)).toBe(true)
  })

  it('stays unsaved when the teacher types while a save is running', async () => {
    let finish
    h.save.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    open('/x?id=rec-1')
    const topic = await screen.findByDisplayValue('Fractions')
    fireEvent.change(topic, { target: { value: 'Fractions A' } })
    fireEvent.click(await screen.findByRole('button', { name: /Save changes/ }))
    fireEvent.change(topic, { target: { value: 'Fractions A and B' } })
    await act(async () => { finish('rec-1') })
    expect(screen.getByRole('button', { name: /Save changes/ })).toBeEnabled()
  })

  it('asks before a scheme build replaces typed weeks, and Cancel keeps them', async () => {
    open('/x?id=rec-1')
    await screen.findByDisplayValue('Fractions')
    const picker = await screen.findByRole('option', { name: /My scheme/ })
    fireEvent.change(picker.closest('select'), { target: { value: 's1' } })
    fireEvent.click(screen.getByRole('button', { name: /Build the term/ }))
    expect(screen.getByText('Replace the weeks you have now?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByDisplayValue('Fractions')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Build the term/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace the weeks' }))
    await waitFor(() => expect(screen.getByDisplayValue('Whole numbers')).toBeInTheDocument())

    // Untouched since the build: building again needs no question.
    fireEvent.click(screen.getByRole('button', { name: /Build the term/ }))
    expect(screen.queryByText('Replace the weeks you have now?')).toBeNull()
  })

  it('opens the record named by ?gen= and saves over that same record', async () => {
    h.save.mockResolvedValue('rec-1')
    open('/x?gen=rec-1&week=1')
    const topic = await screen.findByDisplayValue('Fractions')
    fireEvent.change(topic, { target: { value: 'Decimals' } })
    fireEvent.click(await screen.findByRole('button', { name: /Save changes/ }))
    await waitFor(() => expect(h.save).toHaveBeenCalled())
    expect(h.save.mock.calls[0][0]).toMatchObject({ existingId: 'rec-1', artifact: { weeks: [{ topic: 'Decimals' }] } })
    expect(await screen.findByText('Saved in My Library.')).toBeInTheDocument()
  })

  it('sends the last words of an opened record when the teacher leaves', async () => {
    h.save.mockResolvedValue('rec-1')
    const view = open('/x?gen=rec-1')
    fireEvent.change(await screen.findByDisplayValue('Fractions'), { target: { value: 'Ratio' } })
    view.unmount()
    expect(h.save.mock.calls[0][0].artifact.weeks[0].topic).toBe('Ratio')
  })

  it('starts with the class from the link, or no class at all, never a guessed grade', async () => {
    const view = open('/x')
    expect(screen.getByLabelText('Grade')).toHaveValue('')
    view.unmount()
    open('/x?grade=G4&subject=mathematics&term=2')
    expect(screen.getByLabelText('Grade')).toHaveValue('G4')
    expect(screen.getByLabelText('Subject')).toHaveValue('Mathematics')
    expect(screen.getByLabelText('Term')).toHaveValue('2')
  })

  it('does not file a record until a grade and subject are chosen', async () => {
    open('/x')
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Sets' } })
    expect(screen.getByText(/this record is saved in My Library/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    expect(h.save).not.toHaveBeenCalled()
  })

  it('offers the saved record for the class instead of starting a second one', async () => {
    const saved = { ...RECORD, output: { ...RECORD.output, header: { grade: 'G4', subject: 'Mathematics', term: 2, year: '2027' } } }
    h.listMyGenerations.mockImplementation(async ({ tool }) => (tool === 'record_of_work' ? [saved] : []))
    h.getGeneration.mockResolvedValue(saved)
    open('/x?grade=G4&subject=mathematics&term=2&year=2027')
    await screen.findByText('You already have a record of work for this class and term')
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Sets' } })
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    expect(h.save).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    expect(await screen.findByDisplayValue('Fractions')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('?gen=rec-1')
  })

  it('makes a second record when the teacher asks for one, and keeps its address', async () => {
    const saved = { ...RECORD, output: { ...RECORD.output, header: { grade: 'G4', subject: 'Mathematics', term: 2, year: '2027' } } }
    h.listMyGenerations.mockImplementation(async ({ tool }) => (tool === 'record_of_work' ? [saved] : []))
    h.save.mockResolvedValue('rec-2')
    open('/x?grade=G4&subject=mathematics&term=2&year=2027')
    fireEvent.click(await screen.findByRole('button', { name: 'Make a new one' }))
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Sets' } })
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('?gen=rec-2'))
    expect(h.save.mock.calls[0][0].existingId).toBeNull()
    expect(screen.getByLabelText('Topic')).toHaveValue('Sets')
  })

  it('Clear all keeps the class and never writes over the record that was open', async () => {
    h.getGeneration.mockResolvedValue({ ...RECORD, output: { ...RECORD.output, header: { ...RECORD.output.header, subject: 'Mathematics' } } })
    h.save.mockResolvedValue('rec-9')
    open('/x?gen=rec-1')
    await screen.findByDisplayValue('Fractions')
    fireEvent.click(screen.getByRole('button', { name: /Clear all/ }))
    fireEvent.click(screen.getAllByRole('button', { name: /Clear/ }).at(-1))
    expect(screen.getByLabelText('Topic')).toHaveValue('')
    expect(screen.getByLabelText('Grade')).toHaveValue('G4')
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Sets' } })
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    await waitFor(() => expect(h.save).toHaveBeenCalled())
    expect(h.save.mock.calls[0][0].existingId).toBeNull()
  })
})
