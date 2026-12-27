/**
 * The public past-paper hub: the Z-Study "Past papers, shorter path" list, and
 * the one link on it that is not public.
 *
 * `/papers` is unguarded and mounts the learner shell, so a teacher browsing
 * the archive sees this page. It used to draw a "2026 Exam Timetable" card
 * linking to `/timetable`, a `<LearnerOnlyRoute>` page, so tapping it answered
 * a teacher with "Teacher accounts stay in the teacher portal". The Z-Study
 * redesign moved the timetable to a quiet link at the foot of the list; the
 * link is still DROPPED for an account that cannot open the page.
 *
 * The list (2026-12-20, the owner's two chosen looks): papers grouped by year,
 * newest first. On a phone (Look A) one row per paper with one button —
 * Open, Carry on or Try again — and on a computer (Look B, from the learner
 * shell's 1000px line) the same papers as covers. The source switch, the year
 * (picker on a phone, chips on a computer) and the subject chips narrow it.
 * Carry on, on the card at the top and on a paper's own row, offers only a run
 * the learner can continue; a paper with no ready quiz never offers Start.
 * Open (a paper not started yet) opens the paper itself, never its quiz, on a
 * phone and on a computer (owner, 2026-12-20: Start went straight into the
 * quiz; "it's supposed to open the past paper"). Carry on opens the paper too,
 * with ?carryOn= naming the run, and the paper's quiz card leads back into it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, within, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({
  default: {},
  auth: {},
  db: {},
  whenAppCheckReady: () => Promise.resolve(),
}))

const mockAuth = { currentUser: null, userProfile: null, isLearner: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

const PAPERS = [
  { id: 'm25', grade: '7', subject: 'mathematics', year: 2025, source: 'ecz', paperNumber: 1, quizId: 'q1', quizStatus: 'attached', questionCount: 50 },
  { id: 'm25p', grade: '7', subject: 'mathematics', year: 2025, source: 'prisca', paperNumber: 1, quizStatus: 'pending' },
  { id: 'e25', grade: '7', subject: 'english', year: 2025, source: 'ecz', paperNumber: 1, quizId: 'q2', quizStatus: 'attached', questionCount: 60 },
  { id: 'm23', grade: '7', subject: 'mathematics', year: 2023, source: 'ecz', paperNumber: 1, quizId: 'q3', quizStatus: 'attached', questionCount: 50 },
]
const mockPapers = { rows: PAPERS, cached: null, error: null, fromCache: false }
vi.mock('../../../utils/pastPapers', () => ({
  PAPER_GRADES: ['7', '12'],
  getCachedPublishedPapers: () => mockPapers.cached,
  loadPublishedPapersWithSource: () => (mockPapers.error
    ? Promise.reject(mockPapers.error)
    : Promise.resolve({ papers: mockPapers.rows, fromCache: mockPapers.fromCache })),
}))

const mockRecord = { value: { submitted: [], live: [], practice: [] }, calls: [] }
vi.mock('../quiz/services/paperQuizHistory', () => ({
  listMyPaperRecord: (uid) => {
    mockRecord.calls.push(uid)
    return Promise.resolve(mockRecord.value)
  },
}))
vi.mock('../services/papersBoardService', () => ({
  getMyPapersEntry: () => Promise.resolve(null),
  getMyPapersRank: () => Promise.resolve(null),
}))

import PastPapersHub from './PastPapersHub'

const year = (y) => screen.getByRole('region', { name: y })
// A paper's row (phone) or cover (computer): the list item holding its name.
const card = (y, name) => within(year(y)).getByRole('link', { name }).closest('li')
const action = (y, name) => within(card(y, name)).getAllByRole('link').at(-1)
const hrefs = (y) => within(year(y)).getAllByRole('link').map((a) => a.getAttribute('href'))

// Look B mounts only where the shell has its sidebar (1000px and wider).
function asComputer() {
  window.matchMedia = vi.fn((query) => ({
    matches: query === '(min-width: 1000px)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

// On a phone the year chips and the source switch sit behind one button
// beside the search box (less crowded pass, 2026-12-24).
const openYearAndSource = () => {
  const more = screen.getByRole('button', { name: /^Year, source/ })
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more)
}

const timetableLink = () => screen.queryByRole('link', { name: /ECZ exam timetable/i })

let at = ''
function Address() {
  at = useLocation().search
  return null
}

function mount(url = '/papers') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <PastPapersHub />
      <Address />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockAuth.currentUser = null
  mockAuth.userProfile = null
  mockAuth.isLearner = false
  mockAuth.isTeacher = false
  mockAuth.isAdmin = false
  mockPapers.rows = PAPERS
  mockPapers.cached = null
  mockPapers.error = null
  mockPapers.fromCache = false
  mockRecord.value = { submitted: [], live: [], practice: [] }
  mockRecord.calls = []
  window.localStorage.clear()
})

afterEach(() => {
  delete window.matchMedia
})

describe('PastPapersHub exam-timetable link', () => {
  it('is shown to a teacher too: /timetable is open to everyone', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'teacher' }
    mount()
    // Wait for the list itself, so absence is measured on a settled render.
    await screen.findByRole('status')
    await screen.findByRole('heading', { name: '2025' })
    expect(timetableLink()).toHaveAttribute('href', '/timetable')
  })

  it('is shown to a learner', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(timetableLink()).toHaveAttribute('href', '/timetable')
  })

  it('is shown to a signed-out visitor', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(timetableLink()).toBeInTheDocument()
  })
})

// Firestore with no connection answers a list query from its on-device cache,
// so a failed load can arrive as an EMPTY list as well as an error. Neither may
// draw papers that do not exist: each one opened to "Paper not found".
describe('PastPapersHub when the list cannot be loaded', () => {
  const paperLinks = () => screen.queryAllByRole('link')
    .map((a) => a.getAttribute('href'))
    .filter((href) => /^\/papers\/(?!leaderboard)/.test(href))

  it('says so on an error, offers no paper, and Try again loads the list', async () => {
    mockPapers.error = new Error('client is offline')
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection')
    expect(paperLinks()).toEqual([])
    expect(screen.queryByText('No papers for this choice yet.')).not.toBeInTheDocument()

    mockPapers.error = null
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: '2025' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('treats an empty list the same way', async () => {
    mockPapers.rows = []
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection')
    expect(paperLinks()).toEqual([])
  })

  it('loads the list by itself when the connection comes back', async () => {
    mockPapers.rows = []
    mount()
    await screen.findByRole('alert')
    mockPapers.rows = PAPERS
    fireEvent(window, new Event('online'))
    expect(await screen.findByRole('heading', { name: '2025' })).toBeInTheDocument()
  })

  it('is already listening for the connection the moment the notice appears', async () => {
    mockPapers.rows = []
    const watcher = new MutationObserver(() => {
      if (!document.querySelector('[role="alert"]')) return
      watcher.disconnect()
      mockPapers.rows = PAPERS
      window.dispatchEvent(new Event('online'))
    })
    watcher.observe(document.body, { childList: true, subtree: true })
    // Drawn outside act(), as in a browser: act() would hide the gap.
    const wasAct = globalThis.IS_REACT_ACT_ENVIRONMENT
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
    try {
      mount()
      expect(await screen.findByRole('heading', { name: '2025' })).toBeInTheDocument()
    } finally {
      watcher.disconnect()
      // eslint-disable-next-line require-atomic-updates
      globalThis.IS_REACT_ACT_ENVIRONMENT = wasAct
    }
  })

  it('keeps the list already on screen when a refresh comes back empty', async () => {
    mockPapers.cached = PAPERS
    mockPapers.rows = []
    mount()
    // Let the background refresh settle before asserting nothing changed.
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
    expect(screen.getByRole('heading', { name: '2025' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(paperLinks().length).toBeGreaterThan(0)
  })
})

describe('PastPapersHub opening from the saved list', () => {
  it('shows the saved papers at once, then the latest, and drops the note', async () => {
    mockPapers.cached = PAPERS.filter((p) => p.year === 2023)
    mount()
    expect(screen.getByRole('heading', { name: '2023' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '2025' })).toBeInTheDocument()
    expect(screen.queryByText(/saved copy/i)).not.toBeInTheDocument()
  })

  it('says it is the saved list when the latest cannot be fetched, and tries again when online', async () => {
    mockPapers.cached = PAPERS.filter((p) => p.year === 2023)
    mockPapers.error = new Error('client is offline')
    mount()
    expect(await screen.findByText(/It updates when your connection is back/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    mockPapers.error = null
    fireEvent(window, new Event('online'))
    expect(await screen.findByRole('heading', { name: '2025' })).toBeInTheDocument()
    expect(screen.queryByText(/saved copy/i)).not.toBeInTheDocument()
  })

  it('says so too when Firestore answered from this phone', async () => {
    mockPapers.cached = PAPERS
    mockPapers.fromCache = true
    mount()
    expect(await screen.findByText(/It updates when your connection is back/)).toBeInTheDocument()
  })

  it('does not call a paper "Not started" before the learner\'s own record has loaded', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockPapers.cached = PAPERS
    // The computer covers are where "Not started" is still written; a phone
    // row leaves it out (2026-12-24).
    asComputer()
    mount()
    expect(screen.getByRole('heading', { name: '2025 papers' })).toBeInTheDocument()
    expect(screen.queryByText('Not started')).not.toBeInTheDocument()
    expect((await screen.findAllByText('Not started')).length).toBeGreaterThan(0)
  })
})

describe('PastPapersHub list on a phone (Look A)', () => {
  it('groups papers by year, newest first, one row per paper with its own button', async () => {
    mount()
    const years = await screen.findAllByRole('heading', { level: 2 })
    expect(years.map((h) => h.textContent)).toEqual(['2025', '2023'])
    expect(screen.getByRole('status')).toHaveTextContent('4 papers · Grade 7 · newest first')
    expect(within(year('2025')).getByText('3 papers')).toBeInTheDocument()
    // Each paper is a row: its name opens the paper, and so does Open.
    expect(hrefs('2025')).toEqual([
      '/papers/e25', '/papers/e25',
      '/papers/m25', '/papers/m25',
      '/papers/m25p', '/papers/m25p',
    ])
    const english = card('2025', 'English 2025, ECZ')
    expect(english).toHaveTextContent('ECZ')
    expect(english).toHaveTextContent('60 questions')
    // A phone row says "Not started" by saying nothing (2026-12-24).
    expect(english).not.toHaveTextContent('Not started')
    expect(action('2025', 'English 2025, ECZ')).toHaveAccessibleName('Open: English 2025, ECZ')
    expect(action('2025', 'English 2025, ECZ')).toHaveTextContent('Open')
    expect(action('2023', 'Mathematics 2023, ECZ')).toHaveAttribute('href', '/papers/m23')
    expect(within(year('2025')).queryByRole('link', { name: /^Start/ })).not.toBeInTheDocument()
  })

  it('shows the paper number only where a subject has two papers from one source', async () => {
    mockPapers.rows = [
      ...PAPERS,
      { id: 'm25b', grade: '7', subject: 'mathematics', year: 2025, source: 'ecz', paperNumber: 2, quizId: 'q9', quizStatus: 'attached', questionCount: 40 },
    ]
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(card('2025', 'English 2025, ECZ')).not.toHaveTextContent('Paper 1')
    const ecz = within(year('2025')).getAllByRole('link', { name: /^Open: Mathematics 2025, ECZ/ })
    expect(ecz.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Open: Mathematics 2025, ECZ, Paper 1',
      'Open: Mathematics 2025, ECZ, Paper 2',
    ])
  })

  it('says read only once on a paper with no ready quiz, and offers the paper, never Start', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const button = within(year('2025')).getByRole('link', { name: 'Read paper: Mathematics 2025, PRISCA mock' })
    expect(button).toHaveAttribute('href', '/papers/m25p')
    const m25p = button.closest('li')
    expect(within(m25p).getByText('Read only, quiz coming soon')).toBeInTheDocument()
    expect(within(m25p).queryByText('Read only')).not.toBeInTheDocument()
    expect(within(m25p).queryByText('Not started')).not.toBeInTheDocument()
    expect(within(m25p).queryByRole('link', { name: /^Start/ })).not.toBeInTheDocument()
  })

  it('lists a paper whose quiz is switched off as read only, not Not started', async () => {
    // The index publishes an off quiz as pending (functions/pastPapersIndexHelpers.js).
    mockPapers.rows = [
      { id: 'ss18', grade: '7', subject: 'social-studies', year: 2018, source: 'ecz', quizId: null, quizStatus: 'pending', quizOff: true, durationMinutes: 60 },
    ]
    mount()
    const ss = (await screen.findByRole('link', { name: 'Social Studies 2018, ECZ' })).closest('li')
    expect(ss).toHaveTextContent('Read only, quiz coming soon')
    expect(within(ss).queryByText('Not started')).not.toBeInTheDocument()
    expect(within(ss).queryByRole('link', { name: /^Start/ })).not.toBeInTheDocument()
  })

  it('shows the paper\'s own time, and "about" when the paper does not state one', async () => {
    mockPapers.rows = [
      { id: 'ss18', grade: '7', subject: 'social-studies', year: 2018, source: 'ecz', quizId: 'q', quizStatus: 'attached', durationMinutes: 60 },
      { id: 'ss17', grade: '7', subject: 'social-studies', year: 2017, source: 'ecz', quizId: 'q2', quizStatus: 'attached' },
    ]
    mount()
    await screen.findByRole('heading', { name: '2018' })
    expect(card('2018', 'Social Studies 2018, ECZ')).toHaveTextContent('60 min')
    expect(card('2018', 'Social Studies 2018, ECZ')).not.toHaveTextContent('75')
    expect(card('2017', 'Social Studies 2017, ECZ')).toHaveTextContent('about 75 min')
  })

  it('narrows to one source with the switch', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    // Folded on a phone until asked for.
    expect(screen.queryByRole('group', { name: 'Papers from' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Year' })).not.toBeInTheDocument()
    openYearAndSource()
    const from = screen.getByRole('group', { name: 'Papers from' })
    fireEvent.click(within(from).getByRole('button', { name: 'PRISCA mock' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    // The button now names the choice, and can fold the rows away again
    // without dropping it.
    const more = screen.getByRole('button', { name: 'Year, source: PRISCA mock' })
    fireEvent.click(more)
    expect(screen.queryByRole('group', { name: 'Papers from' })).not.toBeInTheDocument()
    expect(more).toHaveTextContent('PRISCA mock')
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    expect(screen.queryByRole('heading', { name: '2023' })).not.toBeInTheDocument()
  })

  it('narrows to one subject with a chip', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const chips = screen.getByRole('group', { name: 'Subject' })
    fireEvent.click(within(chips).getByRole('button', { name: 'Mathematics' }))
    expect(screen.getByRole('status')).toHaveTextContent('3 papers · Grade 7')
    expect(within(year('2025')).queryByRole('link', { name: 'English 2025, ECZ' })).not.toBeInTheDocument()
  })

  it('offers Show all papers when a choice leaves nothing', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    openYearAndSource()
    fireEvent.click(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2023' }))
    const from = screen.getByRole('group', { name: 'Papers from' })
    fireEvent.click(within(from).getByRole('button', { name: 'PRISCA mock' }))
    expect(screen.getByText('No papers for this choice. We have 2023 and 2025.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all papers' }))
    expect(screen.getByRole('status')).toHaveTextContent('4 papers')
  })

  it('shows no Carry on for a paper only opened on this device', async () => {
    window.localStorage.setItem('zx_recent_papers', JSON.stringify(['e25']))
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.queryByRole('link', { name: /Carry on/ })).not.toBeInTheDocument()
  })

  it('carries on an exam under way, on the card and on the paper\'s row, in exam mode', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [{ paperId: 'm25', score: { percent: 40 } }],
      live: [{ paperId: 'm25', mode: 'exam', status: 'in_progress', startedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 3_600_000, answers: { a: 0, b: 1 }, score: { total: 50 } }],
      practice: [],
    }
    mount()
    const carry = await screen.findByRole('link', { name: /Carry on where you left off/ })
    expect(carry).toHaveAttribute('href', '/papers/m25?carryOn=exam')
    expect(carry).toHaveTextContent('Mathematics · ECZ 2025 · Paper 1')
    expect(carry).toHaveTextContent('Exam · 2 of 50 answered · last opened today')
    // The row: a run under way wins over an older score.
    const rowButton = within(year('2025')).getByRole('link', { name: 'Carry on: Mathematics 2025, ECZ' })
    // Carry on opens the paper first; its quiz card leads back into the run.
    expect(rowButton).toHaveAttribute('href', '/papers/m25?carryOn=exam')
    expect(rowButton.closest('li')).toHaveTextContent('2 of 50 answered')
    // Every other paper opens fresh.
    expect(action('2025', 'English 2025, ECZ')).toHaveTextContent('Open')
  })

  it('carries on a practice run in practice mode, and never one on a paper with no ready quiz', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [],
      live: [{ paperId: 'm25p', mode: 'exam', status: 'in_progress', startedAtMs: Date.now(), expiresAtMs: Date.now() + 60_000, answers: {} }],
      practice: [{ paperId: 'm23', lastQuestionN: 12, answered: { a: 0 } }],
    }
    mount()
    const carry = await screen.findByRole('link', { name: /Carry on where you left off/ })
    expect(carry).toHaveAttribute('href', '/papers/m23?carryOn=practice')
    expect(carry).toHaveTextContent('Practice · question 12')
    expect(action('2023', 'Mathematics 2023, ECZ')).toHaveAttribute('href', '/papers/m23?carryOn=practice')
    expect(card('2023', 'Mathematics 2023, ECZ')).toHaveTextContent('Question 12 of 50')
    expect(within(year('2025')).queryByRole('link', { name: /^Carry on:/ })).not.toBeInTheDocument()
  })

  it('labels each paper with the learner\'s best score, or not started', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [{ paperId: 'm25', score: { percent: 68 } }, { paperId: 'm25', score: { percent: 51 } }],
      live: [],
      practice: [],
    }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(await within(year('2025')).findByText('Best 68%')).toBeInTheDocument()
    expect(action('2025', 'Mathematics 2025, ECZ')).toHaveAccessibleName('Try again: Mathematics 2025, ECZ')
    expect(action('2025', 'Mathematics 2025, ECZ')).toHaveAttribute('href', '/papers/m25/quiz')
    // No record, no pill: the row's button already says Open.
    expect(within(card('2025', 'English 2025, ECZ')).queryByText('Not started')).not.toBeInTheDocument()
    expect(card('2025', 'English 2025, ECZ').querySelector('.zs-pp-st')).toBeNull()
    expect(mockRecord.calls).toEqual(['u1'])
  })

  it('says which papers were practised to the end, below a best score', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [{ paperId: 'm25', score: { percent: 68 } }],
      live: [],
      practice: [
        { paperId: 'm25', finished: true, answered: { a: 0 } },
        { paperId: 'e25', finished: true, answered: { a: 0, b: 1 } },
      ],
    }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(await within(year('2025')).findByText('Best 68%')).toBeInTheDocument()
    expect(card('2025', 'English 2025, ECZ')).toHaveTextContent(/practised/i)
    expect(action('2025', 'English 2025, ECZ')).toHaveTextContent('Practise again')
  })

  it('never offers a learner without premium a locked question to carry on from', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    const answered = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`q${i}`, 0]))
    mockRecord.value = {
      submitted: [],
      live: [{ paperId: 'm25', mode: 'practice', status: 'in_progress', expiresAtMs: null, answers: answered, score: { total: 50 } }],
      practice: [{ paperId: 'm25', finished: false, lastQuestionN: 30, answered }],
    }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(await within(card('2025', 'Mathematics 2025, ECZ')).findByText('Free part practised')).toBeInTheDocument()
    expect(screen.queryByText('Carry on where you left off')).not.toBeInTheDocument()
  })

  it('finds a paper by its everyday name in any order, and says so when nothing matches', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const box = screen.getByRole('searchbox', { name: 'Search papers' })
    fireEvent.change(box, { target: { value: '2023 maths' } })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 paper'))
    expect(card('2023', 'Mathematics 2023, ECZ')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'zzz' } })
    expect(await screen.findByText(/Nothing found for “zzz”/)).toBeInTheDocument()
  })

  it('makes no record read for a signed-out visitor', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(action('2025', 'English 2025, ECZ')).toHaveTextContent('Open')
    expect(mockRecord.calls).toEqual([])
  })

  it('records the opened paper in the device\'s recent list', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.click(action('2025', 'English 2025, ECZ'))
    expect(JSON.parse(window.localStorage.getItem('zx_recent_papers'))).toEqual(['e25'])
  })

  it('shows a visitor the practice this phone keeps, with a way to carry it on, and makes no read', async () => {
    window.localStorage.setItem('zedexams:anonId', 'anon-1')
    window.localStorage.setItem('zedexams:paperQuizRun:e25:anon-1:practice', JSON.stringify({
      attemptId: null, mode: 'practice', answers: { q1: 0, q2: 1, q3: 2, q4: 0 }, savedAtMs: Date.now(),
    }))
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.getAllByText(/Question 5/).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: /Carry on/ }).length).toBeGreaterThan(0)
    expect(mockRecord.calls).toEqual([])
  })

  it('a Grade 12 learner sees the Grade 7 papers until there are Grade 12 ones, and can switch', async () => {
    Object.assign(mockAuth, { currentUser: { uid: 'u12' }, userProfile: { grade: '12' }, isLearner: true })
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.getByRole('button', { name: 'Grade 7' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Grade 12' })).toBeInTheDocument()
  })

  it('"grade 12" typed while Grade 7 is showing opens the Grade 12 list', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search papers' }), { target: { value: 'grade 12' } })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Grade 12'))
  })

  it('a year there is no paper for names the years there are', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search papers' }), { target: { value: '1998' } })
    expect(await screen.findByText(/Nothing found for “1998”\. We have 2023 and 2025\./)).toBeInTheDocument()
  })

  it('gives a signed-in account that is not a learner the brand row; a visitor has the shell’s own', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(document.querySelector('header.zs-pp-brandrow')).toBeNull()
    cleanup()
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'teacher' }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(document.querySelector('header.zs-pp-brandrow')).not.toBeNull()
  })

  it('gives a learner no brand row of its own', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(document.querySelector('header.zs-pp-brandrow')).toBeNull()
  })
})

describe('PastPapersHub for a teacher: the papers without the quiz (2026-12-26)', () => {
  const asTeacher = () => {
    mockAuth.currentUser = { uid: 't1' }
    mockAuth.userProfile = { role: 'teacher' }
    mockAuth.isTeacher = true
  }
  const settled = async (heading) => {
    await screen.findByRole('heading', { name: heading })
    await act(async () => {})
  }

  it.each([['a phone', () => {}, '2025'], ['a computer', asComputer, '2025 papers']])('on %s every card opens the paper and nothing speaks of a quiz', async (_, layout, heading) => {
    layout()
    asTeacher()
    mockRecord.value = {
      submitted: [{ paperId: PAPERS[0].id, mode: 'exam', status: 'submitted', percent: 68 }], live: [], practice: [],
    }
    const { container } = mount()
    await settled(heading)
    const main = container.querySelector('main')
    expect(main.textContent).not.toMatch(/quiz|Best \d|Not started|Carry on|Try again|attempts/i)
    const links = [...main.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(links.length).toBeGreaterThan(1)
    expect(links.filter((h) => /\/quiz|\/practice|\/topics|my-papers|leaderboard/.test(h))).toEqual([])
    expect(within(main).getAllByRole('link', { name: /^Open: / }).length).toBeGreaterThan(0)
    expect(mockRecord.calls).toEqual([])
  })

  it('an admin, who is a teacher too, keeps the quiz links', async () => {
    asTeacher()
    mockAuth.isAdmin = true
    mount()
    await settled('2025')
    expect(screen.getByRole('link', { name: /Quiz by topic/ })).toHaveAttribute('href', '/topics')
    expect(screen.getByRole('link', { name: /My attempts/ })).toHaveAttribute('href', '/my-papers')
  })

  it('a learner keeps them', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mount()
    await settled('2025')
    expect(screen.getByRole('link', { name: /Quiz by topic/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /My attempts/ })).toBeInTheDocument()
  })
})

describe('PastPapersHub list on a computer (Look B)', () => {
  it('draws the papers as covers under "<year> papers", with year chips', async () => {
    asComputer()
    mount()
    const years = await screen.findAllByRole('heading', { level: 2 })
    expect(years.map((h) => h.textContent)).toEqual(['2025 papers', '2023 papers'])
    expect(document.querySelector('.zs-pp-covers')).not.toBeNull()
    expect(document.querySelector('.zs-pp-rows')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Year' })).not.toBeInTheDocument()
    const cover = card('2025', 'Mathematics 2025, ECZ')
    expect(cover).toHaveTextContent('ECZ')
    expect(cover).toHaveTextContent('50 questions')
    // Open on a cover opens the paper itself, not its quiz.
    expect(action('2025', 'Mathematics 2025, ECZ')).toHaveTextContent('Open')
    expect(action('2025', 'Mathematics 2025, ECZ')).toHaveAttribute('href', '/papers/m25')
    expect(action('2025', 'English 2025, ECZ')).toHaveAttribute('href', '/papers/e25')
    expect(within(year('2025')).queryByRole('link', { name: /^Start/ })).not.toBeInTheDocument()
    // A read-only paper is a cover too, and still offers no Start.
    expect(within(year('2025')).getByRole('link', { name: 'Read paper: Mathematics 2025, PRISCA mock' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2023' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    expect(screen.queryByRole('heading', { name: '2025 papers' })).not.toBeInTheDocument()
  })

  it('shows the best score and a run to carry on on the cover', async () => {
    asComputer()
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [{ paperId: 'e25', score: { percent: 81 } }],
      live: [],
      practice: [{ paperId: 'm23', lastQuestionN: 12, answered: { a: 0 } }],
    }
    mount()
    expect(await within(await screen.findByRole('region', { name: '2025' })).findByText('Best 81%')).toBeInTheDocument()
    expect(action('2025', 'English 2025, ECZ')).toHaveTextContent('Try again')
    expect(action('2023', 'Mathematics 2023, ECZ')).toHaveAttribute('href', '/papers/m23?carryOn=practice')
    expect(screen.getByRole('link', { name: /Carry on where you left off/ })).toBeInTheDocument()
  })
})

describe('PastPapersHub cover pictures (computer only)', () => {
  const COVER = 'https://firebasestorage.googleapis.com/v0/b/x/o/m25-cover.jpg?alt=media'
  const withCover = () => PAPERS.map((p) => (p.id === 'm25' ? { ...p, coverUrl: COVER } : p))

  it('shows the front-page picture in place of the band, with no year on it, for a signed-in learner', async () => {
    asComputer()
    mockPapers.rows = withCover()
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mount()
    await screen.findByRole('heading', { name: '2025 papers' })
    const cover = card('2025', 'Mathematics 2025, ECZ')
    const img = cover.querySelector('img.zs-pp-cover-pic')
    expect(img).not.toBeNull()
    expect(img).toHaveAttribute('src', COVER)
    expect(cover.querySelector('.zs-pp-cover-year')).toBeNull()
    // The subject is on the picture, so the card is marked for the smaller name.
    expect(cover).toHaveClass('has-pic')
    // The source badge stays; a paper with no picture keeps its band and year.
    expect(cover).toHaveTextContent('ECZ')
    const english = card('2025', 'English 2025, ECZ')
    expect(english.querySelector('img.zs-pp-cover-pic')).toBeNull()
    expect(english.querySelector('.zs-pp-cover-year')).toHaveTextContent('2025')
    expect(english).not.toHaveClass('has-pic')
  })

  it('falls back to the band if the picture will not load', async () => {
    asComputer()
    mockPapers.rows = withCover()
    mockAuth.currentUser = { uid: 'u1' }
    mount()
    await screen.findByRole('heading', { name: '2025 papers' })
    const cover = card('2025', 'Mathematics 2025, ECZ')
    fireEvent.error(cover.querySelector('img.zs-pp-cover-pic'))
    expect(cover.querySelector('img.zs-pp-cover-pic')).toBeNull()
    expect(cover.querySelector('.zs-pp-cover-year')).toHaveTextContent('2025')
  })

  it('keeps the band for a signed-out visitor, who cannot load the paper files', async () => {
    asComputer()
    mockPapers.rows = withCover()
    mount()
    await screen.findByRole('heading', { name: '2025 papers' })
    expect(card('2025', 'Mathematics 2025, ECZ').querySelector('img.zs-pp-cover-pic')).toBeNull()
  })

  it('leaves the phone list as it is', async () => {
    mockPapers.rows = withCover()
    mockAuth.currentUser = { uid: 'u1' }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(document.querySelector('img.zs-pp-cover-pic')).toBeNull()
  })
})

describe('the list is kept in the address', () => {
  it('writes each choice down, and opens the same list from it', async () => {
    const { unmount } = mount()
    await screen.findByRole('heading', { name: '2025' })
    openYearAndSource()
    fireEvent.click(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2025' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Subject' })).getByRole('button', { name: 'Mathematics' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Papers from' })).getByRole('button', { name: 'PRISCA mock' }))
    const kept = new URLSearchParams(at)
    expect([kept.get('year'), kept.get('subject'), Boolean(kept.get('from'))]).toEqual(['2025', 'mathematics', true])
    const words = screen.getByRole('status').textContent
    unmount()
    mount(`/papers${at}`)
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.getByRole('status')).toHaveTextContent(words)
    // A list opened with a year or a source chosen shows those rows open.
    expect(within(screen.getByRole('group', { name: 'Year' })).getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('group', { name: 'Subject' })).getByRole('button', { name: 'Mathematics' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps what was typed, and Show all papers clears it', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search papers' }), { target: { value: 'zzz' } })
    await waitFor(() => expect(at).toBe('?q=zzz'))
    fireEvent.click(await screen.findByRole('button', { name: 'Show all papers' }))
    expect(screen.getByRole('searchbox', { name: 'Search papers' })).toHaveValue('')
    await waitFor(() => expect(at).toBe(''))
    expect(await screen.findByText(/^4 papers/)).toBeInTheDocument()
  })

  it('reads a choice the archive does not have as "all"', async () => {
    mount('/papers?subject=cooking&from=nobody&year=abcd')
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.getByRole('status')).toHaveTextContent('4 papers')
  })
})
