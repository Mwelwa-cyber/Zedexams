/**
 * The library home grid renders from the studio registry.
 *
 * The point of the refactor these tests guard is that there is no parallel card
 * list any more: the grid, the Create menu and the folder filter chips all read
 * STUDIOS. So the load-bearing assertion is not "the twelve cards are there" —
 * it is that a THIRTEENTH registry entry appears with no other change to this
 * file, which is the registry guarantee stated in the spec.
 */

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Controllable mock so per-test rejection can be tested.
const mockGetMyAssessments = vi.hoisted(() => vi.fn().mockResolvedValue([]))
const mockListGenerations = vi.hoisted(() => vi.fn(async () => []))
const mockListOlder = vi.hoisted(() => vi.fn())

vi.mock('../../../firebase/config', () => ({ db: {}, auth: {}, storage: {} }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher_1' } }),
}))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({ getMyAssessments: mockGetMyAssessments }),
}))
vi.mock('../../../utils/teacherLibraryService', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, listMyGenerations: mockListGenerations, listOlderGenerations: mockListOlder }
})
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

// The registry is mocked per test so a fake entry can be added without touching
// the component — which is exactly the guarantee under test. The override lives
// on globalThis because vi.mock's factory is hoisted above every binding in this
// file, so a module-scope `let` would still be in its temporal dead zone.
vi.mock('../../../lib/library/studios.js', async (importOriginal) => {
  const actual = await importOriginal()
  const studios = () => globalThis.__libraryStudiosOverride || actual.STUDIOS
  return {
    ...actual,
    get STUDIOS() { return studios() },
    get STUDIO_BY_ID() { return Object.fromEntries(studios().map((s) => [s.id, s])) },
    creatableStudios: () => studios().filter((s) => s.createRoute && !s.readOnly),
  }
})

const { STUDIOS: REAL_STUDIOS } = await import('../../../lib/library/studios.js')
const { default: TeacherLibrary } = await import('./TeacherLibrary')
const { resetLibraryCache, setCachedLibrary, forgetCachedItem, refileCachedItem, getCachedLibrary } = await import('../lib/libraryCache')

const renderLibrary = (url = '/teacher/library') => render(
  <MemoryRouter initialEntries={[url]}>
    <TeacherLibrary />
  </MemoryRouter>,
)

describe('TeacherLibrary home grid', () => {
  beforeEach(() => {
    resetLibraryCache()
    delete globalThis.__libraryStudiosOverride
    mockGetMyAssessments.mockResolvedValue([])
  })

  it('renders exactly one card per registry entry', async () => {
    renderLibrary()
    await waitFor(() => expect(screen.getByText('Lesson Plans')).toBeInTheDocument())
    for (const studio of REAL_STUDIOS) {
      expect(screen.getByText(studio.label), `no card for ${studio.id}`).toBeInTheDocument()
    }
  })

  it('keeps the registry order on screen', async () => {
    renderLibrary()
    await waitFor(() => expect(screen.getByText('Lesson Plans')).toBeInTheDocument())
    const rendered = REAL_STUDIOS.map((s) => screen.getByText(s.label))
    const positions = rendered.map((node) => node.compareDocumentPosition(rendered[0]))
    // Every card after the first is positioned after it in document order.
    positions.slice(1).forEach((mask) => {
      expect(mask & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    })
  })

  it('a new registry entry surfaces a card and a Create action, with no other change', async () => {
    globalThis.__libraryStudiosOverride = [...REAL_STUDIOS, Object.freeze({
      id: 'reading_logs',
      label: 'Reading Logs',
      icon: 'BookOpen',
      tint: 'soft-mint',
      collection: 'aiGenerations',
      createRoute: '/teacher/generate/reading-log',
      readOnly: false,
      emptyHint: '',
      hierarchy: ['curriculum', 'grade', 'term'],
      requiredDimensions: ['grade'],
    })]

    renderLibrary()
    await waitFor(() => expect(screen.getByText('Reading Logs')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    const createItem = await screen.findByText('New Reading Log')
    expect(createItem.closest('a')).toHaveAttribute('href', '/teacher/generate/reading-log')
  })

  it('the Create menu offers only studios that can be created into', async () => {
    renderLibrary()
    await waitFor(() => expect(screen.getByText('Lesson Plans')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    await screen.findByText('New Lesson Plan')
    // Syllabi are platform-owned and view-only — a create action there would
    // lead nowhere.
    expect(screen.queryByText('New Syllabi')).not.toBeInTheDocument()
    expect(screen.queryByText('New Syllabu')).not.toBeInTheDocument()
  })

  it('the folder filter chips come from the registry too', async () => {
    renderLibrary()
    await waitFor(() => expect(screen.getByText('Lesson Plans')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /filter by folder/i }))

    const group = await screen.findByRole('group', { name: /filter search results by folder/i })
    for (const studio of REAL_STUDIOS) {
      expect(
        within(group).getByRole('button', { name: studio.label }),
        `no filter chip for ${studio.id}`,
      ).toBeInTheDocument()
    }
  })
})

describe('TeacherLibrary — assessment read failure', () => {
  beforeEach(() => {
    resetLibraryCache()
    delete globalThis.__libraryStudiosOverride
    mockGetMyAssessments.mockResolvedValue([])
  })

  it('shows error state with retry button, not a false-empty grid, when getMyAssessments throws', async () => {
    mockGetMyAssessments.mockRejectedValue(new Error('network blip'))
    renderLibrary()
    // The error state message appears instead of the normal grid.
    await waitFor(() =>
      expect(screen.getByText('Could not load your library')).toBeInTheDocument()
    )
    // The error detail is shown.
    expect(screen.getByText(/network blip/i)).toBeInTheDocument()
    // A retry button is present.
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    // The normal studio grid is NOT shown — the user is not misled into
    // thinking they have no papers.
    expect(screen.queryByText('Lesson Plans')).not.toBeInTheDocument()
  })

  it('retrying after a failure re-loads and shows the grid on success', async () => {
    // All calls reject while we wait for the error state.
    // Using persistent rejection (not Once) means the component stays in error
    // state even if the effect re-runs due to reference-unstable mock objects,
    // which lets us safely get a reference to the retry button before switching.
    mockGetMyAssessments.mockRejectedValue(new Error('transient failure'))

    renderLibrary()
    // findByRole internally retries until the button appears.
    const retryBtn = await screen.findByRole('button', { name: /try again/i })

    // Switch to success BEFORE clicking, then fire the click.
    // React reuses the same DOM node while the component is in error state,
    // so the stored reference is still valid for the click event.
    mockGetMyAssessments.mockResolvedValue([])
    fireEvent.click(retryBtn)

    // The library grid returns after the retry effect run resolves.
    await waitFor(() =>
      expect(screen.getByText('Lesson Plans')).toBeInTheDocument()
    )
    // Error state is gone.
    expect(screen.queryByText('Could not load your library')).not.toBeInTheDocument()
  })
})

describe('TeacherLibrary — the remembered copy', () => {
  beforeEach(() => {
    resetLibraryCache()
    delete globalThis.__libraryStudiosOverride
  })

  it('says it is showing an earlier copy when the refresh fails', async () => {
    setCachedLibrary('teacher_1', { generations: [], assessments: [] })
    mockGetMyAssessments.mockRejectedValue(new Error('offline'))
    renderLibrary()
    expect(await screen.findByText(/Showing the copy saved on this device/i)).toBeInTheDocument()
    expect(screen.getByText('Lesson Plans')).toBeInTheDocument()
  })

  it('leaves out a paper deleted on the Assessments page', async () => {
    const { markAssessmentDeleted, unmarkAssessmentDeleted } = await import('../../../utils/assessmentDeletion')
    setCachedLibrary('teacher_1', {
      generations: [],
      assessments: [{ id: 'gone', title: 'Old' }, { id: 'kept', title: 'Kept' }],
    })
    mockGetMyAssessments.mockRejectedValue(new Error('offline'))
    markAssessmentDeleted('gone')
    try {
      renderLibrary()
      expect(await screen.findByText(/^1 saved item across all studios/)).toBeInTheDocument()
    } finally {
      unmarkAssessmentDeleted('gone')
    }
  })

  it('forgets a deleted document', () => {
    setCachedLibrary('teacher_1', { generations: [{ id: 'a' }, { id: 'b' }], assessments: [] })
    forgetCachedItem('teacher_1', 'a')
    expect(getCachedLibrary('teacher_1').generations).toEqual([{ id: 'b' }])
  })

  it('remembers the folder a document was moved to', () => {
    setCachedLibrary('teacher_1', { generations: [], assessments: [{ id: 'p', library: { term: 'Term 1' } }] })
    refileCachedItem('teacher_1', 'p', { term: 'Term 2' })
    expect(getCachedLibrary('teacher_1').assessments).toEqual([{ id: 'p', library: { term: 'Term 2' } }])
  })
})

describe('TeacherLibrary — more documents than the newest page', () => {
  const plan = (n) => ({
    id: `g${n}`, tool: 'lesson_plan', inputs: { topic: `Topic ${n}` },
    createdAt: { toMillis: () => 1000 - n },
  })
  beforeEach(() => {
    resetLibraryCache()
    delete globalThis.__libraryStudiosOverride
    mockGetMyAssessments.mockResolvedValue([])
    mockListGenerations.mockResolvedValue(Array.from({ length: 60 }, (_, i) => plan(i)))
  })
  afterAll(() => mockListGenerations.mockResolvedValue([]))

  it('says the list is cut off, and loads the rest', async () => {
    mockListOlder.mockResolvedValue({ rows: [plan(60), plan(61)], hasMore: false })
    const { unmount } = renderLibrary()
    expect(await screen.findByText(/Your newest 60 saved items/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Load older documents' }))
    expect(await screen.findByText(/^62 saved items across all studios/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load older documents' })).toBeNull()

    // Coming back re-reads the newest page only; what was loaded stays.
    unmount()
    renderLibrary()
    await waitFor(() => expect(screen.queryByText('Checking for new items…')).toBeNull())
    expect(screen.getByText(/^62 saved items across all studios/)).toBeInTheDocument()
  })

  it('a failed load keeps the notice and offers it again', async () => {
    mockListOlder.mockRejectedValue(new Error('offline'))
    renderLibrary()
    fireEvent.click(await screen.findByRole('button', { name: 'Load older documents' }))
    expect(await screen.findByText(/Could not load your older documents/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load older documents' })).toBeEnabled()
  })
})

describe('TeacherLibrary — finding a document', () => {
  const doc = (id, over) => ({
    id, tool: 'lesson_plan', inputs: { topic: id, grade: 'G5', subject: 'mathematics', term: 'Term 1' },
    createdAt: { toMillis: () => 1000 }, ...over,
  })
  beforeEach(() => {
    resetLibraryCache()
    delete globalThis.__libraryStudiosOverride
    mockGetMyAssessments.mockResolvedValue([])
  })
  afterAll(() => mockListGenerations.mockResolvedValue([]))

  it('lists the latest ten documents of every type above the folders', async () => {
    mockListGenerations.mockResolvedValue(Array.from({ length: 12 }, (_, i) => doc(`Topic ${i}`, { createdAt: new Date(2026, 0, 28 - i) })))
    renderLibrary()
    const latest = (await screen.findByRole('heading', { name: 'Latest documents' })).closest('section')
    const links = within(latest).getAllByRole('link')
    expect(links).toHaveLength(10)
    expect(links[0]).toHaveTextContent('Topic 0')
    expect(links[0]).toHaveAttribute('href', '/teacher/library/Topic 0')
    expect(screen.queryByText('Continue editing')).toBeNull()
  })

  it('opens the only filled folders for the teacher and hides the empty ones', async () => {
    mockListGenerations.mockResolvedValue([
      doc('Fractions'),
      doc('Plants', { inputs: { topic: 'Plants', grade: 'G5', subject: 'integrated_science', term: 'Term 1' } }),
    ])
    renderLibrary()
    fireEvent.click(await screen.findByText('Lesson Plans'))
    // Curriculum, grade and term each held one folder: straight to the subjects.
    const showAll = await screen.findByRole('button', { name: 'Show all folders' })
    expect(screen.queryByText('Empty')).toBeNull()
    expect(screen.getAllByText('1 item')).toHaveLength(2)
    fireEvent.click(showAll)
    expect(screen.getAllByText('Empty').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Hide empty folders' })).toBeInTheDocument()
  })

  it('searches by words in any order, and Clear search brings the folders back', async () => {
    mockListGenerations.mockResolvedValue([doc('Fractions'), doc('Plants')])
    renderLibrary('/teacher/library?q=fractions%20grade%205')
    expect(await screen.findByText(/^1 result for/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search your library'), { target: { value: 'volcano' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Clear search' }))
    expect(await screen.findByText('Lesson Plans')).toBeInTheDocument()
    expect(screen.getByLabelText('Search your library')).toHaveValue('')
  })
})
