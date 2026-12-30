import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Every teacher navigation surface now asks studioAvailability which studios
// are on offer, and that reads settings/global. Stubbed to the LAUNCH state
// (no flags set; Rubric retired; Worksheets, Notes, Homework and Flashcards
// removed from the teacher tools).
vi.mock('../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))

const navigate = vi.fn()
const teacher = vi.hoisted(() => ({ profile: {} }))

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
}))
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: teacher.profile }),
}))
vi.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }))
vi.mock('../../hooks/draft/draftCloudSync', () => ({
  listDraftsRemote: vi.fn(),
  deleteDraftRemote: vi.fn(async () => {}),
}))
vi.mock('../../hooks/draft/draftIdbStore', () => ({
  idbListDrafts: vi.fn(async () => []),
  idbDeleteDraft: vi.fn(async () => {}),
}))
vi.mock('../../utils/teacherLibraryService', () => ({ TOOL_META: {}, getGeneration: vi.fn(async () => null) }))
vi.mock('../../utils/gamificationService', () => ({ timeAgo: () => 'just now' }))
vi.mock('../../shared/components/StudioPageHeader', () => ({ default: () => null }))
vi.mock('../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../shared/components/Toast', () => ({ useToast: () => Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), success: vi.fn() }) }))
vi.mock('../../shared/components/ConfirmDialog', () => ({
  default: ({ open, onConfirm }) => (open ? <button onClick={onConfirm}>__confirm__</button> : null),
}))

import RecoveryCentre from './RecoveryCentre.jsx'
import { paywall } from '../../engines/payment-engine/paywall'
import { listDraftsRemote, deleteDraftRemote } from '../../hooks/draft/draftCloudSync'
import { idbListDrafts, idbDeleteDraft } from '../../hooks/draft/draftIdbStore'
import { getGeneration } from '../../utils/teacherLibraryService'

beforeEach(() => {
  vi.clearAllMocks()
  teacher.profile = { teacherPlan: 'pro', teacherPlanExpiry: new Date(Date.now() + 864e5) }
  idbListDrafts.mockResolvedValue([])
})

describe('RecoveryCentre', () => {
  it('shows the empty state when there are no drafts', async () => {
    listDraftsRemote.mockResolvedValue([])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText(/No drafts in progress/)).toBeInTheDocument())
  })

  it('lists a draft with its studio label and summary, and resumes it', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'scheme_of_work-current', studioId: 'scheme_of_work', savedAt: 1000, payload: { curr: { grade: 'G5', subjectLabel: 'Mathematics', topic: 'Fractions' } } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('Scheme of Work')).toBeInTheDocument())
    expect(screen.getByText(/Grade 5 · Mathematics · Fractions/)).toBeInTheDocument()

    await userEvent.click(screen.getByText('Continue editing'))
    expect(navigate).toHaveBeenCalledWith('/teacher/generate/scheme-of-work')
  })

  /* A draft for a studio that is no longer offered is still the teacher's:
     it is listed and it can still be discarded. Only "Continue editing" goes,
     because it would bounce straight off the studio's redirect. */
  it('lists a removed studio\'s draft but does not offer to resume it', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'worksheet-current', studioId: 'worksheet', savedAt: 1000, payload: { curr: { topic: 'Fractions' } } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('Worksheet')).toBeInTheDocument())
    expect(screen.getByText('Worksheet (tool removed)')).toBeInTheDocument()
    expect(screen.queryByText('Continue editing')).toBeNull()
    expect(screen.getByText('Discard')).toBeInTheDocument()
  })

  it('a Notes Studio draft is listed but no longer resumable', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'notes-current', studioId: 'notes', savedAt: 1000, payload: { curr: { topic: 'Fractions' } } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('Teacher notes (tool removed)')).toBeInTheDocument())
    expect(screen.queryByText('Continue editing')).toBeNull()
    expect(screen.getByText('Discard')).toBeInTheDocument()
  })

  it('lists a retired studio\'s draft but does not offer to resume it', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'rubric-current', studioId: 'rubric', savedAt: 1000, payload: { curr: { topic: 'Project' } } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('Rubric (retired tool)')).toBeInTheDocument())
    expect(screen.queryByText('Continue editing')).toBeNull()
    expect(screen.getByText('Discard')).toBeInTheDocument()
  })

  it('deep-links an SBA draft to its subject/grade combo', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'sba_tracker-mathematics-G5', studioId: 'sba_tracker', savedAt: 1, payload: { pupils: [{ name: 'A' }] } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('SBA Mark Tracker')).toBeInTheDocument())
    await userEvent.click(screen.getByText('Continue editing'))
    expect(navigate).toHaveBeenCalledWith('/teacher/generate/sba-tracker?subject=mathematics&grade=G5&curriculum=obc')
  })

  it('on the Free plan, says a closed studio needs a plan instead of opening its sample', async () => {
    teacher.profile = { teacherPlan: 'free' }
    listDraftsRemote.mockResolvedValue([
      { draftId: 'class_timetable-current', studioId: 'class_timetable', savedAt: 3, payload: { slots: { a: 1 } } },
      { draftId: 'lesson_plan-current', studioId: 'lesson_plan', savedAt: 2, payload: { topicData: { topic: 'Friendship' } } },
      { draftId: 'settings_timetable-current', studioId: 'settings_timetable', savedAt: 1, payload: {} },
    ])
    render(<RecoveryCentre />)
    expect(await screen.findByText('This studio needs the Pro or Max plan.')).toBeInTheDocument()
    expect(screen.getAllByText('Continue editing')).toHaveLength(2)
    await userEvent.click(screen.getByText('See plans'))
    expect(paywall.isActive()).toBe(true)
    expect(navigate).not.toHaveBeenCalled()
    paywall.hide()
  })

  it('says the drafts could not be loaded instead of saying there are none', async () => {
    listDraftsRemote.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    render(<RecoveryCentre />)
    expect(await screen.findByText(/couldn't load your drafts/)).toBeInTheDocument()
    expect(screen.queryByText(/No drafts in progress/)).toBeNull()
    await userEvent.click(screen.getByText('Try again'))
    expect(await screen.findByText(/No drafts in progress/)).toBeInTheDocument()
  })

  it('lists the device drafts and says the cloud ones are missing', async () => {
    listDraftsRemote.mockRejectedValue(new Error('offline'))
    idbListDrafts.mockResolvedValue([
      { draftId: 'scheme_of_work-current', studioId: 'scheme_of_work', payload: { savedAt: 1, curr: { topic: 'Fractions' } } },
    ])
    render(<RecoveryCentre />)
    expect(await screen.findByText('Scheme of Work')).toBeInTheDocument()
    expect(screen.getByText(/couldn’t load the drafts saved in the cloud/)).toBeInTheDocument()
  })

  it('discards while offline, when the cloud delete has not settled', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'notes-current', studioId: 'notes', savedAt: 1, payload: { curr: { topic: 'Cells' } } },
    ])
    deleteDraftRemote.mockReturnValueOnce(new Promise(() => {}))
    render(<RecoveryCentre />)
    await userEvent.click(await screen.findByText('Discard'))
    await userEvent.click(screen.getByText('__confirm__'))
    await waitFor(() => expect(screen.queryByText('Teacher Notes')).not.toBeInTheDocument())
    expect(screen.queryByText('__confirm__')).toBeNull()
  })

  it('discards a draft (both stores) and removes the row', async () => {
    listDraftsRemote.mockResolvedValue([
      { draftId: 'notes-current', studioId: 'notes', savedAt: 1, payload: { curr: { topic: 'Cells' } } },
    ])
    render(<RecoveryCentre />)
    await waitFor(() => expect(screen.getByText('Teacher Notes')).toBeInTheDocument())

    await userEvent.click(screen.getByText('Discard'))
    await userEvent.click(screen.getByText('__confirm__'))

    await waitFor(() => expect(deleteDraftRemote).toHaveBeenCalledWith({ uid: 'u1', draftId: 'notes-current' }))
    expect(idbDeleteDraft).toHaveBeenCalledWith({ studioId: 'notes', uid: 'u1', draftId: 'notes-current' })
    await waitFor(() => expect(screen.queryByText('Teacher Notes')).not.toBeInTheDocument())
  })

  it('leaves out a sheet whose library copy is already as new', async () => {
    const pupils = [{ name: 'Mwansa', marks: { t1: 8 } }]
    listDraftsRemote.mockResolvedValue([
      { draftId: 'sba_tracker-cbc-science-G5', studioId: 'sba_tracker', savedAt: 2, payload: { generationId: 'g1', pupils } },
      { draftId: 'sba_tracker-cbc-english-G5', studioId: 'sba_tracker', savedAt: 1, payload: { generationId: 'g2', pupils } },
    ])
    getGeneration.mockImplementation(async (id) => ({ id, output: { pupils: id === 'g1' ? pupils : [] } }))
    render(<RecoveryCentre />)
    expect(await screen.findByText(/Grade 5 · English/)).toBeInTheDocument()
    expect(screen.queryByText(/Science/)).toBeNull()
  })
})
