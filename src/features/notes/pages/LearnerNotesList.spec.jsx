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
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { CONJUNCTIONS_BLOCKS } from '../reader/fixtures/conjunctionsDemo'

let notes = []
let progress = {}
let quizScores = new Map()
let downloaded = new Set()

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
  useDownloadedNotes: () => ({ downloadedIds: downloaded, refresh: vi.fn() }),
}))
vi.mock('../hooks/useOfflineNote', () => ({
  fetchNoteForCache: vi.fn(),
}))
// progress.js reaches the Firebase client at import time; only the
// status vocabulary is read here.
vi.mock('../lib/progress', () => ({
  NOTE_PROGRESS_STATUS: { NOT_STARTED: 'not-started', IN_PROGRESS: 'in-progress', COMPLETED: 'completed' },
}))
vi.mock('../../../offline/contentCache.js', () => ({
  downloadForOffline: vi.fn(),
}))
vi.mock('../../../utils/clientErrorReporting', () => ({
  reportClientError: vi.fn(),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
// The hub loads the subject screen's term order through the learnerHome
// front door (whose hooks reach Firebase). Stand-in: a numbered note sits
// in the term its number names, as the owner's Grade 7 English plan does;
// anything else is left unplaced. The real ordering is that feature's to test.
vi.mock('../../learnerHome', () => ({
  orderSubjectNotes: ({ notes: list = [] }) => list
    .map((n) => ({ id: n.id, term: Number((/^(\d)\./.exec(n.title) || [])[1]) }))
    .filter((o) => o.term >= 1 && o.term <= 3),
  subjectIdOf: (s) => String(s || '').toLowerCase(),
  subjectPictureUrl: (id) => (id === 'science' ? '/assets/learner/subject-tiles/integrated-science.webp' : null),
  resolveActiveTerm: () => ({ term: 1, source: 'default' }),
  calendarTermInputs: () => ({}),
}))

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
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Term 1', 'Term 2', 'Term 3'])

    fireEvent.click(within(tabs).getByRole('tab', { name: 'Term 1' }))
    expect(await screen.findByRole('button', { name: /^1\.4 Nouns/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^2\.1 Debate/ })).not.toBeInTheDocument()

    fireEvent.click(within(tabs).getByRole('tab', { name: 'Term 2' }))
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

  it('says how many subjects there are', () => {
    notes = grade7()
    renderHub()
    expect(screen.getByRole('region', { name: 'Subjects' })).toHaveTextContent('2 subjects available')
  })

  it('lists the grade\'s subjects with no notes as "Notes coming soon" cards that open nothing', () => {
    notes = grade7()
    renderHub()
    const region = screen.getByRole('region', { name: 'Subjects' })
    for (const label of ['Technology Studies', 'Expressive Art', 'Home Economics']) {
      const card = within(region).getByRole('group', { name: `${label}, notes coming soon` })
      expect(card).toHaveTextContent('Notes coming soon')
      expect(card.tagName).not.toBe('BUTTON')
      expect(within(region).queryByRole('button', { name: new RegExp(`^${label}`) })).toBeNull()
    }
    // The count still says how many subjects have notes to open.
    expect(region).toHaveTextContent('2 subjects available')
  })

  it('shows a subject once when its notes store the subject\'s label, not its id', () => {
    // Real notes (the seed sets, the importer) store the label. Keying the
    // hub by that label lowercased put the subject on the page twice: a card
    // with its notes and an empty "Notes coming soon" card for the same subject.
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
      expect(within(region).queryByRole('group', { name: `${label}, notes coming soon` })).toBeNull()
    }
    expect(within(region).getByRole('button', { name: /^Social Studies,/ })).toHaveTextContent('2 notes · by term')
    expect(region).toHaveTextContent('4 subjects available')
    // The other three subjects are still there, once each, as coming soon.
    expect(within(region).getAllByRole('group')).toHaveLength(3)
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
    expect(english).toHaveTextContent('3 notes · by term')
    expect(english).toHaveTextContent('2/3 completed')
    expect(english).toHaveAttribute('aria-label', 'English, 3 notes, 2 of 3 completed')
    expect(screen.getByRole('button', { name: /^Integrated Science/ })).toHaveTextContent('0/2 completed')
  })

  it('gives a subject with only the demo note no completed pill', () => {
    notes = [readerNote({ id: 's1', title: '1.1 The Digestive System', subject: 'science' })]
    renderHub()
    expect(screen.getByRole('button', { name: /^English/ })).not.toHaveTextContent('completed')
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
    expect(card).not.toHaveTextContent(/MB|KB/)
  })

  it('the download card says when every note is offline', () => {
    notes = grade7()
    downloaded = new Set(['e1', 'e2', 'e3', 's1', 's2'])
    renderHub()
    expect(screen.getByRole('button', { name: /download all notes for offline/i }))
      .toHaveTextContent('Available offline · all 5 notes')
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
    expect(screen.getByRole('button', { name: /^1\.8 Tenses/ })).toHaveTextContent('Not started')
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
    await screen.findByRole('button', { name: /^Operations on Fractions/ })
    // The topic rows only, not their Save for offline buttons.
    const names = screen.getAllByRole('button', { name: /^(?!Save ).*(Fractions|Proportion)/ })
      .map((b) => b.getAttribute('aria-label').split(',')[0])
    expect(names).toEqual([
      'Operations on Fractions', 'Addition of Fractions', 'Subtraction of Fractions',
      'Multiplication of Fractions', 'Division of Fractions',
      'Direct Proportion', 'Inverse / Indirect Proportion', 'Graphs in Direct and Indirect Proportion',
    ])
  })

  it('gives every Maths topic a drawing, and the Maths card its faint drawings', async () => {
    notes = maths()
    const { container } = renderHub('/notes?subject=mathematics&term=1')
    await screen.findByRole('button', { name: /^Addition of Fractions/ })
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
