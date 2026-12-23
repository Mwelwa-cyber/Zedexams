/**
 * My Progress + Study Plan. The rules are unit-tested under plain node
 * (scripts/test-progress-core.mjs); what needs a DOM is the promise these
 * screens make — that every number on them is one the app actually
 * records, and that a learner with no data yet is told so rather than
 * shown a confident zero.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

// The topic-quiz catalog: empty unless a test sets it, so Practise goes to
// the next-closest material (a quiz, note or retake on the row, else the
// subject page) — never the generic quiz library.
let mockCatalog
vi.mock('../../../utils/topicQuizCatalog.js', () => ({
  getTopicCatalog: () => mockCatalog(),
}))

// Study goals: none unless a test sets them.
let mockGoals
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: { grade: 7 } }) }))
vi.mock('../lib/studyGoalsService', () => ({
  loadStudyGoals: () => Promise.resolve(mockGoals),
  saveStudyGoals: vi.fn(),
}))

let mockDash
vi.mock('../../learnerHome', async () => {
  const actual = await vi.importActual('../../learnerHome/components/LearnerPrimitives')
  const icon = await vi.importActual('../../learnerHome/components/LearnerIcon')
  const zs = await vi.importActual('../../learnerHome/lib/zStudyHomeCore')
  const sp = await vi.importActual('../../learnerHome/lib/subjectProgressCore')
  return {
    overallPercent: zs.overallPercent,
    subjectRowParts: sp.subjectRowParts,
    orderSubjectsForHome: sp.orderSubjectsForHome,
    useLearnerDashboard: () => mockDash,
    LearnerIcon: icon.default,
    subjectIconName: icon.subjectIconName,
    EmptyState: actual.EmptyState,
    ErrorState: actual.ErrorState,
    SectionSkeleton: actual.SectionSkeleton,
  }
})

import MyProgressPage from './MyProgressPage'
import StudyPlanPage from './StudyPlanPage'

const HOUR = 60 * 60 * 1000

// ── The clock is FROZEN, and it has to be frozen HERE ────────────────
//
// This suite asserts that today's checklist ticks an item from activity
// recorded TODAY, and the fixture below used `Date.now() - 2 * HOUR`. That
// is false for the first two hours of any local day: run it at 00:49 and
// "two hours ago" is yesterday, the checklist ticks nothing, and the
// assertion drops from 1 to 0. CI runs in UTC, so this put the whole repo
// in a nightly red window — every PR, not just the one that noticed.
//
// Freezing at MODULE SCOPE rather than in `beforeEach` is the load-bearing
// part: the fixture consts are evaluated when this module is imported,
// which is long before any hook runs. Freeze in a hook and the fixture
// still reads the real clock while the COMPONENT reads the fake one —
// which is worse than the bug, because the two would disagree.
//
// `toFake: ['Date']` leaves setTimeout/queueMicrotask real, so Testing
// Library's async utilities keep working; only the calendar is pinned.
// The instant is written WITHOUT a trailing Z so it is parsed as local
// time — 09:00 wherever the suite runs — which is what makes "N hours
// ago is still today" true in every timezone rather than only in UTC.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-05-14T09:00:00'))

function TopicProbe() {
  return <div>TOPIC QUIZ {window.location.pathname}</div>
}

function PathProbe({ label }) {
  const loc = useLocation()
  return <div>{label} {loc.pathname}{loc.search}</div>
}

function mount(ui, at) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/progress" element={ui} />
        <Route path="/study-plan" element={<StudyPlanPage />} />
        {/* Kept mounted so a regression back to the generic picker shows. */}
        <Route path="/quizzes" element={<div>QUIZZES ROUTE</div>} />
        <Route path="/quiz/:quizId" element={<PathProbe label="QUIZ" />} />
        <Route path="/notes/:id" element={<PathProbe label="NOTE" />} />
        <Route path="/subjects/:subjectId" element={<PathProbe label="SUBJECT" />} />
        <Route path="/topics/:grade/:subject/:topic" element={<TopicProbe />} />
        <Route path="/papers" element={<div>PAPERS ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const base = {
  activeTerm: { term: 2 },
  subjects: [
    { id: 'science', label: 'Integrated Science', percent: 62, started: true },
    { id: 'english', label: 'English', percent: 48, started: true },
  ],
  weakTopics: [
    { subject: 'english', subjectLabel: 'English', topic: 'Spelling', correct: 6, total: 10, percent: 60 },
    { subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Fractions', correct: 2, total: 10, percent: 20 },
  ],
  recentActivity: [
    { type: 'quiz_completed', completedAt: Date.now() - 2 * HOUR },
    { type: 'quiz_completed', completedAt: Date.now() - 3 * HOUR },
  ],
  streak: 12,
  learningResume: { id: 'n1', title: 'Conjunctions' },
}

beforeEach(() => {
  mockGoals = []
  mockCatalog = () => Promise.resolve({ grades: [] })
  mockDash = { loading: false, error: null, data: base, grade: '7', timetables: { active: null }, refresh: vi.fn() }
})

describe('MyProgressPage', () => {
  // The Z-Study My progress page reads `data.progress` (finished things,
  // scores, strong topics, best streak) on top of the dashboard's own data.
  const at = (iso) => new Date(iso).getTime()
  const withProgress = (extra = {}) => ({
    ...base,
    subjects: [
      { id: 'science', label: 'Integrated Science', percent: 60, started: true, done: 6, total: 10, state: 'in-progress' },
      { id: 'english', label: 'English', percent: 50, started: true, done: 5, total: 10, state: 'in-progress' },
    ],
    studyDaysThisWeek: 2,
    progress: {
      // 2026-05-14 is a Thursday. Two things on Monday, one today.
      finishedMarks: [
        { kind: 'quiz', at: at('2026-05-11T10:00:00') },
        { kind: 'note', at: at('2026-05-11T11:00:00') },
        { kind: 'paper', at: Date.now() - HOUR },
        { kind: 'quiz', at: at('2026-05-04T10:00:00') }, // last week: not counted
      ],
      scoreMarks: [
        { kind: 'quiz', at: at('2026-04-07T10:00:00'), pct: 50 },
        { kind: 'quiz', at: at('2026-05-12T10:00:00'), pct: 70 },
        { kind: 'quiz', at: at('2026-05-13T10:00:00'), pct: 80 },
        { kind: 'paper', at: at('2026-05-13T10:00:00'), pct: 40 },
      ],
      strongTopics: [{ subject: 'english', subjectLabel: 'English', topic: 'Spelling and dictation', percent: 90 }],
      bestStreak: 15,
    },
    ...extra,
  })

  it('states Overall as done of total across subjects, the same number Home shows', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    // (6 + 5) / (10 + 10)
    expect(screen.getByText('55%')).toBeInTheDocument()
    expect(screen.getByText('Grade 7 · Term 2')).toBeInTheDocument()
  })

  it('in the holiday, names and opens the term the subjects are counted for', () => {
    mockDash.data = withProgress({ activeTerm: { term: 3, source: 'holiday' }, subjectsTerm: 1 })
    mount(<MyProgressPage />, '/progress')
    expect(screen.getByText('of Term 1 topics, all subjects')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Integrated Science/ }))
    expect(screen.getByText('SUBJECT /subjects/science?term=1')).toBeInTheDocument()
  })

  it('never claims minutes, because the app records no time', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    expect(screen.queryByText(/\d+\s*h\s*\d+\s*m/i)).toBeNull()
    expect(screen.queryByText(/minutes/i)).toBeNull()
  })

  it('shows the streak, the best streak and what was finished this week', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    expect(screen.getByText('12 days')).toBeInTheDocument()
    expect(screen.getByText('Best: 15 days')).toBeInTheDocument()
    const finished = screen.getByText('Finished this week').closest('.zs-prog-tile')
    expect(within(finished).getByText('3')).toBeInTheDocument()
    expect(screen.getByText(/Studied 2 of 7 days/)).toBeInTheDocument()
    expect(screen.getByLabelText('Mon, 2 finished')).toBeInTheDocument()
    expect(screen.getByLabelText('Today, 1 finished')).toBeInTheDocument()
    expect(screen.getByLabelText('Fri, still to come')).toBeInTheDocument()
  })

  it('charts weekly average scores and switches to past papers', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    expect(screen.getByText(/Up from 50% in the week of 6 Apr/)).toBeInTheDocument()
    const chart = document.querySelector('.zs-prog-chart')
    expect(within(chart).getByText('75%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Past papers' }))
    expect(screen.getByRole('button', { name: 'Past papers' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(document.querySelector('.zs-prog-chart')).getByText('40%')).toBeInTheDocument()
    expect(screen.getByText(/This week's average is 40%/)).toBeInTheDocument()
  })

  it('draws an empty week as a gap, never 0%', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    const chart = document.querySelector('.zs-prog-chart')
    expect(within(chart).queryByText('0%')).toBeNull()
    expect(within(chart).getAllByText('–').length).toBeGreaterThan(0)
  })

  it('says so instead of printing 0% when nothing has been started', () => {
    mockDash.data = { ...base, subjects: [], weakTopics: [], recentActivity: [] }
    mount(<MyProgressPage />, '/progress')
    expect(screen.queryByText('0%')).toBeNull()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText(/Fills in as you finish topics/)).toBeInTheDocument()
    expect(screen.getByText(/Finish a quiz and your score shows here/)).toBeInTheDocument()
  })

  it('lists the weakest topics with a Practise button that opens real material', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    expect(screen.getByText('20%')).toBeInTheDocument()
    // Nothing published on Fractions: it opens the subject, never the quiz library.
    fireEvent.click(screen.getByRole('button', { name: 'Open subject: Fractions' }))
    expect(screen.queryByText('QUIZZES ROUTE')).toBeNull()
    expect(screen.getByText('SUBJECT /subjects/mathematics')).toBeInTheDocument()
  })

  it('links to the study plan only when there is something to practise', () => {
    mockDash.data = withProgress()
    const { unmount } = mount(<MyProgressPage />, '/progress')
    expect(screen.getByRole('link', { name: /See my study plan/ })).toBeInTheDocument()
    unmount()
    mockDash.data = withProgress({ weakTopics: [] })
    mount(<MyProgressPage />, '/progress')
    expect(screen.queryByRole('link', { name: /See my study plan/ })).toBeNull()
    expect(screen.getByText(/Nothing flagged yet/)).toBeInTheDocument()
  })

  it('names the topics the learner is strong in', () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    const strong = screen.getByRole('heading', { name: 'You’re strong in' }).closest('section')
    expect(within(strong).getByText('Spelling and dictation')).toBeInTheDocument()
    expect(within(strong).getByText('90%')).toBeInTheDocument()
  })

  it('with no goals yet, says where to set one', async () => {
    mockDash.data = withProgress()
    mount(<MyProgressPage />, '/progress')
    const card = screen.getByRole('heading', { name: 'My goals' }).closest('section')
    expect(await within(card).findByText(/No goals yet/)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Add a goal' })).toHaveAttribute('href', '/study-topic')
  })

  it('draws each goal from the quiz score on its topic, with the target', async () => {
    mockGoals = [{ subject: 'mathematics', topic: 'fractions', target: 80, by: '2026-06-01' }]
    mockCatalog = () => Promise.resolve({
      grades: [{ grade: '7', subjects: [{ slug: 'mathematics', subject: 'Mathematics', topics: [{ key: 'fractions', label: 'Fractions: dividing' }] }] }],
    })
    mockDash.data = {
      ...withProgress(),
      progress: {
        ...withProgress().progress,
        topicScores: [{ subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Fractions', correct: 9, total: 20 }],
      },
    }
    mount(<MyProgressPage />, '/progress')
    const card = screen.getByRole('heading', { name: 'My goals' }).closest('section')
    expect(await within(card).findByText('Fractions: dividing')).toBeInTheDocument()
    expect(within(card).getByText('45% → 80%')).toBeInTheDocument()
    expect(within(card).getByText('Mathematics · by 1 Jun')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Fractions: dividing/ }))
      .toHaveAttribute('href', '/study-topic?subject=mathematics&topic=fractions')
  })
})

describe('StudyPlanPage', () => {
  const cardsOf = () => screen.getAllByRole('listitem').filter((li) => li.className.includes('lhx-sp-topic'))

  it('lists weak topics worst-first and, with nothing on the topic, opens its subject — not the quiz library', () => {
    mount(<StudyPlanPage />, '/study-plan')
    const cards = cardsOf()
    expect(within(cards[0]).getByText('Fractions')).toBeInTheDocument()
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Open subject' }))
    // Regression: this went to the generic "Pick a subject" library.
    expect(screen.queryByText('QUIZZES ROUTE')).toBeNull()
    expect(screen.getByText('SUBJECT /subjects/mathematics')).toBeInTheDocument()
  })

  it('opens a quiz on the topic when one is published', () => {
    mockDash.data = {
      ...base,
      weakTopics: [{
        ...base.weakTopics[1],
        practice: { subjectId: 'mathematics', displayTopic: 'Fractions', quiz: { id: 'frac-q', title: 'Fractions drill' }, note: { id: 'n1', title: 'Fractions' }, retake: null },
      }],
    }
    mount(<StudyPlanPage />, '/study-plan')
    const [card] = cardsOf()
    expect(within(card).getByText('A quiz on this topic')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Practise' }))
    expect(screen.getByText('QUIZ /quiz/frac-q')).toBeInTheDocument()
  })

  it('opens the topic’s notes when there is no quiz on it', () => {
    mockDash.data = {
      ...base,
      weakTopics: [{
        subject: 'Integrated Science', subjectLabel: 'Integrated Science', topic: '5.6 Mining', correct: 2, total: 16, percent: 12,
        practice: { subjectId: 'science', displayTopic: '5.6 Mining', quiz: null, note: { id: 'n-mining', title: '5.6 Mining' }, retake: null },
      }],
    }
    mount(<StudyPlanPage />, '/study-plan')
    fireEvent.click(within(cardsOf()[0]).getByRole('button', { name: 'Read notes' }))
    expect(screen.getByText('NOTE /notes/n-mining')).toBeInTheDocument()
  })

  it('shows "General" as mixed questions and sends it back to the quiz it came from', () => {
    mockDash.data = {
      ...base,
      weakTopics: [{
        subject: 'English', subjectLabel: 'English', topic: 'General', correct: 10, total: 50, percent: 20,
        practice: { subjectId: 'english', displayTopic: 'General', untagged: true, quiz: null, note: null, retake: { id: 'eng-p1', title: 'English Paper 1' } },
      }],
    }
    mount(<StudyPlanPage />, '/study-plan')
    const [card] = cardsOf()
    expect(within(card).getByText('Mixed questions')).toBeInTheDocument()
    expect(within(card).queryByText('General')).toBeNull()
    expect(within(card).getByText('From your quiz: English Paper 1')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('QUIZ /quiz/eng-p1')).toBeInTheDocument()
  })

  it('the checklist’s Practise row goes where the top card goes', () => {
    mount(<StudyPlanPage />, '/study-plan')
    fireEvent.click(screen.getByRole('button', { name: /Practise: Fractions/ }))
    expect(screen.getByText('SUBJECT /subjects/mathematics')).toBeInTheDocument()
  })

  const fractionsCatalog = (freeCount) => ({
    grades: [{
      grade: '7',
      subjects: [{
        subject: 'Mathematics',
        slug: 'mathematics',
        topics: [{ key: 'fractions', label: 'Fractions', count: 30, freeCount, papers: 4 }],
      }],
    }],
  })

  it('sends Practise to the topic’s own quiz when the catalog has one', async () => {
    mockCatalog = () => Promise.resolve(fractionsCatalog(12))
    mount(<StudyPlanPage />, '/study-plan')
    const cards = screen.getAllByRole('listitem').filter((li) => li.className.includes('lhx-sp-topic'))
    await waitFor(() => expect(within(cards[0]).getByText(/Past-paper questions on this topic/)).toBeInTheDocument())
    // Spelling has no topic quiz, so its row says nothing about one.
    expect(within(cards[1]).queryByText(/Past-paper questions/)).toBeNull()
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Practise' }))
    expect(screen.getByText(/TOPIC QUIZ/)).toBeInTheDocument()
  })

  it('does not offer a topic quiz that is locked for this learner', async () => {
    // Two free questions is below the floor; the hub shows it "With premium".
    let resolved = false
    mockCatalog = () => Promise.resolve(fractionsCatalog(2)).then((c) => { resolved = true; return c })
    mount(<StudyPlanPage />, '/study-plan')
    await waitFor(() => expect(resolved).toBe(true))
    expect(screen.queryByText(/Past-paper questions on this topic/)).toBeNull()
    const cards = screen.getAllByRole('listitem').filter((li) => li.className.includes('lhx-sp-topic'))
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Open subject' }))
    expect(screen.getByText('SUBJECT /subjects/mathematics')).toBeInTheDocument()
  })

  it('falls back past the topic quiz when the catalog cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockCatalog = () => Promise.reject(new Error('offline'))
    mount(<StudyPlanPage />, '/study-plan')
    await waitFor(() => expect(warn).toHaveBeenCalled())
    const cards = screen.getAllByRole('listitem').filter((li) => li.className.includes('lhx-sp-topic'))
    fireEvent.click(within(cards[0]).getByRole('button', { name: 'Open subject' }))
    expect(screen.getByText('SUBJECT /subjects/mathematics')).toBeInTheDocument()
    warn.mockRestore()
  })

  it('does not read the catalog when there is nothing to practise', () => {
    const spy = vi.fn(() => Promise.resolve({ grades: [] }))
    mockCatalog = spy
    mockDash.data = { ...base, weakTopics: [], recentActivity: [] }
    mount(<StudyPlanPage />, '/study-plan')
    expect(spy).not.toHaveBeenCalled()
  })

  it('says what was counted, never a judgement', () => {
    mount(<StudyPlanPage />, '/study-plan')
    expect(screen.getByText('Mathematics · missed 8 recently')).toBeInTheDocument()
    expect(screen.queryByText(/needs work/i)).toBeNull()
  })

  it('ticks today’s checklist from recorded activity, not from a stored plan', () => {
    mockDash.data = { ...base, progress: { finishedMarks: [{ kind: 'quiz', at: Date.now() - 2 * HOUR }] } }
    mount(<StudyPlanPage />, '/study-plan')
    // A quiz was completed today; no note and no paper were.
    const done = document.querySelectorAll('.lhx-sp-check.is-done')
    expect(done).toHaveLength(1)
    expect(done[0].textContent).toMatch(/Practise: Fractions/)
  })

  it('ticks a paper as a paper, and never a note that was only opened', () => {
    mockDash.data = {
      ...base,
      // What the activity list says about the same day: a note merely opened.
      recentActivity: [{ type: 'note_viewed', completedAt: Date.now() - HOUR }],
      progress: { finishedMarks: [{ kind: 'paper', at: Date.now() - HOUR }] },
    }
    mount(<StudyPlanPage />, '/study-plan')
    const done = document.querySelectorAll('.lhx-sp-check.is-done')
    expect(done).toHaveLength(1)
    expect(done[0].textContent).toMatch(/One past-paper section/)
  })

  it('hides the countdown when no timetable is published', () => {
    mount(<StudyPlanPage />, '/study-plan')
    expect(screen.queryByText(/to go/)).toBeNull()
  })

  it('shows an honest empty plan rather than invented homework', () => {
    mockDash.data = { ...base, weakTopics: [], recentActivity: [] }
    mount(<StudyPlanPage />, '/study-plan')
    expect(screen.getByText(/Nothing to focus on yet/)).toBeInTheDocument()
  })
})
