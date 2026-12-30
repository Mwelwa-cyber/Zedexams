/**
 * /notes — the revision hub.
 *
 * The hub goes subject → Term 1/2/3 → that term's notes. It used to list
 * every subject's notes on one page, which a learner (and the owner) read
 * as "all the notes open at once" once the Grade 7 sets were published.
 *
 * Two older regressions are still pinned here:
 *
 * 1. The Conjunctions DEMO row is a fixture that anchors the English
 *    section only while no real English reader note exists. The
 *    pipeline's first real English note IS Conjunctions, so listing the
 *    demo beside it showed the same topic twice — a duplicate note, as
 *    far as a learner can tell.
 *
 * 2. The hub's root must be a fragment, not a wrapper div. `.lhx-page`
 *    is a flex column whose 20px gap spaces only DIRECT children; a
 *    wrapper div collapsed the whole hub into one unspaced stack, most
 *    visibly gluing the last subject's note row (Integrated Science —
 *    The Digestive System) onto the "Download all notes for offline"
 *    button below it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { CONJUNCTIONS_BLOCKS } from '../reader/fixtures/conjunctionsDemo'

let notes = []
let progress = {}
let quizScores = new Map()
let downloaded = new Set()
let fullAccess = true
let homeTerm = 1
let native = false
let strands = {} // note id → the topic the subject screen files it under
const saveNoteOffline = vi.fn()
const refreshDownloads = vi.fn(async () => {})

vi.mock('../../../utils/runtime', async (importOriginal) => ({
  ...(await importOriginal()),
  isNativePlatform: () => native,
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, canAccessFullContent: fullAccess }),
}))
vi.mock('../hooks/useLearnerProfile', () => ({
  useLearnerProfile: () => ({ profile: { grade: 7 } }),
}))
vi.mock('../hooks/useLearnerNotes', () => ({
  useLearnerNotes: () => ({ allNotes: notes, loading: false, error: null, reload: vi.fn() }),
}))
vi.mock('../hooks/useNoteProgressMap', () => ({
  useNoteProgressMap: () => ({ progressById: progress }),
}))
vi.mock('../hooks/useNoteQuizScores', () => ({
  useNoteQuizScores: () => quizScores,
}))

vi.mock('../hooks/useDownloadedNotes', () => ({
  useDownloadedNotes: () => ({ downloadedIds: downloaded, refresh: refreshDownloads }),
}))
vi.mock('../lib/saveNoteOffline', () => ({ saveNoteOffline: (...a) => saveNoteOffline(...a) }))
// progress.js reaches the Firebase client at import time; only the
// status vocabulary is read here.
vi.mock('../lib/progress', () => ({
  NOTE_PROGRESS_STATUS: { NOT_STARTED: 'not-started', IN_PROGRESS: 'in-progress', COMPLETED: 'completed' },
}))
vi.mock('../../../utils/clientErrorReporting', () => ({
  reportClientError: vi.fn(),
}))
const requestUnlock = vi.fn(() => true)
vi.mock('../../../services/entitlements', () => ({ useUnlockFlow: () => ({ requestUnlock }) }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
// The hub loads the subject screen's term order through the learnerHome
// front door (whose hooks reach Firebase). Stand-in: a numbered note sits
// in the term its number names, as the owner's Grade 7 English plan does;
// anything else is left unplaced. The real ordering is that feature's to test.
vi.mock('../../learnerHome', async () => ({
  SubjectNextUp: (await vi.importActual('../../learnerHome/components/SubjectNextUp')).default,
  LearnerIcon: ({ name }) => <span data-testid={`icon-${name}`} />,
  subjectIconName: (id) => id,
  orderSubjectNotes: ({ notes: list = [] }) => list
    .map((n) => ({
      id: n.id, term: Number((/^(\d)\./.exec(n.title) || [])[1]), strand: strands[n.id] || null, icon: strands[n.id] ? '🦠' : null,
    }))
    .filter((o) => o.term >= 1 && o.term <= 3),
  subjectIdOf: (s) => String(s || '').toLowerCase(),
  subjectPictureUrl: (id) => (id === 'science' ? '/assets/learner/subject-tiles/integrated-science.webp' : null),
  resolveActiveTerm: () => ({ term: 1, source: 'default' }),
  calendarTermInputs: () => ({}),
  // As on Home: the term the subject cards count.
  subjectsTermFor: () => homeTerm,
  bestOpenTerm: ({ rowsByTerm, preferredTerm }) => String(
    [preferredTerm, 1, 2, 3].find((t) => rowsByTerm[t].length > 0) || preferredTerm),
}))

// Loaded first, so the page's own on-demand import of it settles at once.
await import('../../learnerHome')
const { LearnerNotesList } = await import('./LearnerNotesList')

/** A published reader-format note (blocks pass isReaderNote). */
const readerNote = (over = {}) => ({
  id: 'n1',
  title: 'A note',
  subject: 'english',
  noteFormat: 'study',
  blocks: CONJUNCTIONS_BLOCKS,
  ...over,
})

const renderHub = (entry = '/notes') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/notes" element={<LearnerNotesList />} />
      </Routes>
    </MemoryRouter>,
  )

describe('LearnerNotesList — the Lessons tab', () => {
  beforeEach(() => { notes = [readerNote({ id: 'eng-1', title: '1.4 Nouns' })]; fullAccess = true; requestUnlock.mockClear() })
  afterEach(() => { fullAccess = true })

  it('stands beside Notes, which is what opens', async () => {
    renderHub()
    const tabs = screen.getByRole('tablist', { name: 'Notes or lessons' })
    expect(within(tabs).getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('searchbox', { name: 'Search notes' })).toBeInTheDocument()
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Lessons' }))
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(await screen.findByRole('button', { name: 'English, Verbs, 5 short stages' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /The Digestive System/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }))
    expect(screen.getByRole('searchbox', { name: 'Search notes' })).toBeInTheDocument()
  })

  it('is not inside a subject', async () => {
    renderHub('/notes?subject=english')
    await screen.findByRole('tablist', { name: 'School terms' })
    expect(screen.queryByRole('tab', { name: 'Lessons' })).toBeNull()
  })

  it('shows the lessons with a lock to a learner whose plan has ended, and asks', async () => {
    fullAccess = false
    renderHub('/notes?tab=lessons')
    fireEvent.click(await screen.findByRole('button', { name: /Verbs.*locked/ }))
    expect(requestUnlock).toHaveBeenCalledWith('GUIDED_LESSONS', { screen: 'lessons' })
  })
})

describe('LearnerNotesList — the revision hub', () => {
  beforeEach(() => {
    notes = []
    progress = {}
    quizScores = new Map()
    downloaded = new Set()
  })

  it('opens on the subjects, not on every note at once', () => {
    notes = [
      readerNote({ id: 'eng-1', title: '1.4 Nouns', subject: 'english' }),
      readerNote({ id: 'sci-1', title: '1.1 The Digestive System', subject: 'science' }),
    ]
    renderHub()
    expect(screen.getByRole('button', { name: /English/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Integrated Science/ })).toBeInTheDocument()
    expect(screen.queryByText('1.4 Nouns')).not.toBeInTheDocument()
    expect(screen.queryByText('1.1 The Digestive System')).not.toBeInTheDocument()
  })

  it('a subject shows Term 1, 2 and 3, and only the chosen term’s notes', async () => {
    notes = [
      readerNote({ id: 'eng-1', title: '1.4 Nouns', subject: 'english' }),
      readerNote({ id: 'eng-2', title: '2.1 Debate', subject: 'english' }),
    ]
    renderHub()
    fireEvent.click(screen.getByRole('button', { name: /English/ }))
    const tabs = await screen.findByRole('tablist', { name: 'School terms' })
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Term 11', 'Term 21', 'Term 30'])
    expect(within(tabs).getAllByRole('tab').map((t) => t.getAttribute('aria-label')))
      .toEqual(['Term 1, 1 note', 'Term 2, 1 note', 'Term 3, 0 notes'])

    fireEvent.click(within(tabs).getByRole('tab', { name: /^Term 1/ }))
    expect(await screen.findByRole('button', { name: /^1\.4 Nouns/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^2\.1 Debate/ })).not.toBeInTheDocument()

    fireEvent.click(within(tabs).getByRole('tab', { name: /^Term 2/ }))
    expect(await screen.findByRole('button', { name: /^2\.1 Debate/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^1\.4 Nouns/ })).not.toBeInTheDocument()
  })

  it('a note it cannot place in a term is listed under every term as Other notes', async () => {
    notes = [
      readerNote({ id: 'sci-1', title: '1.1 The Digestive System', subject: 'science' }),
      readerNote({ id: 'sci-tips', title: 'How to Study & Exam Tips', subject: 'science' }),
    ]
    renderHub('/notes?subject=science&term=3')
    const other = await screen.findByRole('region', { name: 'Other Integrated Science notes' })
    expect(other).toHaveTextContent('How to Study & Exam Tips')
    expect(screen.queryByRole('button', { name: /^1\.1 The Digestive System/ })).not.toBeInTheDocument()
  })

  it('search still finds a note in any subject and term', () => {
    notes = [
      readerNote({ id: 'eng-2', title: '2.1 Debate', subject: 'english', searchText: '2.1 debate' }),
      readerNote({ id: 'sci-1', title: '1.1 The Digestive System', subject: 'science', searchText: 'digestive system' }),
    ]
    renderHub()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search notes' }), { target: { value: 'debate' } })
    expect(screen.getByRole('button', { name: /^2\.1 Debate/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^1\.1 The Digestive System/ })).not.toBeInTheDocument()
  })

  it('a search that finds nothing offers the nearest topic, a clear button and the subjects', () => {
    notes = [
      readerNote({ id: 'm1', title: 'Addition of Fractions', subject: 'mathematics' }),
      readerNote({ id: 'e1', title: '1.4 Nouns', subject: 'english' }),
    ]
    renderHub()
    const box = screen.getByRole('searchbox', { name: 'Search notes' })
    fireEvent.change(box, { target: { value: 'fracton' } })
    expect(screen.getByRole('status')).toHaveTextContent('No note matches “fracton”. Did you mean fractions?')
    expect(screen.getByRole('button', { name: /^Mathematics/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search for fractions' }))
    expect(box).toHaveValue('fractions')
    expect(screen.getByRole('button', { name: /^Addition of Fractions/ })).toBeInTheDocument()

    fireEvent.change(box, { target: { value: 'volcano' } })
    expect(screen.getByRole('status')).toHaveTextContent(/^No note matches “volcano”\.$/)
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(box).toHaveValue('')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows the Conjunctions demo under English Term 2 while no real English note exists', async () => {
    notes = [readerNote({ id: 'sci-1', title: 'The Digestive System', subject: 'science' })]
    renderHub('/notes?subject=english&term=2')
    expect(await screen.findByText('Conjunctions — Joining Words')).toBeInTheDocument()
  })

  it('drops the demo the moment a real English reader note is published (no duplicate)', async () => {
    notes = [
      readerNote({ id: 'eng-1', title: 'Conjunctions — the joining words 🔗', subject: 'english' }),
      readerNote({ id: 'sci-1', title: 'The Digestive System', subject: 'science' }),
    ]
    renderHub('/notes?subject=english&term=2')
    // The real note is listed…
    expect(await screen.findByText('Conjunctions — the joining words 🔗')).toBeInTheDocument()
    // …and the demo fixture is not beside it.
    expect(screen.queryByText('Conjunctions — Joining Words')).not.toBeInTheDocument()
    // Exactly one Conjunctions row in total.
    expect(screen.getAllByText(/conjunctions/i)).toHaveLength(1)
  })

  it('names a science subject by the grade’s "Integrated Science" label', () => {
    notes = [readerNote({ id: 'sci-1', title: 'The Digestive System', subject: 'science' })]
    renderHub()
    expect(screen.getByRole('button', { name: /Integrated Science/ })).toHaveTextContent('1 note')
  })

  it('renders the subjects and the download-all button as page-level siblings (fragment root)', () => {
    // `.lhx-page` is a flex column with the design system's 20px gap, and
    // only DIRECT children receive it. If the hub regains a wrapper div,
    // the button re-attaches to the last row with no spacing — the
    // reported "Digestive System glued to Download for offline" bug.
    notes = [readerNote({ id: 'sci-1', title: 'The Digestive System', subject: 'science' })]
    const { container } = renderHub()
    const section = screen.getByRole('region', { name: 'Subjects' })
    const downloadAll = screen.getByRole('button', { name: /download all notes for offline/i })
    expect(downloadAll.parentElement).toBe(section.parentElement)
    // No intermediate wrapper: page blocks mount directly in the shell's
    // flex column (the RTL container stands in for `.lhx-page` here).
    expect(section.parentElement).toBe(container)
  })
})

describe('LearnerNotesList — Pick a subject cards (the owner\'s design)', () => {
  beforeEach(() => {
    notes = []
    progress = {}
    quizScores = new Map()
    downloaded = new Set()
  })

  const grade7 = () => [
    readerNote({ id: 'e1', title: '1.1 Greetings', subject: 'english' }),
    readerNote({ id: 'e2', title: '1.2 Nouns', subject: 'english' }),
    readerNote({ id: 'e3', title: '1.3 Pronouns', subject: 'english' }),
    readerNote({ id: 's1', title: '1.1 The Digestive System', subject: 'science' }),
    readerNote({ id: 's2', title: '1.2 Blood', subject: 'science' }),
  ]

  // Less-crowded pass (2026-12-24): the cards are the count, so no
  // "N subjects available" beside the heading.
  it('does not count the subjects the learner can already see', () => {
    notes = grade7()
    renderHub()
    expect(screen.getByRole('region', { name: 'Subjects' })).not.toHaveTextContent('available')
  })

  // Less-crowded pass (2026-12-24): one line under the cards, not a card each.
  it('names the grade\'s subjects with no notes on one "Coming soon" line that opens nothing', () => {
    notes = grade7()
    renderHub()
    const region = screen.getByRole('region', { name: 'Subjects' })
    expect(region).toHaveTextContent('Coming soon: Mathematics, Social Studies, Technology Studies, Expressive Art and Home Economics.')
    for (const label of ['Technology Studies', 'Expressive Art', 'Home Economics']) {
      expect(within(region).queryByRole('button', { name: new RegExp(`^${label}`) })).toBeNull()
    }
    expect(within(region).getAllByRole('button')).toHaveLength(2)
  })

  it('shows a subject once when its notes store the subject\'s label, not its id', () => {
    // Real notes (the seed sets, the importer) store the label. Keying the
    // hub by that label lowercased put the subject on the page twice: a card
    // with its notes and an empty "coming soon" entry for the same subject.
    notes = [
      readerNote({ id: 'e1', title: '1.1 Greetings', subject: 'English' }),
      readerNote({ id: 'm1', title: '1.1 Fractions', subject: 'Mathematics' }),
      readerNote({ id: 's1', title: '1.1 The Digestive System', subject: 'Integrated Science' }),
      readerNote({ id: 'c1', title: '1.1 What is Democracy?', subject: 'Social Studies' }),
      readerNote({ id: 'c2', title: '1.2 Elections', subject: 'social_studies' }),
    ]
    renderHub()
    const region = screen.getByRole('region', { name: 'Subjects' })
    for (const label of ['English', 'Mathematics', 'Integrated Science', 'Social Studies']) {
      expect(within(region).getAllByRole('button', { name: new RegExp(`^${label},`) })).toHaveLength(1)
    }
    expect(within(region).getByRole('button', { name: /^Social Studies,/ })).toHaveTextContent('2 notes')
    expect(within(region).getAllByRole('button')).toHaveLength(4)
    // The other three subjects are still there, once each, as coming soon,
    // and none of the four with notes is named there as well.
    const soon = region.querySelector('.lhx-pick-soon').textContent
    expect(soon).toBe('Coming soon: Technology Studies, Expressive Art and Home Economics.')
  })

  it('still opens a subject from a link saved under its old key', async () => {
    notes = [readerNote({ id: 'c1', title: '1.1 What is Democracy?', subject: 'Social Studies' })]
    renderHub('/notes?subject=social%20studies&term=1')
    expect(await screen.findByRole('button', { name: /^1\.1 What is Democracy/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Subjects' })).toBeNull()
  })

  it('shows each subject\'s real notes and the learner\'s real completed count', () => {
    notes = grade7()
    progress = { e1: { status: 'completed' }, e2: { status: 'completed' }, e3: { status: 'in-progress', percent: 80 } }
    renderHub()
    const english = screen.getByRole('button', { name: /^English/ })
    expect(english).toHaveTextContent('3 notes · 2 of 3 done')
    expect(english).toHaveAttribute('aria-label', 'English, 3 notes, 2 of 3 completed')
    expect(screen.getByRole('button', { name: /^Integrated Science/ })).toHaveTextContent('0 of 2 done')
  })

  it('gives a subject with only the demo note no completed pill', () => {
    notes = [readerNote({ id: 's1', title: '1.1 The Digestive System', subject: 'science' })]
    renderHub()
    expect(screen.getByRole('button', { name: /^English/ })).not.toHaveTextContent('done')
  })

  it('shows Home\'s subject picture once the subject module arrives', async () => {
    notes = grade7()
    renderHub()
    const science = screen.getByRole('button', { name: /^Integrated Science/ })
    await vi.waitFor(() => {
      expect(science.querySelector('img')?.getAttribute('src')).toBe('/assets/learner/subject-tiles/integrated-science.webp')
    })
  })

  it('the download card counts the notes this device already holds', () => {
    notes = grade7()
    downloaded = new Set(['e1', 's1'])
    renderHub()
    const card = screen.getByRole('button', { name: /download all notes for offline/i })
    expect(card).toHaveTextContent('2 of 5 notes saved on this device')
    // What is left to download costs data, so the card says about how much.
    expect(card).toHaveTextContent('about 1 MB left')
  })

  it('the download card says when every note is offline', () => {
    notes = grade7()
    downloaded = new Set(['e1', 'e2', 'e3', 's1', 's2'])
    renderHub()
    expect(screen.getByRole('button', { name: /download all notes for offline/i }))
      .toHaveTextContent('Available offline · all 5 notes')
  })
})

describe('LearnerNotesList — terms, search and saving (2026-12-23)', () => {
  const Address = () => <output data-testid="address">{useLocation().search}</output>
  const renderWithAddress = (entry) => render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/notes" element={<><LearnerNotesList /><Address /></>} /></Routes>
    </MemoryRouter>,
  )
  beforeEach(() => {
    notes = []; progress = {}; quizScores = new Map(); downloaded = new Set()
    fullAccess = true; homeTerm = 1
    saveNoteOffline.mockReset(); saveNoteOffline.mockResolvedValue(undefined)
  })

  it('opens a subject on a term that has notes, not on an empty one', async () => {
    homeTerm = 3
    notes = [readerNote({ id: 'e1', title: '2.1 Debate' })]
    renderHub('/notes?subject=english')
    expect(await screen.findByRole('button', { name: /^2\.1 Debate/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^Term 2/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('an empty term offers the terms that do have notes', async () => {
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings' }), readerNote({ id: 'e2', title: '1.2 Nouns' })]
    renderHub('/notes?subject=english&term=3')
    fireEvent.click(await screen.findByRole('button', { name: 'See 2 notes in Term 1' }))
    expect(await screen.findByRole('button', { name: /^1\.1 Greetings/ })).toBeInTheDocument()
  })

  it('shows the reading time of a new topic, and the revising time of a learned one', async () => {
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings' }), readerNote({ id: 'e2', title: '1.2 Nouns' })]
    progress = { e2: { status: 'completed' } }
    renderHub('/notes?subject=english&term=1')
    const fresh = await screen.findByRole('button', { name: /^1\.1 Greetings/ })
    expect(fresh.textContent).toMatch(/\d+ min(?! to revise)/)
    expect(screen.getByRole('button', { name: /^1\.2 Nouns/ }).textContent).toMatch(/\d+ min to revise/)
  })

  it('tells a learner without a plan that the free part is read', async () => {
    fullAccess = false
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings' })]
    progress = { e1: { status: 'in-progress', step: 2, maxStep: 3, percent: 66 } }
    renderHub('/notes?subject=english&term=1')
    expect(await screen.findByRole('button', { name: /^1\.1 Greetings/ })).toHaveTextContent('Free part read')
  })

  it('keeps the search in the address, and opens from it', async () => {
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings' }), readerNote({ id: 'e2', title: '1.2 Nouns' })]
    const first = renderWithAddress('/notes')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nouns' } })
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent('?q=nouns'))
    first.unmount()
    renderWithAddress('/notes?q=nouns')
    expect(screen.getByRole('searchbox')).toHaveValue('nouns')
    expect(screen.getByRole('button', { name: /^1\.2 Nouns/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^1\.1 Greetings/ })).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^$/))
  })

  it('Download all skips what is saved, and says when some did not save', async () => {
    notes = ['e1', 'e2', 'e3'].map((id, i) => readerNote({ id, title: `1.${i + 1} T` }))
    downloaded = new Set(['e1'])
    saveNoteOffline.mockImplementation(async (id) => { if (id === 'e3') throw new Error('offline') })
    renderHub()
    fireEvent.click(screen.getByRole('button', { name: /download all/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /download all/i }))
      .toHaveTextContent('The rest did not save. Check your internet and tap to try again.'))
    expect(saveNoteOffline.mock.calls.map((c) => c[0]).sort()).toEqual(['e2', 'e3'])
  })

  it('Download all can be stopped, and gives up when nothing gets through', async () => {
    notes = Array.from({ length: 8 }, (_, i) => readerNote({ id: `e${i}`, title: `1.${i + 1} T` }))
    let release
    saveNoteOffline.mockImplementation(() => new Promise((resolve) => { release = resolve }))
    const first = renderHub()
    fireEvent.click(screen.getByRole('button', { name: /download all/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    await act(async () => { release() })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull())
    expect(saveNoteOffline).toHaveBeenCalledTimes(1)
    first.unmount()

    saveNoteOffline.mockClear()
    saveNoteOffline.mockRejectedValue(new Error('offline'))
    renderHub()
    fireEvent.click(screen.getByRole('button', { name: /download all/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /download all/i })).toHaveTextContent('did not save'))
    expect(saveNoteOffline).toHaveBeenCalledTimes(3)
  })

  it('in the Android app the card counts no pictures', () => {
    const picture = (n) => ({ type: 'image', url: `/notes/${n}.png` })
    notes = [readerNote({ id: 'e1', title: '1.1 T', blocks: [...CONJUNCTIONS_BLOCKS, ...Array.from({ length: 60 }, (_, i) => picture(i))] })]
    const card = () => screen.getByRole('button', { name: /download all/i })
    const web = renderHub()
    expect(card()).toHaveTextContent('about 4 MB')
    web.unmount()
    native = true
    try {
      const app = renderHub()
      expect(card()).toHaveTextContent('about 1 MB')
      app.unmount()
    } finally { native = false }
  })

  it('a row whose save failed says so', async () => {
    saveNoteOffline.mockRejectedValue(new Error('offline'))
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings' })]
    renderHub('/notes?subject=english&term=1')
    fireEvent.click(await screen.findByRole('button', { name: 'Save Greetings for offline' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Not saved. Check your internet and tap Save again.')
  })
})

function OpenedNote() {
  const loc = useLocation()
  return <div data-testid="opened">{loc.pathname + loc.search}</div>
}
const renderWithReader = () =>
  render(
    <MemoryRouter initialEntries={['/notes?subject=english&term=1']}>
      <Routes>
        <Route path="/notes" element={<LearnerNotesList />} />
        <Route path="/notes/:id" element={<OpenedNote />} />
      </Routes>
    </MemoryRouter>,
  )

describe('LearnerNotesList — a term\'s topic list (design A)', () => {
  beforeEach(() => {
    notes = []
    progress = {}
    quizScores = new Map()
    downloaded = new Set()
  })

  const termOne = () => [
    // Newest published first, as Firestore returns them.
    readerNote({ id: 'e8', title: '1.8 Tenses' }),
    readerNote({ id: 'e3', title: '1.3 Pronouns' }),
    readerNote({ id: 'e1', title: '1.1 Greetings', blocks: [...CONJUNCTIONS_BLOCKS, { type: 'quiz', quizId: 'quiz-greet' }] }),
  ]

  it('lists the term\'s topics in textbook order, 1.1 first', async () => {
    notes = termOne()
    renderHub('/notes?subject=english&term=1')
    await screen.findByRole('button', { name: /^1\.1 Greetings/ })
    const names = screen.getAllByRole('button', { name: /^1\.\d/ }).map((b) => b.getAttribute('aria-label').split(',')[0])
    expect(names).toEqual(['1.1 Greetings', '1.3 Pronouns', '1.8 Tenses'])
  })

  it('shows the term\'s progress and each topic\'s real state', async () => {
    notes = termOne()
    progress = {
      e1: { status: 'completed', percent: 100 },
      e3: { status: 'in-progress', percent: 40 },
    }
    renderHub('/notes?subject=english&term=1')
    const bar = await screen.findByTestId('term-progress')
    expect(bar).toHaveTextContent('1 of 3 topics learned')
    expect(within(bar).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    expect(screen.getByRole('button', { name: /^1\.1 Greetings/ })).toHaveTextContent('Learned')
    expect(screen.getByRole('button', { name: /^1\.3 Pronouns/ })).toHaveTextContent('Started · 40%')
    // "Not started" on every untouched row said nothing: the row shows its
    // reading time alone, and a screen reader still hears the state.
    const fresh = screen.getByRole('button', { name: /^1\.8 Tenses/ })
    expect(fresh).not.toHaveTextContent('Not started')
    expect(fresh).toHaveAttribute('aria-label', expect.stringContaining('Not started'))
  })

  it('shows the learner\'s best quiz score on a topic with a quiz', async () => {
    notes = termOne()
    quizScores = new Map([['quiz-greet', { score: 8, totalMarks: 10, percentage: 80 }]])
    renderHub('/notes?subject=english&term=1')
    expect(await screen.findByRole('button', { name: /^1\.1 Greetings/ })).toHaveTextContent('Quiz 8/10')
    expect(screen.getByRole('button', { name: /^1\.3 Pronouns/ })).not.toHaveTextContent('Quiz')
  })

  it('labels the offline button in words', async () => {
    notes = termOne()
    renderHub('/notes?subject=english&term=1')
    const save = await screen.findByRole('button', { name: 'Save Greetings for offline' })
    expect(save).toHaveTextContent('Save')
  })

  it('opens a topic not learned yet in Learn, and a learned one in Revise', async () => {
    notes = termOne()
    progress = { e1: { status: 'completed' } }
    const opened = () => screen.getByTestId('opened').textContent
    const first = renderWithReader()
    fireEvent.click(await screen.findByRole('button', { name: /^1\.3 Pronouns/ }))
    expect(opened()).toBe('/notes/e3')
    first.unmount()
    renderWithReader()
    fireEvent.click(await screen.findByRole('button', { name: /^1\.1 Greetings/ }))
    expect(opened()).toBe('/notes/e1?mode=revise')
  })
})

describe('LearnerNotesList — notes under their topics (the owner, 2026-12-27)', () => {
  beforeEach(() => {
    notes = [
      readerNote({ id: 's4', title: '1.4 Separating Substances', subject: 'science' }),
      readerNote({ id: 's3', title: '1.3 Fruits', subject: 'science' }),
      readerNote({ id: 's2', title: '1.2 Diseases', subject: 'science' }),
      readerNote({ id: 's1', title: '1.1 The Digestive System', subject: 'science' }),
    ]
    strands = { s1: 'Human Body', s2: 'Health', s3: 'Health', s4: 'Environment' }
    progress = { s1: { status: 'completed' }, s2: { status: 'in-progress', percent: 13 } }
    quizScores = new Map()
    downloaded = new Set()
    fullAccess = true
  })
  afterEach(() => { strands = {} })

  const openTerm = async () => {
    const view = renderHub('/notes?subject=science&term=1')
    return { ...view, region: await screen.findByRole('region', { name: 'Integrated Science notes for Term 1' }) }
  }

  it('puts each topic’s notes under its heading, in number order', async () => {
    const { region } = await openTerm()
    expect(within(region).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Human Body', 'Health', 'Environment'])
    const health = within(region).getByRole('heading', { name: 'Health' }).nextElementSibling
    expect(within(health).getAllByRole('button', { name: /^1\./ }).map((b) => b.querySelector('.lhx-topic-name').textContent))
      .toEqual(['1.2 Diseases', '1.3 Fruits'])
  })

  it('keeps the number, the progress words and the Save button, and adds the picture and mark', async () => {
    const { region } = await openTerm()
    const row = within(region).getByRole('button', { name: /^1\.2 Diseases/ })
    expect(row).toHaveTextContent('Started · 13%')
    expect(row).toHaveTextContent(/\d+ min/)
    expect(row.querySelector('.lhx-topic-ic')).toHaveTextContent('🦠')
    expect(row.querySelector('.lhx-topic-st')).toHaveTextContent('▶')
    expect(within(region).getByRole('button', { name: /^1\.1 / }).querySelector('.lhx-topic-st')).toHaveTextContent('✓')
    expect(within(region).getByRole('button', { name: /^1\.4 / }).querySelector('.lhx-topic-st')).toHaveTextContent('○')
    expect(within(region).getByRole('button', { name: 'Save Diseases for offline' })).toBeInTheDocument()
  })

  it('offers the first note not learned yet as Next up, and opens it', async () => {
    render(
      <MemoryRouter initialEntries={['/notes?subject=science&term=1']}>
        <Routes>
          <Route path="/notes" element={<LearnerNotesList />} />
          <Route path="/notes/:id" element={<OpenedNote />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Continue: 1.2 Diseases — Health' }))
    expect(screen.getByTestId('opened')).toHaveTextContent('/notes/s2')
  })

  it('does not offer a note whose free part is read to a learner without a plan', async () => {
    fullAccess = false
    progress = { ...progress, s2: { status: 'in-progress', step: 2, maxStep: 6, percent: 33 } }
    await openTerm()
    expect(screen.getByRole('button', { name: 'Start: 1.3 Fruits — Health' })).toBeInTheDocument()
  })

  it('has no Next up when every note of the term is learned', async () => {
    progress = Object.fromEntries(['s1', 's2', 's3', 's4'].map((id) => [id, { status: 'completed' }]))
    await openTerm()
    expect(screen.queryByText('Next up')).toBeNull()
  })

  it('says the topic on each row when a topic’s notes do not sit together', async () => {
    strands = { s1: 'Structure', s2: 'Writing', s3: 'Structure', s4: 'Reading' }
    const { region } = await openTerm()
    expect(within(region).queryByRole('heading')).toBeNull()
    expect(within(region).getByRole('button', { name: /^1\.2 Diseases/ })).toHaveTextContent('Writing')
    expect(within(region).getAllByRole('button', { name: /^1\./ })).toHaveLength(4)
  })

  it('still lists a note of no topic', async () => {
    notes = [...notes, readerNote({ id: 'x', title: 'Revision week', subject: 'science', term: 1 })]
    const { region } = await openTerm()
    const more = within(region).getByRole('heading', { name: 'More notes' }).nextElementSibling
    expect(within(more).getByRole('button', { name: /^Revision week/ })).toBeInTheDocument()
  })
})

describe('LearnerNotesList — Maths drawings (the owner\'s picture, 2026-12-21)', () => {
  beforeEach(() => {
    notes = []
    progress = {}
    quizScores = new Map()
    downloaded = new Set()
  })

  // The Grade 7 Maths set: no numbers in the titles, newest published first.
  const maths = () => [
    ['m8', 'Graphs in Direct and Indirect Proportion', 'g7math_n_4_3'],
    ['m7', 'Inverse / Indirect Proportion', 'g7math_n_4_2'],
    ['m6', 'Direct Proportion', 'g7math_n_4_1'],
    ['m5', 'Division of Fractions', 'g7math_n_1_5'],
    ['m4', 'Multiplication of Fractions', 'g7math_n_1_4'],
    ['m3', 'Subtraction of Fractions', 'g7math_n_1_3'],
    ['m2', 'Addition of Fractions', 'g7math_n_1_2'],
    ['m1', 'Operations on Fractions', 'g7math_n_1_1'],
  ].map(([id, title, seedKey]) => readerNote({ id, title, seedKey, subject: 'Mathematics' }))

  it('lists the Maths topics in syllabus order, not A to Z', async () => {
    notes = maths()
    renderHub('/notes?subject=mathematics&term=1')
    await screen.findByRole('button', { name: /^1\.1 Operations on Fractions/ })
    // The topic rows only, not their Save for offline buttons.
    const names = screen.getAllByRole('button', { name: /^(?!Save ).*(Fractions|Proportion)/ })
      .map((b) => b.getAttribute('aria-label').split(',')[0])
    expect(names).toEqual([
      '1.1 Operations on Fractions', '1.2 Addition of Fractions', '1.3 Subtraction of Fractions',
      '1.4 Multiplication of Fractions', '1.5 Division of Fractions',
      '4.1 Direct Proportion', '4.2 Inverse / Indirect Proportion', '4.3 Graphs in Direct and Indirect Proportion',
    ])
  })

  it('gives every Maths topic a drawing, and the Maths card its faint drawings', async () => {
    notes = maths()
    const { container } = renderHub('/notes?subject=mathematics&term=1')
    await screen.findByRole('button', { name: /^1\.2 Addition of Fractions/ })
    expect(container.querySelectorAll('.lhx-topic-drawing svg')).toHaveLength(8)
    const card = screen.getByTestId('subject-card')
    expect(card).toHaveClass('has-art')
    expect(card.querySelectorAll('svg.lhx-subject-art').length).toBeGreaterThan(0)
    // Decoration only: a screen reader hears the subject and the progress.
    for (const svg of card.querySelectorAll('svg.lhx-subject-art')) expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('leaves the other subjects as they were', async () => {
    notes = [readerNote({ id: 'e1', title: '1.1 Greetings', subject: 'english' })]
    const { container } = renderHub('/notes?subject=english&term=1')
    await screen.findByRole('button', { name: /^1\.1 Greetings/ })
    expect(container.querySelector('.lhx-topic-drawing')).toBeNull()
    expect(screen.getByTestId('subject-card')).not.toHaveClass('has-art')
  })
})
