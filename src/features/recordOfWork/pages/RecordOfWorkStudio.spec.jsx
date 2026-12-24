import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const h = vi.hoisted(() => ({ save: vi.fn(), getGeneration: vi.fn(), draftArgs: [], listMyGenerations: vi.fn(), ids: 0, clear: vi.fn(async () => {}), clearMatching: vi.fn(async () => {}) }))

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
  newGenerationId: () => `new-${h.ids += 1}`,
}))
vi.mock('../../../hooks/draft/useDraftManager', () => ({
  useDraftManager: (args) => {
    h.draftArgs.push(args)
    return { status: 'idle', recovery: { available: false }, clear: h.clear, clearMatching: h.clearMatching }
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
  h.clear.mockClear()
  h.clearMatching.mockClear()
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

  const typeTopic = (value) => fireEvent.change(screen.getByLabelText('Topic'), { target: { value } })

  it('keeps what is typed while the first save is on its way, when the teacher leaves', async () => {
    let finish
    h.save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve })).mockResolvedValue('ok')
    const view = open('/x?grade=G4&subject=mathematics')
    typeTopic('Sets')
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    const { newId } = h.save.mock.calls[0][0]
    expect(newId).toBe(h.draftArgs.at(-1).state.newDocId)
    typeTopic('Sets and unions')
    view.unmount()
    expect(h.save).toHaveBeenCalledTimes(2)
    expect(h.save.mock.calls[1][0]).toMatchObject({ existingId: newId, artifact: { weeks: [{ topic: 'Sets and unions' }] } })
    expect(h.clearMatching).not.toHaveBeenCalled()
    await act(async () => { finish(newId) })
    // Everything is saved now, so the draft of this record is not offered again.
    expect(h.clearMatching.mock.calls.at(-1)[0]({ newDocId: newId })).toBe(true)
    expect(h.clearMatching.mock.calls.at(-1)[0]({ newDocId: 'other' })).toBe(false)
  })

  it('saves a restored draft over the record its first save made, never beside it', async () => {
    const saved = { ...RECORD, id: 'made', output: { ...RECORD.output, header: { grade: 'G4', subject: 'Mathematics', term: 2, year: '2027' } } }
    h.listMyGenerations.mockImplementation(async ({ tool }) => (tool === 'record_of_work' ? [saved] : []))
    h.save.mockImplementation(async ({ existingId }) => {
      if (!existingId) throw Object.assign(new Error('refused'), { code: 'permission-denied' })
      return existingId
    })
    open('/x')
    await act(async () => {})
    act(() => h.draftArgs.at(-1).onRestore({
      header: saved.output.header, weeks: [{ week: '1', topic: 'Later words', workDone: [], coverage: '', remarks: '' }], generationId: null, newDocId: 'made',
    }))
    expect(screen.queryByText('You already have a record of work for this class and term')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2))
    expect(h.save.mock.calls[1][0]).toMatchObject({ existingId: 'made', artifact: { weeks: [{ topic: 'Later words' }] } })
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('?gen=made'))
  })

  const G5 = { ...RECORD, output: { ...RECORD.output, header: { grade: 'G5', subject: 'English', term: 3, year: '2026' } } }
  const buildFromMyScheme = async () => {
    const option = await screen.findByRole('option', { name: /My scheme/ })
    fireEvent.change(option.closest('select'), { target: { value: 's1' } })
    fireEvent.click(screen.getByRole('button', { name: /Build the term/ }))
  }

  it("never turns an opened record into another class's record", async () => {
    h.getGeneration.mockResolvedValue(G5)
    h.save.mockImplementation(async ({ existingId, newId }) => existingId || newId)
    open('/x?gen=rec-1')
    fireEvent.change(await screen.findByDisplayValue('good'), { target: { value: 'very good' } })
    await buildFromMyScheme()
    expect(screen.queryByText('Replace the weeks you have now?')).toBeNull()
    expect(screen.getByDisplayValue('Whole numbers')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent(/^$/)
    // The last words of the Grade 5 record went to that record.
    expect(h.save).toHaveBeenCalledTimes(1)
    expect(h.save.mock.calls[0][0]).toMatchObject({ existingId: 'rec-1', artifact: { header: { grade: 'G5' }, weeks: [{ remarks: 'very good' }] } })
    fireEvent.click(screen.getByRole('button', { name: /Save to My Library/ }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2))
    expect(h.save.mock.calls[1][0]).toMatchObject({ existingId: null, artifact: { header: { grade: 'G4', subject: 'Mathematics', term: 1 } } })
  })

  it('offers the record that class already has, with none of the opened one on it', async () => {
    const has = { ...RECORD, id: 'rec-7', output: { ...RECORD.output, header: { grade: 'G4', subject: 'Mathematics', term: 1, year: '2026' } } }
    h.getGeneration.mockResolvedValue(G5)
    h.listMyGenerations.mockImplementation(async ({ tool }) => ({ scheme_of_work: [SCHEME], record_of_work: [has, G5] }[tool] || []))
    open('/x?gen=rec-1')
    await screen.findByDisplayValue('Fractions')
    await buildFromMyScheme()
    expect(await screen.findByText('You already have a record of work for this class and term')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Fractions')).toBeNull()
    expect(h.save).not.toHaveBeenCalled()
  })
})
