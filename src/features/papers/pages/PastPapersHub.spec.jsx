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
 * opening to its papers (or, with one paper, opening that paper); the source
 * switch, the year picker and the subject chips narrow it. Carry on offers
 * only a run the learner can continue.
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
const link = (y, name) => within(year(y)).getByRole('link', { name: new RegExp(name) })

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
  it('groups papers by year, newest first; a one-paper subject opens its paper directly', async () => {
    mount()
    const years = await screen.findAllByRole('heading', { level: 2 })
    expect(years.map((h) => h.textContent)).toEqual(['2025', '2023'])
    expect(screen.getByRole('status')).toHaveTextContent('4 papers · Grade 7 · newest first')
    // English has one paper in 2025: its row is the paper, with no expand step.
    const english = link('2025', 'English')
    expect(english).toHaveAttribute('href', '/papers/e25')
    expect(english).not.toHaveAttribute('aria-expanded')
    expect(english).toHaveTextContent('ECZ')
    expect(english).toHaveTextContent('2025 · Paper 1 · 60 questions')
    // Mathematics has two: it expands, and as the newest year's first subject
    // with more than one paper it starts open.
    const maths = row('2025', 'Mathematics')
    expect(maths).toHaveAttribute('aria-expanded', 'true')
    expect(maths).toHaveTextContent('2 papers · ECZ and PRISCA mock')
    expect(within(year('2025')).getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/papers/e25', '/papers/m25', '/papers/m25p'])
    expect(link('2023', 'Mathematics')).toHaveAttribute('href', '/papers/m23')
  })

  it('names paper rows by source and year, never a bare "Paper"', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const m25 = within(year('2025')).getAllByRole('link').find((a) => a.getAttribute('href') === '/papers/m25')
    expect(m25).toHaveTextContent('ECZ2025 · Paper 1')
    const m25p = within(year('2025')).getAllByRole('link').find((a) => a.getAttribute('href') === '/papers/m25p')
    expect(m25p).toHaveTextContent('PRISCA mock2025 · Paper 1')
  })

  it('says read only once on a paper with no ready quiz', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const m25p = within(year('2025')).getAllByRole('link').find((a) => a.getAttribute('href') === '/papers/m25p')
    expect(within(m25p).getByText('Read only, quiz coming soon')).toBeInTheDocument()
    expect(within(m25p).queryByText('Read only')).not.toBeInTheDocument()
  })

  it('lists a paper whose quiz is switched off as read only, not New', async () => {
    // The index publishes an off quiz as pending (functions/pastPapersIndexHelpers.js).
    mockPapers.rows = [
      { id: 'ss18', grade: '7', subject: 'social-studies', year: 2018, source: 'ecz', quizId: null, quizStatus: 'pending', quizOff: true, durationMinutes: 60 },
    ]
    mount()
    const ss = await screen.findByRole('link', { name: /Social Studies/ })
    expect(ss).toHaveTextContent('Read only, quiz coming soon')
    expect(within(ss).queryByText('New')).not.toBeInTheDocument()
  })

  it('shows the paper\'s own time, and "about" when the paper does not state one', async () => {
    mockPapers.rows = [
      { id: 'ss18', grade: '7', subject: 'social-studies', year: 2018, source: 'ecz', quizId: 'q', quizStatus: 'attached', durationMinutes: 60 },
      { id: 'ss17', grade: '7', subject: 'social-studies', year: 2017, source: 'ecz', quizId: 'q2', quizStatus: 'attached' },
    ]
    mount()
    await screen.findByRole('heading', { name: '2018' })
    expect(link('2018', 'Social Studies')).toHaveTextContent('2018 · 60 min')
    expect(link('2018', 'Social Studies')).not.toHaveTextContent('75')
    expect(link('2017', 'Social Studies')).toHaveTextContent('2017 · about 75 min')
  })

  it('closes the open subject row when tapped, and opens it again', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const maths = row('2025', 'Mathematics')
    fireEvent.click(maths)
    expect(maths).toHaveAttribute('aria-expanded', 'false')
    expect(within(year('2025')).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/papers/e25'])
    fireEvent.click(maths)
    expect(maths).toHaveAttribute('aria-expanded', 'true')
  })

  it('narrows to one source with the switch', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const from = screen.getByRole('group', { name: 'Papers from' })
    fireEvent.click(within(from).getByRole('button', { name: 'PRISCA mock' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 paper · Grade 7')
    expect(screen.queryByRole('heading', { name: '2023' })).not.toBeInTheDocument()
  })

  it('narrows to one subject with a chip, opens its rows, and a tapped row still closes', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    const chips = screen.getByRole('group', { name: 'Subject' })
    fireEvent.click(within(chips).getByRole('button', { name: 'Mathematics' }))
    expect(screen.getByRole('status')).toHaveTextContent('3 papers · Grade 7')
    const maths = row('2025', 'Mathematics')
    expect(maths).toHaveAttribute('aria-expanded', 'true')
    // The bug: with a filter on, a row could never close.
    fireEvent.click(maths)
    expect(maths).toHaveAttribute('aria-expanded', 'false')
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

  it('shows no Carry on for a paper only opened on this device', async () => {
    window.localStorage.setItem('zx_recent_papers', JSON.stringify(['e25']))
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(screen.queryByRole('link', { name: /Carry on/ })).not.toBeInTheDocument()
  })

  it('carries on an exam under way, opening the quiz in exam mode', async () => {
    mockAuth.currentUser = { uid: 'u1' }
    mockAuth.userProfile = { role: 'learner', grade: '7' }
    mockAuth.isLearner = true
    mockRecord.value = {
      submitted: [],
      live: [{ paperId: 'm25', mode: 'exam', status: 'in_progress', startedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 3_600_000, answers: { a: 0, b: 1 }, score: { total: 50 } }],
      practice: [],
    }
    mount()
    const carry = await screen.findByRole('link', { name: /Carry on/ })
    expect(carry).toHaveAttribute('href', '/papers/m25/quiz?mode=exam')
    expect(carry).toHaveTextContent('Mathematics · ECZ 2025 · Paper 1')
    expect(carry).toHaveTextContent('Exam · question 3 of 50')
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
    const carry = await screen.findByRole('link', { name: /Carry on/ })
    expect(carry).toHaveAttribute('href', '/papers/m23/quiz?mode=practice')
    expect(carry).toHaveTextContent('Practice · question 12')
  })

  it('labels each paper with the learner\'s best score, where they are, or new', async () => {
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
    expect(await within(year('2025')).findByText('Best 68%')).toBeInTheDocument()
    expect(within(link('2023', 'Mathematics')).getByText('Question 12')).toBeInTheDocument()
    expect(within(link('2025', 'English')).getByText('New')).toBeInTheDocument()
    expect(mockRecord.calls).toEqual(['u1'])
  })

  it('makes no record read for a signed-out visitor', async () => {
    mount()
    await screen.findByRole('heading', { name: '2025' })
    expect(within(year('2025')).getAllByText('New').length).toBeGreaterThan(0)
    expect(mockRecord.calls).toEqual([])
  })

  it('gives a signed-out visitor the brand row, which the CSS keeps to phones', async () => {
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
