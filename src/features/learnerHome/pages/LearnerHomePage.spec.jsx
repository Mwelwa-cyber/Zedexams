/**
 * Behaviour tests for the learner home (LearnerHomePage) and its shell.
 * The view-model hook is stubbed with fixture data so these exercise the
 * render contract: the Z-Study Home's blocks (greeting card, Continue,
 * Today's plan, Study tools, Today's Quiz, My subjects), real-data-only
 * rendering (no fake values), empty states, the conditional countdown chip
 * and Today's-Quiz card, and the bottom-nav information architecture
 * (Games present, Profile absent).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

const mockAuth = {
  currentUser: { uid: 'learner-1', emailVerified: true },
  // The role is load-bearing, not decoration: the shell reads it to decide
  // which tabs this account may be offered, and a profile with no role is not
  // one LearnerOnlyRoute would have let onto this page in the first place.
  userProfile: { id: 'learner-1', role: 'learner', displayName: 'Lydia Mwansa', grade: '7', avatarCharacter: null },
  logout: vi.fn(),
  isAdmin: false,
  isTeacher: false,
}
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
// Today's Quiz card fetches its own state through the ONE daily-quiz read
// path rather than from the dashboard view-model, so the spec drives it here.
const mockDaily = { payload: null, error: null }
vi.mock('../../dailyQuiz', async () => {
  const core = await vi.importActual('../../dailyQuiz/lib/dailyQuizCore.js')
  return {
    ...core,
    getTodaysQuiz: vi.fn(async () => {
      if (mockDaily.error) throw mockDaily.error
      return mockDaily.payload
    }),
  }
})
vi.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }))

// The header chrome bar reads the app-wide notification feed and the theme.
// Both hooks throw without their provider by design, so stub them here the
// same way AuthContext is stubbed above.
const mockNotifications = { unreadCount: 3, open: false, setOpen: vi.fn() }
vi.mock('../../../contexts/NotificationContext', () => ({
  useNotifications: () => mockNotifications,
}))
vi.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'oatmeal', setTheme: vi.fn() }),
  DEFAULT_THEME: 'oatmeal',
}))

// Today's slots from My timetable come through the studyTimetable front
// door. The read is stubbed; the "today's slots" rule is the real one.
const mockTimetable = { value: { slots: [], busy: [] } }
const mockSlotTopics = { value: [] }
vi.mock('../../studyTimetable', async () => {
  const core = await vi.importActual('../../studyTimetable/lib/studyTimetableCore.js')
  // Where a slot goes is the real rule too; only the list of topics is stubbed.
  const { studyTopicLink } = await vi.importActual('../../../shared/utils/notesTopics.js')
  return {
    slotsForToday: core.slotsForToday,
    formatTime: core.formatTime,
    TIMETABLE_CHANGE_EVENT: 'zs:timetable-change',
    loadStudyTimetable: vi.fn(async () => mockTimetable.value),
    loadSlotTopics: vi.fn(async () => mockSlotTopics.value),
    slotPath: (slot, { topicSubjects = [], subjectLabel = '' } = {}) => (
      studyTopicLink(topicSubjects, { subjects: [slot.subject, subjectLabel], topic: slot.topic })
      || `/subjects/${encodeURIComponent(slot.subject)}`
    ),
  }
})

let mockDashboard
vi.mock('../hooks/useLearnerDashboard', () => ({
  default: () => mockDashboard,
}))

import LearnerHomePage from './LearnerHomePage'
import { markFirstQuizWaiting } from '../../../shared/utils/firstQuiz'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import LearnerLayout from '../components/LearnerLayout'
import { PSLE_2026 } from '../../../config/examTimetable2026'

const baseData = {
  activeTerm: { term: 2, source: 'calendar' },
  learningResume: {
    kind: 'note', id: 'n1', title: 'The Human Body — Respiratory System',
    subject: 'science', subjectLabel: 'Integrated Science', grade: '7', percent: 57, openedAt: 1,
  },
  // The shape `useLearnerDashboard` produces: the whole `summariseSubjectProgress`
  // verdict, so the row's words and its number are made from one object.
  subjects: [
    { id: 'science', label: 'Integrated Science', topicCount: 5, total: 5, done: 3, percent: 57, state: 'in-progress', started: true, measurable: true, withMaterial: 5, hasMaterial: true },
    { id: 'mathematics', label: 'Mathematics', topicCount: 6, total: 6, done: 5, percent: 82, state: 'in-progress', started: true, measurable: true, withMaterial: 6, hasMaterial: true },
  ],
  streak: 3,
  xp: 120,
  notesCount: 12,
  lessonsCount: 4,
}

function TakeQuizProbe() {
  return <div>TAKE QUIZ {useLocation().search}</div>
}

function renderHome() {
  // Rendered through the layout route, the way App.jsx mounts it — the
  // shell chrome (nav, page column) belongs to LearnerLayout now.
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route element={<LearnerLayout />}>
          <Route path="/dashboard" element={<LearnerHomePage />} />
        </Route>
        {/* Stub destinations — the v6 topbar bell/avatar NAVIGATE. */}
        <Route path="/profile" element={<div>PROFILE ROUTE</div>} />
        <Route path="/notifications" element={<div>NOTIFICATIONS ROUTE</div>} />
        <Route path="/timetable" element={<div>TIMETABLE ROUTE</div>} />
        <Route path="/take-quiz" element={<TakeQuizProbe />} />
        <Route path="/study-timetable" element={<div>MY TIMETABLE ROUTE</div>} />
        <Route path="/focus" element={<div>FOCUS ROUTE</div>} />
        <Route path="/daily" element={<div>DAILY ROUTE</div>} />
        <Route path="/daily/leaderboard" element={<div>LEADERBOARD ROUTE</div>} />
        <Route path="/school-calendar" element={<div>SCHOOL CALENDAR ROUTE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  // Default: a ready ranked quiz. Individual tests override.
  mockDaily.payload = {
    ranked: true, grade: '7', alreadyPlayed: false,
    questions: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
  }
  mockDaily.error = null
  mockTimetable.value = { slots: [], busy: [] }
  mockDashboard = {
    loading: false,
    error: null,
    data: baseData,
    grade: '7',
    learner: mockAuth.userProfile,
    timetables: { active: null, archived: [], loading: false, error: null },
    setPreferredTerm: vi.fn(),
    refresh: vi.fn(),
  }
})

describe('LearnerHomePage', () => {
  it('greets the learner by first name with the Grade · Term chip and no curriculum label', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-19T19:00:00+02:00'))
    renderHome()
    const header = screen.getByRole('banner')
    // The greeting follows the Lusaka clock: 19:00 is evening.
    expect(within(header).getByRole('heading', { level: 1 }).textContent).toBe('Good evening, Lydia')
    expect(within(header).getByText(/Grade 7\s+·\s+Term 2/)).toBeInTheDocument()
    // The old header hardcoded "CBC" — wrong for Grade 7 (frameworks:
    // ['2013']) — and the chip carries Grade · Term only.
    expect(within(header).queryByText(/CBC/)).toBeNull()
    vi.useRealTimers()
  })

  it('the greeting card shows today\'s plan, the streak and the days studied this week', () => {
    mockDashboard.data = { ...baseData, studyToday: { note: true, quiz: false, paper: false }, studyDaysThisWeek: 4 }
    renderHome()
    const card = screen.getByRole('banner')
    expect(within(card).getByText('1 of 3 done')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar', { name: /Today’s plan: 1 of 3 done/ })).toBeInTheDocument()
    expect(within(card).getByText('3 days')).toBeInTheDocument()
    expect(within(card).getByText('4 of 7 days')).toBeInTheDocument()
    expect(within(card).getByText('2 more to finish today’s plan.')).toBeInTheDocument()
  })

  it('has no Explore tiles: Papers, Notes and Games are the navigation tabs', () => {
    renderHome()
    expect(screen.queryByRole('heading', { name: 'Explore' })).toBeNull()
    const nav = screen.getByRole('navigation', { name: 'Learner navigation' })
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)
    for (const tab of ['Papers', 'Study notes', 'Educational games']) {
      expect(labels.some((l) => l.includes(tab))).toBe(true)
    }
  })

  it('Today\'s plan ticks only what was done today and sends Start to the right place', () => {
    // Saturday 19 Dec 2026, 10:00 in Lusaka: daytime lengths.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00+02:00'))
    mockDashboard.data = {
      ...baseData,
      studyToday: { note: true, quiz: false, paper: false },
      planWeakTopic: { topic: 'Tenses', displayTopic: 'Tenses', subjectLabel: 'English', untagged: false },
    }
    renderHome()
    vi.useRealTimers()
    const plan = screen.getByRole('heading', { name: 'Today’s plan' }).closest('section')
    const rows = [...plan.querySelectorAll('.zs-plan-row')]
    expect(rows).toHaveLength(3)
    expect(within(rows[0]).getByText('Done')).toBeInTheDocument()
    // Each row carries its suggested minutes; the card adds them up.
    expect(within(rows[0]).getByText('Read: The Human Body — Respiratory System · 20 min')).toBeInTheDocument()
    expect(within(rows[2]).getByText('One past-paper section · 25 min')).toBeInTheDocument()
    // The next row not done is the one a closed phone card shows.
    expect(rows[1].classList.contains('is-next')).toBe(true)
    expect(within(plan).getByText('1 of 3 done · 45 min left')).toBeInTheDocument()
    expect(plan.querySelectorAll('.zs-plan-pips i.is-on')).toHaveLength(1)
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Start: Practise: Tenses' }))
    expect(screen.getByText('TAKE QUIZ ?subject=english&topic=tenses')).toBeInTheDocument()
  })

  it('Today\'s plan is picked for the learner: why lines, the timetable slot first, shorter at night', async () => {
    // Saturday 19 Dec 2026, 19:10 in Lusaka; Maths is on the timetable at 19:30.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T19:10:00+02:00'))
    mockTimetable.value = {
      slots: [{ id: 's1', subject: 'mathematics', topic: 'Fractions', start: 1170, len: 30, days: [5] }],
      busy: [],
    }
    mockDashboard.data = {
      ...baseData,
      studyToday: { note: false, quiz: false, paper: false },
      planWeakTopic: {
        topic: 'Fractions', displayTopic: 'Fractions', subjectLabel: 'Mathematics', subjectId: 'mathematics',
        untagged: false, percent: 48, total: 12,
      },
      planStrongTopic: { topic: 'Tenses', subjectLabel: 'English', subjectId: 'english', percent: 84 },
    }
    try {
      renderHome()
      await screen.findByRole('heading', { name: 'From your timetable' })
      const plan = screen.getByRole('heading', { name: 'Today’s plan' }).closest('section')
      const rows = [...plan.querySelectorAll('.zs-plan-row')]
      expect(within(rows[0]).getByText('Practise: Fractions · 10 min')).toBeInTheDocument()
      expect(within(rows[0]).getByText('48% in your quizzes so far. Let’s bring it up! Your timetable has this subject at 19:30.')).toBeInTheDocument()
      expect(within(rows[1]).getByText('You’re 57% through it.')).toBeInTheDocument()
      expect(within(rows[2]).getByText('You’re strong in Tenses (84%), so a past-paper section is a good test.')).toBeInTheDocument()
      expect(within(plan).getByText('0 of 3 done · 35 min left')).toBeInTheDocument()
      expect(within(plan).getByText('Picked for you from what you’ve studied. It’s shorter tonight because it’s late.')).toBeInTheDocument()
      // The first row is the next one a closed phone card shows.
      expect(rows[0].classList.contains('is-next')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Today\'s plan opens and closes its full list on a phone', () => {
    renderHome()
    const toggle = screen.getByRole('button', { name: 'See all 3' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('lists today\'s timetable slots under the plan, with no tick and not counted', async () => {
    // Saturday 19 Dec 2026, 16:10 in Lusaka. Only Date is faked, so the
    // timetable read still resolves.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T16:10:00+02:00'))
    mockTimetable.value = {
      slots: [
        { id: 's1', subject: 'mathematics', topic: 'Fractions', start: 960, len: 45, days: [5] },
        { id: 's2', subject: 'english', topic: '', start: 1080, len: 30, days: [5] },
        { id: 's3', subject: 'science', topic: '', start: 600, len: 30, days: [0] },
      ],
      busy: [],
    }
    mockSlotTopics.value = [{ slug: 'mathematics', subject: 'Mathematics', topics: [{ key: 'fractions', label: 'Fractions' }] }]
    mockDashboard.data = { ...baseData, studyToday: { note: true, quiz: false, paper: false } }
    try {
      renderHome()
      const block = (await screen.findByRole('heading', { name: 'From your timetable' })).closest('.zs-plan-tt')
      const rows = [...block.querySelectorAll('.zs-plan-tt-row')]
      expect(rows).toHaveLength(2) // Monday's slot is not today's
      expect(within(rows[0]).getByText('16:00 to 16:45')).toBeInTheDocument()
      expect(rows[0].textContent).toContain('Mathematics')
      expect(within(rows[0]).getByText('Now')).toBeInTheDocument()
      expect(within(rows[1]).getByText('Next')).toBeInTheDocument()
      // A slot opens its topic; one with no topic opens its subject.
      await waitFor(() => expect(rows[0]).toHaveAttribute('href', '/study-topic?subject=mathematics&topic=fractions'))
      expect(rows[1]).toHaveAttribute('href', '/subjects/english')
      // No tick on a slot, and the plan's count and minutes are unchanged.
      expect(block.querySelector('.zs-plan-tick')).toBeNull()
      const plan = block.closest('section')
      expect(within(plan).getByText('1 of 3 done · 45 min left')).toBeInTheDocument()
      expect(block.classList.contains('is-over')).toBe(false)
      expect(within(block).getByRole('link', { name: 'Open My timetable' })).toHaveAttribute('href', '/study-timetable')
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks the timetable block over once the last slot has passed, so a closed phone card hides its heading', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T20:30:00+02:00'))
    mockTimetable.value = { slots: [{ id: 's1', subject: 'mathematics', topic: '', start: 960, len: 45, days: [5] }], busy: [] }
    try {
      renderHome()
      const block = (await screen.findByRole('heading', { name: 'From your timetable' })).closest('.zs-plan-tt')
      expect(block.classList.contains('is-over')).toBe(true)
      // Still there to read when the plan is opened.
      expect(block.querySelectorAll('.zs-plan-tt-row')).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows no timetable block when today has no slots', async () => {
    renderHome()
    await screen.findByRole('heading', { name: 'Today’s plan' })
    expect(screen.queryByRole('heading', { name: 'From your timetable' })).toBeNull()
  })

  it('Study tools open screens that exist', () => {
    renderHome()
    const tools = screen.getByRole('heading', { name: 'Study tools' }).closest('section')
    const labels = [...tools.querySelectorAll('.zs-tool-label')].map((n) => n.textContent)
    expect(labels).toEqual(['Study a topic', 'Take a quiz', 'My timetable', 'Focus room'])
    fireEvent.click(within(tools).getByRole('button', { name: 'Focus room' }))
    expect(screen.getByText('FOCUS ROUTE')).toBeInTheDocument()
  })

  it('My timetable opens the learner\'s own study timetable', () => {
    renderHome()
    const tools = screen.getByRole('heading', { name: 'Study tools' }).closest('section')
    fireEvent.click(within(tools).getByRole('button', { name: 'My timetable' }))
    expect(screen.getByText('MY TIMETABLE ROUTE')).toBeInTheDocument()
  })

  it('shows the Continue row with subject, topic, the note’s own term and progress', () => {
    mockDashboard.data = { ...baseData, learningResume: { ...baseData.learningResume, term: 1 } }
    renderHome()
    expect(screen.getByText('Continue learning')).toBeInTheDocument()
    // The full title is the card's heading, never cut to fit beside the subject.
    expect(screen.getByRole('heading', { name: 'The Human Body — Respiratory System' })).toBeInTheDocument()
    expect(screen.getByText(/Integrated Science/, { selector: '.zs-continue-subject' })).toBeInTheDocument()
    expect(screen.getByText('Term 1', { selector: '.zs-continue-sub' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue learning The Human Body/ })).toBeInTheDocument()
    // Progress is a real bar, not a number the card invented.
    const bar = screen.getByRole('progressbar', { name: /Respiratory System: 57% complete/ })
    expect(bar.firstChild.style.width).toBe('57%')
  })

  it('a plan row for the note on the Continue card does not name it again, and is not the next one', () => {
    mockDashboard.data = {
      ...baseData,
      planWeakTopic: { topic: 'Tenses', displayTopic: 'Tenses', subjectLabel: 'English', untagged: false },
    }
    renderHome()
    const plan = screen.getByRole('heading', { name: 'Today’s plan' }).closest('section')
    const rows = [...plan.querySelectorAll('.zs-plan-row')]
    expect(rows[0]).toHaveTextContent('Read the note above')
    expect(rows[0]).not.toHaveTextContent('Respiratory System')
    // Its one button still says what it opens.
    expect(within(rows[0]).getByRole('button', { name: 'Start: Read: The Human Body — Respiratory System' })).toBeInTheDocument()
    expect(rows[1].classList.contains('is-next')).toBe(true)
    // One solid button in the plan: the next row's.
    expect(plan.querySelectorAll('.lhx-btn-primary')).toHaveLength(1)
    expect(within(rows[1]).getByRole('button')).toHaveClass('lhx-btn-primary')
  })

  it('a done row keeps a way back in', () => {
    mockDashboard.data = { ...baseData, studyToday: { note: true, quiz: false, paper: false } }
    renderHome()
    expect(screen.getByRole('link', { name: 'Open again: Read: The Human Body — Respiratory System' })).toHaveAttribute('href', '/notes/n1')
  })

  it('the three numbers answer a tap: the goal opens the whole plan, the others My progress', () => {
    renderHome()
    const greeting = document.querySelector('.zs-greet')
    fireEvent.click(within(greeting).getByRole('button', { name: 'Open today’s plan' }))
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('heading', { name: 'Today’s plan' })).toHaveFocus()
    expect(within(greeting).getByRole('link', { name: 'Study streak: open My progress' })).toHaveAttribute('href', '/progress')
    expect(within(greeting).getByRole('link', { name: 'This week: open My progress' })).toHaveAttribute('href', '/progress')
  })

  it('what to do now comes first and Zedphonics last', () => {
    renderHome()
    const order = ['.zs-greet', '.zs-continue', '.zs-plan', '.lhx-daily-slim', '.zs-subjects', '.zph-home-card'].map((q) => document.querySelector(q))
    order.forEach((el) => expect(el).not.toBeNull())
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('offers the free trial under Continue, also to a learner with nothing to continue', () => {
    localStorage.clear()
    for (const learningResume of [baseData.learningResume, null]) {
      mockDashboard.data = { ...baseData, learningResume }
      const { unmount } = renderHome()
      const offer = screen.getByRole('region', { name: 'Free trial offer' })
      const card = document.querySelector('.zs-continue, .zs-continue-empty')
      expect(card.compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      unmount()
    }
  })

  it('names no term beside a note whose term is not known', () => {
    renderHome()
    // The running term is Term 2; the note does not say it is in it.
    expect(document.querySelector('.zs-continue').textContent).not.toMatch(/Term \d/)
  })

  it('shows no 0 days and no 0 of 3 while the learner’s work is loading', () => {
    mockDashboard = { ...mockDashboard, loading: true, data: null }
    renderHome()
    const greeting = document.querySelector('.zs-greet')
    expect(greeting.textContent).not.toMatch(/(?<!\d)0 days|0 of|0\/3|0\/7/)
    expect(within(greeting).getAllByLabelText('Loading')).toHaveLength(3)
    const plan = screen.getByRole('heading', { name: 'Today’s plan' }).closest('section')
    expect(plan).toHaveAttribute('aria-busy', 'true')
    expect(plan.querySelectorAll('.zs-plan-row')).toHaveLength(0)
  })

  it('shows a dash for a number that could not be read, not a zero', () => {
    mockDashboard.data = { ...baseData, streak: null, studyDaysThisWeek: null }
    renderHome()
    const greeting = document.querySelector('.zs-greet')
    expect(greeting.textContent).not.toMatch(/(?<!\d)0 days|0 of 7/)
    expect(within(greeting).getAllByLabelText('Not available')).toHaveLength(2)
  })

  it('draws no progress bar when the resume has not been started', () => {
    mockDashboard.data = { ...baseData, learningResume: { ...baseData.learningResume, percent: 0 } }
    renderHome()
    expect(screen.queryByRole('progressbar', { name: /Respiratory System/ })).toBeNull()
  })

  it('with nothing to resume, offers the next topic as START HERE — never "continue"', () => {
    mockDashboard.data = {
      ...baseData,
      learningResume: null,
      startHere: {
        kind: 'start', reason: 'first', id: 'n-cells', title: '1.1 Cells', topicName: 'Cells',
        subjectId: 'science', subjectLabel: 'Integrated Science', position: 1, total: 5,
      },
    }
    renderHome()
    expect(screen.getByText('Start here')).toBeInTheDocument()
    expect(screen.queryByText('Continue learning')).toBeNull()
    expect(screen.getByRole('heading', { name: '1.1 Cells' })).toBeInTheDocument()
    expect(screen.getByText('Term 2 · Topic 1 of 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Start learning 1.1 Cells/ })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar', { name: /Cells/ })).toBeNull()
  })

  it('in the holiday, the next topic wears its own term, not the closed one', () => {
    mockDashboard.data = {
      ...baseData,
      learningResume: null,
      startHere: {
        kind: 'start', reason: 'first', id: 'n-cells', title: '1.1 Cells', topicName: 'Cells',
        subjectId: 'science', subjectLabel: 'Integrated Science', position: 1, total: 5, term: 3,
      },
    }
    renderHome()
    expect(screen.getByText('Term 3 · Topic 1 of 5')).toBeInTheDocument()
  })

  it('labels the next topic in a subject already under way as UP NEXT', () => {
    mockDashboard.data = {
      ...baseData,
      learningResume: null,
      startHere: {
        kind: 'start', reason: 'next', id: 'n-plants', title: '1.2 Plants', topicName: 'Plants',
        subjectId: 'science', subjectLabel: 'Integrated Science', position: 2, total: 5,
      },
    }
    renderHome()
    expect(screen.getByText('Up next')).toBeInTheDocument()
  })

  it('a real resume outranks a start suggestion', () => {
    mockDashboard.data = {
      ...baseData,
      startHere: { kind: 'start', reason: 'first', id: 'x', title: 'Other', subjectLabel: 'Maths', position: 1, total: 3 },
    }
    renderHome()
    expect(screen.getByText('Continue learning')).toBeInTheDocument()
    expect(screen.queryByText('Start here')).toBeNull()
  })

  it('shows the Continue Learning empty state with no resume signal', () => {
    mockDashboard.data = { ...baseData, learningResume: null }
    renderHome()
    expect(screen.getByText('Choose a subject below to begin learning.')).toBeInTheDocument()
  })

  it('shows every subject the grade takes, even ones with nothing published', () => {
    // The list used to be filtered to subjects that already had material,
    // so a learner saw one card where the mockup shows seven, and the
    // list changed shape as content landed.
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'english', label: 'English', topicCount: 6, total: 6, done: 0, percent: null, state: 'no-material', started: false },
        { id: 'mathematics', label: 'Mathematics', topicCount: 13, total: 13, done: 5, percent: 40, state: 'in-progress', started: true, measurable: true },
        { id: 'science', label: 'Integrated Science', topicCount: 5, total: 5, done: 0, percent: null, state: 'no-material', started: false },
      ],
    }
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    for (const label of ['English', 'Mathematics', 'Integrated Science']) {
      expect(within(section).getByText(label)).toBeInTheDocument()
    }
  })

  it("shows Today's Quiz and opens the runner", async () => {
    mockDaily.payload = {
      ranked: true, grade: '7', alreadyPlayed: false,
      questions: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
    }
    renderHome()
    expect(await screen.findByText('5 questions. Ready?')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Today’s Quiz'))
    expect(screen.getByText('DAILY ROUTE')).toBeInTheDocument()
  })

  it("Today's Quiz flips to the leaderboard once it has been played", async () => {
    mockDaily.payload = {
      ranked: true, grade: '7', alreadyPlayed: true,
      questions: [{ id: 'a' }],
      result: { credited: 4, total: 5, points: 40, ranked: true },
    }
    renderHome()
    expect((await screen.findByText('4 out of 5!')).closest('.lhx-ds-say')).toHaveTextContent('4 out of 5! +40 points')
    fireEvent.click(screen.getByText('Today’s Quiz'))
    expect(screen.getByText('LEADERBOARD ROUTE')).toBeInTheDocument()
  })

  it('offers a labelled practice set when the bank is too thin to rank', async () => {
    // The ONLY honest empty state. "No quiz today" with nothing to tap is
    // what this whole feature replaced, so the card must never render it.
    mockDaily.payload = {
      ranked: false, grade: '7', alreadyPlayed: false,
      questions: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
    }
    renderHome()
    expect(await screen.findByText(/don’t count towards the board/)).toBeInTheDocument()
    expect(screen.queryByText(/No quiz today/)).toBeNull()
    fireEvent.click(screen.getByText('Practise five'))
    expect(screen.getByText('DAILY ROUTE')).toBeInTheDocument()
  })

  it('a failed read is honest, and still goes somewhere real', async () => {
    // The card used to read the daily-exam picker's output directly, so an
    // empty or unreadable day rendered "No quiz today — see the ones you've
    // done" with nothing behind it. A failed call is not evidence that there
    // is nothing to play, and it must not be reported as if it were.
    mockDaily.payload = null
    mockDaily.error = new Error('offline')
    renderHome()
    // The card retries once, 1.5 s after the first failure, before it says
    // it could not load — so the honest failure state arrives after that.
    expect(await screen.findByText(/We could not load it just now/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText(/No quiz today/)).toBeNull()
    fireEvent.click(screen.getByText('Today’s Quiz'))
    expect(screen.getByText('DAILY ROUTE')).toBeInTheDocument()
  })

  it('shows subject rows with term-scoped progress once started', () => {
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    expect(within(section).getByText('Integrated Science')).toBeInTheDocument()
    expect(within(section).getByText('82%')).toBeInTheDocument()
  })

  it('a subject nobody has opened shows no percentage and no bar', () => {
    // "0%" beside an empty bar is not a measurement — it is five subjects'
    // worth of zeroes to read past to find the one that was started.
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'english', label: 'English', topicCount: 7, total: 7, done: 0, percent: 0, state: 'not-started', started: false, measurable: true },
        { id: 'science', label: 'Integrated Science', topicCount: 3, total: 3, done: 2, percent: 82, state: 'in-progress', started: true, measurable: true },
      ],
    }
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    const englishRow = within(section).getByText('English').closest('button')
    expect(within(englishRow).queryByText('0%')).toBeNull()
    expect(englishRow.querySelector('[role="progressbar"]')).toBeNull()
    expect(within(englishRow).getByText(/Not started/)).toBeInTheDocument()
    // The started one is unaffected.
    const sciRow = within(section).getByText('Integrated Science').closest('button')
    expect(within(sciRow).getByText('82%')).toBeInTheDocument()
  })

  it('a subject with nothing published shows no percentage and says why', () => {
    // The reported bug: Home Economics read 100% with nothing published in it
    // and nothing opened, because six unrecognised free-text topic labels were
    // clamped to the catalogue size. A subject nobody has built yet is not a
    // subject the learner has finished, and it is not one they are 0% through
    // either — the row says which.
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'home-economics', label: 'Home Economics', topicCount: 6, total: 6, done: 0, percent: null, state: 'no-material', started: false, measurable: false },
      ],
    }
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    const row = within(section).getByText('Home Economics').closest('button')
    expect(within(row).getByText(/Material coming soon/)).toBeInTheDocument()
    expect(within(row).queryByText('100%')).toBeNull()
    expect(within(row).queryByText('0%')).toBeNull()
    expect(row.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('in the holiday, My subjects counts the term about to open, not the closed one', () => {
    // Owner's choice, 2026-12-20: after Term 3 closes, the cards count Term 1.
    mockDashboard.data = {
      ...baseData,
      activeTerm: { term: 3, source: 'holiday' },
      subjectsTerm: 1,
      subjects: [
        { id: 'social-studies', label: 'Social Studies', topicCount: 5, total: 5, done: 0, percent: 0, state: 'not-started', started: false, measurable: true },
      ],
    }
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    expect(section.querySelector('.zs-subjects-sum').textContent).toBe('· Term 1')
    const row = section.querySelector('.lhx-subject-row')
    expect(within(row).getByText('Term 1 · 5 topics')).toBeInTheDocument()
  })

  it('lists subjects with notes first and quietens the ones still coming', () => {
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'english', label: 'English', topicCount: 8, total: 8, done: 0, percent: 0, state: 'not-started', started: false, measurable: true },
        { id: 'mathematics', label: 'Mathematics', topicCount: 23, total: 23, done: 0, percent: null, state: 'no-material', started: false, measurable: false },
        { id: 'social-studies', label: 'Social Studies', topicCount: 5, total: 5, done: 0, percent: 0, state: 'not-started', started: false, measurable: true },
      ],
    }
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    const rows = [...section.querySelectorAll('.lhx-subject-row')]
    expect(rows.map((r) => r.querySelector('.lhx-subject-name').textContent)).toEqual(['English', 'Social Studies', 'Mathematics'])
    expect(rows[2].classList.contains('is-quiet')).toBe(true)
    expect(rows[1].classList.contains('is-quiet')).toBe(false)
    // The status and the count each sit on their own line.
    expect(within(rows[1]).getByText('Term 2 · 5 topics')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Not started').classList.contains('lhx-subject-status')).toBe(true)
    // The term beside the heading (no "% done" until something is started).
    // No tile carries a colour of its own: the picture is its only colour.
    expect(section.querySelector('.zs-subjects-sum').textContent).toBe('· Term 2')
    for (const row of rows) expect(row.style.getPropertyValue('--lhx-sub-tone')).toBe('')
    // Each pictured subject shows the owner's picture tile, not the line icon.
    expect(rows[0].querySelector('.lhx-subject-icon img').getAttribute('src')).toBe('/assets/learner/subject-tiles/english.webp')
    expect(rows[2].querySelector('.lhx-subject-icon img').getAttribute('src')).toBe('/assets/learner/subject-tiles/mathematics.webp')
  })

  it('states the share of the grade done overall once a subject is started', () => {
    renderHome()
    const section = screen.getByRole('heading', { name: 'My subjects' }).closest('section')
    // 3 of 5 science topics and 5 of 6 maths topics: 8 of 11.
    expect(section.querySelector('.zs-subjects-sum').textContent).toBe('· Term 2, 73% done')
    expect(within(section).getByRole('link', { name: 'See my progress ›' })).toHaveAttribute('href', '/progress')
  })

  it('the row states the fraction its percentage is made of', () => {
    // A percentage nobody can check is a percentage nobody should trust: the
    // count beside the subject name is the denominator, not a different list.
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'english', label: 'English', topicCount: 7, total: 7, done: 2, percent: 29, state: 'in-progress', started: true, measurable: true },
      ],
    }
    renderHome()
    const row = within(screen.getByRole('heading', { name: 'My subjects' }).closest('section'))
      .getByText('English').closest('button')
    expect(within(row).getByText(/2 of 7 topics done/)).toBeInTheDocument()
    expect(within(row).getByText('29%')).toBeInTheDocument()
  })

  it('an unreadable catalogue claims nothing either way', () => {
    // A failed read is not an empty catalogue, and must not be rendered as
    // one — nor as 0%. The row falls back to the topic count alone.
    mockDashboard.data = {
      ...baseData,
      subjects: [
        { id: 'science', label: 'Integrated Science', topicCount: 3, total: 3, done: 0, percent: null, state: 'unknown', started: false, measurable: false },
      ],
    }
    renderHome()
    const row = within(screen.getByRole('heading', { name: 'My subjects' }).closest('section'))
      .getByText('Integrated Science').closest('button')
    expect(within(row).getByText('Term 2 · 3 topics')).toBeInTheDocument()
    expect(within(row).queryByText(/coming soon/i)).toBeNull()
    expect(row.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('shows the countdown card naming the next paper when a timetable is published', () => {
    // Countdown target is the first sat paper (English, Tue 27 Oct 08:00).
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.parse('2026-09-01T10:00:00+02:00')))
    mockDashboard.timetables = { active: PSLE_2026, archived: [], loading: false, error: null }
    renderHome()
    const card = screen.getByRole('button', { name: /2026 PSLE — 56 days to go/i })
    expect(card.classList.contains('zs-exam-chip')).toBe(true)
    // It sits in the greeting card, and names the paper as well as counting
    // the days.
    expect(within(screen.getByRole('banner')).getByRole('button', { name: /56 days to go/ })).toBe(card)
    expect(within(card).getByText('2026 PSLE in 56 days')).toBeInTheDocument()
    expect(within(card).getByText(/Next paper: Tue 27 Oct · English Language/)).toBeInTheDocument()
    fireEvent.click(card)
    expect(screen.getByText('TIMETABLE ROUTE')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('names the NEXT unsat paper mid-season, not the first of the week', () => {
    // Wednesday morning: English (Tue) is behind the learner. Naming it
    // would tell them to revise for a paper they already sat.
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.parse('2026-10-28T06:00:00+02:00')))
    mockDashboard.timetables = { active: PSLE_2026, archived: [], loading: false, error: null }
    renderHome()
    expect(screen.queryByText(/English Language/)).toBeNull()
    expect(screen.getByText(/Next paper: Wed 28 Oct/)).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('after the exams, with no new timetable, shows next year\'s date as an estimate', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.parse('2026-12-17T08:00:00+02:00')))
    renderHome()
    const chip = document.querySelector('.zs-exam-chip')
    expect(chip).not.toBeNull()
    expect(within(chip).getByText('Grade 7 exams in about 313 days')).toBeInTheDocument()
    expect(within(chip).getByText('· estimate, 26 Oct 2027')).toBeInTheDocument()
    expect(chip.getAttribute('aria-label')).toMatch(/an estimate/)
    expect(screen.queryByText('The examination timetable has not been published yet.')).toBeNull()
    vi.useRealTimers()
  })

  it('renders no countdown chip for a grade with no known exam date', () => {
    const saved = mockAuth.userProfile
    mockAuth.userProfile = { ...saved, grade: '5' }
    try {
      renderHome()
      expect(document.querySelector('.zs-exam-chip')).toBeNull()
    } finally {
      mockAuth.userProfile = saved
    }
  })

  it('bottom navigation has the five tabs and no Profile', () => {
    renderHome()
    const nav = screen.getByRole('navigation', { name: 'Learner navigation' })
    const labels = Array.from(nav.querySelectorAll('.lhx-nav-inner a.lhx-nav-item')).map((a) => a.getAttribute('aria-label'))
    expect(labels).toEqual(['Home', 'Papers', 'Study notes', 'Educational games', 'My progress'])
    expect(labels).not.toContain('Profile')
    // Learn and Practice tabs are gone (locked scope); their routes stay
    // reachable elsewhere until step 5 retires them.
    expect(labels).not.toContain('Learn')
    expect(labels).not.toContain('Practice')
  })

  it('the sidebar lists the grade and three closed terms; a term opens to its subjects', () => {
    renderHome()
    const nav = screen.getByRole('navigation', { name: 'Learner navigation' })
    expect(within(nav).getByText('Grade 7')).toBeInTheDocument()
    const term1 = within(nav).getByRole('button', { name: /Term 1/ })
    for (const t of [1, 2, 3]) {
      expect(within(nav).getByRole('button', { name: new RegExp(`Term ${t}`) })).toHaveAttribute('aria-expanded', 'false')
    }
    expect(within(nav).queryByRole('list', { name: 'Term 1 subjects' })).toBeNull()
    fireEvent.click(term1)
    expect(term1).toHaveAttribute('aria-expanded', 'true')
    const list = within(nav).getByRole('list', { name: 'Term 1 subjects' })
    const maths = within(list).getByRole('link', { name: 'Mathematics' })
    expect(maths).toHaveAttribute('href', '/subjects/mathematics?term=1')
    expect(maths.querySelector('img').getAttribute('src')).toBe('/assets/learner/subject-tiles/mathematics.webp')
    // One term open at a time.
    fireEvent.click(within(nav).getByRole('button', { name: /Term 2/ }))
    expect(within(nav).queryByRole('list', { name: 'Term 1 subjects' })).toBeNull()
    expect(within(nav).getByRole('list', { name: 'Term 2 subjects' })).toBeInTheDocument()
  })

  it('marks the active bottom-navigation item with aria-current', () => {
    renderHome()
    const nav = screen.getByRole('navigation', { name: 'Learner navigation' })
    const active = nav.querySelector('a[aria-current="page"]')
    expect(active).not.toBeNull()
    expect(active.textContent).toBe('Home')
  })

  it('topbar carries the Night toggle and Alerts; the streak is in the greeting card', () => {
    renderHome()
    const header = screen.getByRole('banner')
    expect(within(header).getByRole('button', { name: /switch to night mode/i })).toBeInTheDocument()
    // One streak on the screen: the greeting card's "Study streak".
    expect(within(header).queryByLabelText('3 day streak')).toBeNull()
    expect(within(header).getByText('Study streak')).toBeInTheDocument()
    // Unread count is surfaced to assistive tech, not just as a dot.
    expect(within(header).getByRole('button', { name: 'Alerts, 3 unread' })).toBeInTheDocument()
  })

  it('the Alerts bell shows the unread number, capped at 9+, and none at zero', () => {
    const before = mockNotifications.unreadCount
    try {
      const { unmount } = renderHome()
      const bell = screen.getByRole('button', { name: 'Alerts, 3 unread' })
      expect(bell.querySelector('.lhx-pill-count')?.textContent).toBe('3')
      unmount()

      mockNotifications.unreadCount = 27
      const second = renderHome()
      const capped = screen.getByRole('button', { name: 'Alerts, 27 unread' })
      expect(capped.querySelector('.lhx-pill-count')?.textContent).toBe('9+')
      second.unmount()

      mockNotifications.unreadCount = 0
      renderHome()
      const clear = screen.getByRole('button', { name: 'Alerts' })
      expect(clear.querySelector('.lhx-pill-count')).toBeNull()
    } finally {
      mockNotifications.unreadCount = before
    }
  })

  it('the topbar avatar navigates to the Profile view (prototype-v6)', () => {
    renderHome()
    const account = screen.getByRole('button', { name: /my profile, Lydia Mwansa/i })
    expect(account).toBeInTheDocument()
    // Profile is absent from the bottom navigation by design, so the
    // avatar affordance has to live here.
    expect(account.classList.contains('lhx-avatar-btn')).toBe(true)
    fireEvent.click(account)
    expect(screen.getByText('PROFILE ROUTE')).toBeInTheDocument()
  })

  it('the topbar bell navigates to the Notifications view (prototype-v6)', () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Alerts, 3 unread' }))
    expect(screen.getByText('NOTIFICATIONS ROUTE')).toBeInTheDocument()
  })

  it('says when Home is the saved copy, and makes no streak promise from it', () => {
    mockDashboard.data = { ...mockDashboard.data, streak: 3, streakAtRisk: true }
    mockDashboard.saved = 'kept'
    renderHome()
    expect(screen.getByText(/Showing your saved copy/)).toBeInTheDocument()
    expect(screen.queryByTestId('streak-save-note')).not.toBeInTheDocument()
  })

  it('shows a retryable error state when the dashboard load fails', () => {
    mockDashboard.error = new Error('boom')
    mockDashboard.data = null
    renderHome()
    expect(screen.getByText(/couldn’t load your dashboard/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})

describe('the Grade · Term chip', () => {
  // The chip is the doorway to the School Calendar, and the one place on
  // Home that states where the school year has actually got to. The bug it
  // was built for: on 20 August 2026 — three weeks into a month-long
  // holiday — it read "Grade 7 · Term 1".
  const HOLIDAY = new Date('2026-08-20T09:00:00')

  it('states the holiday and the countdown, not a bare term', () => {
    mockDashboard = {
      loading: false, error: null, timetables: { loading: false, timetables: [] }, refresh: vi.fn(),
      data: {
        ...baseData,
        activeTerm: { term: 2, source: 'holiday' },
        calendar: resolveLearnerCalendar(HOLIDAY),
      },
    }
    renderHome()
    const chip = screen.getByRole('button', { name: /open the school calendar/i })
    expect(chip).toHaveTextContent('Grade 7')
    expect(chip).toHaveTextContent('Holiday · Term 3 in 18 days')
    expect(chip).not.toHaveTextContent('Term 1')
  })

  it('opens the School Calendar when tapped', () => {
    mockDashboard = {
      loading: false, error: null, timetables: { loading: false, timetables: [] }, refresh: vi.fn(),
      data: { ...baseData, calendar: resolveLearnerCalendar(HOLIDAY) },
    }
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: /open the school calendar/i }))
    expect(screen.getByText('SCHOOL CALENDAR ROUTE')).toBeInTheDocument()
  })

  it('falls back to the term the app is scoped to when the calendar cannot answer', () => {
    // A date past the end of the calendar data. The chip must not empty out
    // to a bare grade — the app is still scoped to a term and can say which.
    mockDashboard = {
      loading: false, error: null, timetables: { loading: false, timetables: [] }, refresh: vi.fn(),
      data: { ...baseData, calendar: resolveLearnerCalendar(new Date('2031-03-01T09:00:00')) },
    }
    renderHome()
    const chip = screen.getByRole('button', { name: /open the school calendar/i })
    expect(chip).toHaveTextContent('Grade 7')
    expect(chip).toHaveTextContent('Term 2')
  })
})

describe('LearnerHomePage — holiday revision', () => {
  const plan = {
    term: 3, nextTerm: 1, daysUntilOpen: 29, done: 4, total: 9, allDone: false,
    items: [
      { kind: 'weak', title: 'Tenses', subjectLabel: 'English', subjectId: 'english', percent: 42, term: 1, to: '/take-quiz?subject=english&topic=tenses' },
      { kind: 'finish', title: 'Ratio', subjectLabel: 'Mathematics', subjectId: 'mathematics', term: 3, to: '/notes/n2' },
    ],
  }
  const renderWith = (data) => {
    mockDashboard = { ...mockDashboard, data }
    return render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<LearnerHomePage />} />
          <Route path="/take-quiz" element={<TakeQuizProbe />} />
          <Route path="/notes/:id" element={<div>NOTE ROUTE</div>} />
          <Route path="/papers" element={<div>PAPERS ROUTE</div>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('is absent in term time', () => {
    renderWith({ ...baseData, holidayRevision: null })
    expect(screen.queryByTestId('holiday-revision')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Holiday revision' })).toBeNull()
  })

  it('lists what to go back over, with when school opens, above My subjects', () => {
    renderWith({ ...baseData, holidayRevision: plan })
    const card = screen.getByTestId('holiday-revision')
    expect(within(card).getByText('Term 1 opens in 29 days · 4 of 9 Term 3 topics done')).toBeInTheDocument()
    const weak = within(card).getByRole('button', { name: /Tenses/ })
    expect(weak).toHaveTextContent('Practise · English')
    expect(weak).toHaveTextContent('42%, nearly halfway')
    expect(weak.querySelector('.lhx-fill').style.width).toBe('42%')
    expect(weak.querySelector('img')).toHaveAttribute('src', '/assets/learner/subject-tiles/english.webp')
    const unfinished = within(card).getByRole('button', { name: /Ratio/ })
    expect(unfinished).toHaveTextContent('Finish · Mathematics')
    expect(unfinished).toHaveTextContent('Started, not finished')
    expect(unfinished.querySelector('.lhx-fill')).toBeNull()
    // The terms are named once, at the top, and no row claims one.
    expect(within(card).getByRole('list')).not.toHaveTextContent(/Term \d/)
    const subjects = screen.getByRole('heading', { name: 'My subjects' })
    expect(card.compareDocumentPosition(subjects) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('a weak topic opens a quiz on it and a note item opens the note', () => {
    const first = renderWith({ ...baseData, holidayRevision: plan })
    fireEvent.click(screen.getByRole('button', { name: /Tenses/ }))
    expect(screen.getByText('TAKE QUIZ ?subject=english&topic=tenses')).toBeInTheDocument()
    first.unmount()
    renderWith({ ...baseData, holidayRevision: plan })
    fireEvent.click(screen.getByRole('button', { name: /Ratio/ }))
    expect(screen.getByText('NOTE ROUTE')).toBeInTheDocument()
  })

  it('with every topic done it says so and offers past papers', () => {
    renderWith({ ...baseData, holidayRevision: { ...plan, done: 9, allDone: true, items: [] } })
    const card = screen.getByTestId('holiday-revision')
    expect(within(card).getByText(/finished every Term 3 topic/)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Open past papers' }))
    expect(screen.getByText('PAPERS ROUTE')).toBeInTheDocument()
  })
})

describe('a first quiz still waiting', () => {
  const profile = mockAuth.userProfile
  const above = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
  const quiz = async () => (await screen.findByText('2 of 5 answered · tap to finish')).closest('button')
  const plan = () => document.getElementById('zs-plan-title')
  const at = (days) => {
    mockAuth.userProfile = { ...profile, createdAt: new Date(Date.now() - days * 864e5) }
    const questions = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
    mockDaily.payload = {
      ranked: true, alreadyPlayed: true, questions,
      result: { perQuestion: [{ questionId: 'a', correct: true }, { questionId: 'b', correct: false }] },
    }
  }

  beforeEach(() => { localStorage.clear(); mockDashboard = { loading: false, error: null, data: baseData } })
  afterEach(() => { mockAuth.userProfile = profile; localStorage.clear() })

  it('sits at the top of Home, once, for a new account', async () => {
    at(1)
    markFirstQuizWaiting('learner-1')
    renderHome()
    expect(above(await quiz(), plan())).toBe(true)
    expect(screen.getAllByText('Today’s Quiz')).toHaveLength(1)
  })

  it('stays in its usual place for everybody else, and once the account is not new', async () => {
    at(1)
    const { unmount } = renderHome()
    expect(above(plan(), await quiz())).toBe(true)
    unmount()
    at(30)
    markFirstQuizWaiting('learner-1')
    renderHome()
    expect(above(plan(), await quiz())).toBe(true)
  })
})
