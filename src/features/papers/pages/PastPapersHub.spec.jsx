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
 * The list: papers grouped by year, newest first, one row per subject, a row
 * opening to its papers; the source switch, the year picker and the subject
 * chips narrow it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
const mockPapers = { rows: PAPERS }
vi.mock('../../../utils/pastPapers', () => ({
  PAPER_GRADES: ['7'],
  getCachedPublishedPapers: () => null,
  loadPublishedPapers: () => Promise.resolve(mockPapers.rows),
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
const row = (y, name) => within(year(y)).getByRole('button', { name: new RegExp(name) })

const timetableLink = () => screen.queryByRole('link', { name: /ECZ exam timetable/i })

function mount() {
  render(
    <MemoryRouter initialEntries={['/papers']}>
      <PastPapersHub />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockAuth.currentUser = null
  mockAuth.userProfile = null
  mockAuth.isLearner = false
  mockPapers.rows = PAPERS
  mockRecord.value = { submitted: [], live: [], practice: [] }
  mockRecord.calls = []
  window.localStorage.clear()
})

describe('PastPapersHub exam-timetable link', () => {
  it('is hidden from a teacher, who cannot open /timetable', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'teacher' }
    mount()
    // Wait for the list itself, so absence is measured on a settled render.
    await screen.findByRole('status')
    await screen.findByRole('heading', { name: '2025' })
    expect(timetableLink()).not.toBeInTheDocument()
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

describe('PastPapersHub list', () => {
  it('groups papers by year, newest first, with the first subject open', async () => {
    mount()
    const years = await screen.findAllByRole('heading', { level: 2 })
    expect(years.map((h) => h.textContent)).toEqual(['2025', '2023'])
    expect(screen.getByRole('status')).toHaveTextContent('4 papers · Grade 7 · newest first')
    // Subjects follow the curriculum's order, so English comes first and
    // starts open; Mathematics waits for a tap.
    const english = row('2025', 'English')
    expect(english).toHaveAttribute('aria-expanded', 'true')
    expect(within(year('2025')).getByText(/^60 questions/)).toBeInTheDocument()
    const maths = row('2025', 'Mathematics')
    expect(maths).toHaveAttribute('aria-expanded', 'false')
    expect(maths).toHaveTextContent('2 papers · ECZ and PRISCA mock')
    expect(within(year('2025')).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/papers/e25'])
    expect(row('2023', 'Mathematics')).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens a closed subject row when tapped', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const maths = row('2025', 'Mathematics')
    expect(maths).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(maths)
    expect(maths).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Read only, quiz coming soon')).toBeInTheDocument()
    expect(within(year('2025')).getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/papers/e25', '/papers/m25', '/papers/m25p'])
    // Opening another row keeps the first one open.
    expect(row('2025', 'English')).toHaveAttribute('aria-expanded', 'true')
  })

  it('narrows to one source with the switch', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const from = screen.getByRole('group', { name: 'Papers from' })
    fireEvent.click(within(from).getByRole('button', { name: 'PRISCA mock' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    expect(screen.queryByRole('heading', { name: '2023' })).not.toBeInTheDocument()
  })

  it('narrows to one subject with a chip and opens its rows', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const chips = screen.getByRole('group', { name: 'Subject' })
    fireEvent.click(within(chips).getByRole('button', { name: 'English' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    expect(row('2025', 'English')).toHaveAttribute('aria-expanded', 'true')
  })

  it('offers Show all papers when a choice leaves nothing', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Year' }), { target: { value: '2023' } })
    const from = screen.getByRole('group', { name: 'Papers from' })
    fireEvent.click(within(from).getByRole('button', { name: 'PRISCA mock' }))
    expect(screen.getByText('No papers for this choice yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all papers' }))
    expect(screen.getByRole('status')).toHaveTextContent('4 papers')
  })

  it('shows Carry on for the paper last opened on this device', async () => {
    window.localStorage.setItem('zx_recent_papers', JSON.stringify(['e25']))
    mount()
    const carry = await screen.findByRole('link', { name: /Carry on/ })
    expect(carry).toHaveAttribute('href', '/papers/e25')
    expect(carry).toHaveTextContent('English · 2025 · Paper 1')
  })

  it('labels each paper with the learner\'s best score, where they are, read only or new', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [{ paperId: 'm25', score: { percent: 68 } }, { paperId: 'm25', score: { percent: 51 } }],
      live: [],
      // Eleven answered: carry on from question 12 (the list reads practice
      // and exam the same way, as the question after those answered).
      practice: [{ paperId: 'm23', lastQuestionN: 11, answered: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`q${i + 1}`, 0])) }],
    }
    mount()
    await screen.findByRole('heading', { name: '2025' })
    fireEvent.click(row('2025', 'Mathematics'))
    const links = within(year('2025')).getAllByRole('link')
    expect(await within(year('2025')).findByText('Best 68%')).toBeInTheDocument()
    expect(links.find((a) => a.getAttribute('href') === '/papers/m25p')).toHaveTextContent('Read only')
    fireEvent.click(row('2023', 'Mathematics'))
    expect(within(year('2023')).getByText('Question 12')).toBeInTheDocument()
    // English, the newest year's first subject, stays open from the start.
    expect(within(year('2025')).getAllByRole('link').find((a) => a.getAttribute('href') === '/papers/e25')).toHaveTextContent('New')
    expect(mockRecord.calls).toEqual(['u1'])
  })

  it('makes no record read for a signed-out visitor', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(within(year('2025')).getAllByText('New').length).toBeGreaterThan(0)
    expect(mockRecord.calls).toEqual([])
  })
})
