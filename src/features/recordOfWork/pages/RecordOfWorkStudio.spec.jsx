import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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

const open = (path) => render(<MemoryRouter initialEntries={[path]}><RecordOfWorkStudio /></MemoryRouter>)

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
    fireEvent.click(await screen.findByRole('button', { name: /Update in library/ }))
    fireEvent.change(topic, { target: { value: 'Fractions A and B' } })
    await act(async () => { finish('rec-1') })
    expect(screen.getByRole('button', { name: /Update in library/ })).toBeEnabled()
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
})
