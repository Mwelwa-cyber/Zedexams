/**
 * Study a topic with Set as goal. The rules are node-tested in
 * lib/studyGoalsCore.test.js; what needs a DOM is the screen's promise: a
 * topic shows the learner's own score, Take a quiz opens that topic, and Save
 * goal stores only the topic, the target and the date, then says it is saved.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: { grade: 7 } }),
}))

const saveStudyGoals = vi.fn()
let mockGoals
vi.mock('../lib/studyGoalsService', () => ({
  loadStudyGoals: () => (mockGoals instanceof Error ? Promise.reject(mockGoals) : Promise.resolve(mockGoals)),
  saveStudyGoals: (...a) => saveStudyGoals(...a),
}))
vi.mock('../../../utils/topicQuizCatalog.js', () => ({
  getTopicCatalog: () => Promise.resolve({
    grades: [{
      grade: '7',
      subjects: [{
        slug: 'mathematics',
        subject: 'Mathematics',
        topics: [
          { key: 'fractions', label: 'Fractions: dividing', count: 10, freeCount: 10 },
          { key: 'decimals', label: 'Decimals', count: 6, freeCount: 6 },
        ],
      }],
    }],
  }),
}))

let mockNotes
vi.mock('../../notes', () => ({ fetchLearnerNotes: () => Promise.resolve(mockNotes) }))

let mockDash
vi.mock('../../learnerHome', async () => {
  const { noteTermLookup } = await vi.importActual('../../learnerHome/lib/subjectProgressCore')
  return { useLearnerDashboard: () => mockDash, noteTermLookup, subjectPictureForSlug: () => null }
})

import StudyTopicPage from './StudyTopicPage'

// 19 Dec 2026 is in the holiday before Term 1 2027 (11 Jan to 9 Apr,
// mid-term break from 22 Feb).
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-19T09:00:00'))

function Where() {
  const loc = useLocation()
  return <div data-testid="where">{loc.pathname}{loc.search}</div>
}

function mount(path) {
  return render(<MemoryRouter initialEntries={[path]}><StudyTopicPage /></MemoryRouter>)
}

beforeEach(() => {
  mockGoals = []
  mockNotes = []
  saveStudyGoals.mockReset().mockResolvedValue(undefined)
  mockDash = {
    loading: false,
    error: null,
    data: {
      progress: { topicScores: [{ subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Fractions', correct: 9, total: 20 }] },
    },
  }
})

describe('StudyTopicPage', () => {
  it('without a topic, lists the subjects and topics with the learner\'s score', async () => {
    mount('/study-topic')
    expect(await screen.findByRole('button', { name: 'Mathematics' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Fractions: dividing/ }))
      .toHaveAttribute('href', '/study-topic?subject=mathematics&topic=fractions')
    expect(screen.getByRole('link', { name: /Decimals/ })).toHaveTextContent('Not tried yet')
  })

  it('puts topics under 60% first, and search only on a long list', async () => {
    mount('/study-topic')
    const firstList = await screen.findByRole('list', { name: 'Work on these first' })
    expect(within(firstList).getByRole('link')).toHaveTextContent('Fractions: dividing')
    expect(within(screen.getByRole('list', { name: 'All the other topics' })).getByRole('link')).toHaveTextContent('Decimals')
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('finds a topic by name when the list is long, and says when there is none', async () => {
    mockNotes = Array.from({ length: 12 }, (_, i) => ({
      id: `n${i}`, noteFormat: 'study', isPublished: true, grade: '7', subject: 'Integrated Science', title: `2.${i + 1} Topic ${'ABCDEFGHIJKL'[i]}`,
    }))
    mount('/study-topic?subject=integrated-science')
    const box = await screen.findByRole('searchbox', { name: 'Find a topic' })
    expect(screen.getAllByRole('link', { name: /^Topic/ })).toHaveLength(12)
    // The box is drawn a moment before the effect that empties it for a new
    // subject runs, so on a slow machine the first letters can be wiped.
    await waitFor(() => {
      fireEvent.change(box, { target: { value: 'topic c' } })
      expect(screen.getByText('1 topic found')).toBeInTheDocument()
    })
    expect(screen.getAllByRole('link', { name: /^Topic/ })).toHaveLength(1)
    fireEvent.change(box, { target: { value: 'zzz' } })
    expect(screen.getByText(/No topic with that name/)).toBeInTheDocument()
  })

  it('keeps the picked subject in the address, so Back from a topic returns to its list', async () => {
    mockNotes = [{ id: 'n1', noteFormat: 'study', isPublished: true, grade: '7', subject: 'Integrated Science', title: '2.1 Health' }]
    render(
      <MemoryRouter initialEntries={['/study-topic']}>
        <StudyTopicPage />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Integrated Science' }))
    expect(screen.getByTestId('where').textContent).toBe('/study-topic?subject=integrated-science')
    expect(screen.getByRole('link', { name: /Health/ })).toBeInTheDocument()
  })

  it('says "Not tried yet" only when the scores are really in', async () => {
    mockDash = { loading: true, error: null, data: null }
    const loading = mount('/study-topic')
    expect(await screen.findByRole('link', { name: /Decimals/ })).not.toHaveTextContent('Not tried yet')
    loading.unmount()
    mockDash = { loading: false, error: new Error('offline'), data: null }
    const failed = mount('/study-topic')
    expect(await screen.findByRole('link', { name: /Decimals/ })).toHaveTextContent('—')
    failed.unmount()
    // The page loaded, only the learner's results did not.
    mockDash = { loading: false, error: null, data: { progress: { topicScores: [], scoresFailed: true } } }
    mount('/study-topic')
    expect(await screen.findByRole('link', { name: /Decimals/ })).toHaveTextContent('—')
  })

  it('shows the topic, its score, and Take a quiz on it', async () => {
    mount('/study-topic?subject=mathematics&topic=fractions')
    expect(await screen.findByRole('heading', { name: 'Fractions: dividing' })).toBeInTheDocument()
    expect(screen.getByText('45%')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Take a quiz' }))
      .toHaveAttribute('href', '/take-quiz?subject=mathematics&topic=fractions')
  })

  it('lists the notes\' topics, and Read notes opens that topic\'s note', async () => {
    mockNotes = [
      { id: 'note-ratio', title: '4.3 Ratio and Proportion', subject: 'Mathematics', grade: '7' },
      { id: 'note-tips', title: 'How to Study & Exam Tips', subject: 'Mathematics', grade: '7' },
    ]
    render(
      <MemoryRouter initialEntries={['/study-topic']}>
        <Routes>
          <Route path="/study-topic" element={<StudyTopicPage />} />
          <Route path="/notes/:id" element={<p>Note page</p>} />
        </Routes>
      </MemoryRouter>,
    )
    const ratio = await screen.findByRole('link', { name: /Ratio and Proportion/ })
    expect(ratio).toHaveAttribute('href', '/study-topic?subject=mathematics&topic=ratio-and-proportion')
    expect(screen.queryByRole('link', { name: /How to Study/ })).toBeNull()
    fireEvent.click(ratio)
    expect(await screen.findByRole('heading', { name: 'Ratio and Proportion' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Take a quiz' }))
      .toHaveAttribute('href', '/take-quiz?subject=mathematics&topic=ratio-and-proportion')
    fireEvent.click(screen.getByRole('link', { name: 'Read notes' }))
    expect(await screen.findByText('Note page')).toBeInTheDocument()
  })

  it('names the term the topic is taught in, not the term school is in now', async () => {
    mockDash.data = { ...mockDash.data, activeTerm: { term: 3, source: 'holiday' }, calendar: { phase: 'holiday' } }
    mockNotes = [
      // Placed by the Grade 7 term plan, and by the note's own field.
      { id: 'n-num', title: '4.1 Direct Proportion', subject: 'Mathematics', grade: '7', noteFormat: 'study' },
      { id: 'n-own', title: '9.9 Extra Practice Work', subject: 'Mathematics', grade: '7', noteFormat: 'study', term: 'Term 2' },
      { id: 'n-none', title: '9.8 A Topic No Plan Has', subject: 'Mathematics', grade: '7', noteFormat: 'study' },
    ]
    const at = async (topic, name) => {
      const view = mount(`/study-topic?subject=mathematics&topic=${topic}`)
      await screen.findByRole('heading', { name })
      const text = document.body.textContent
      view.unmount()
      return text
    }
    expect(await at('direct-proportion', 'Direct Proportion')).toContain('Mathematics · Grade 7, Term 1')
    expect(await at('extra-practice-work', 'Extra Practice Work')).toContain('Grade 7, Term 2')
    const unknown = await at('a-topic-no-plan-has', 'A Topic No Plan Has')
    expect(unknown).toContain('Mathematics · Grade 7')
    expect(unknown).not.toMatch(/Term \d|holiday/)
    // A topic with quiz questions and no note.
    expect(await at('decimals', 'Decimals')).not.toMatch(/Term 3|holiday/)
  })

  it('saves a goal as the topic, target and date only, then says so', async () => {
    mount('/study-topic?subject=mathematics&topic=fractions')
    await screen.findByRole('heading', { name: 'Set as goal' })
    expect(screen.getByRole('button', { name: /In 2 weeks/ })).toHaveTextContent('2 Jan')
    expect(screen.getByRole('button', { name: /Mid-term/ })).toHaveTextContent('22 Feb')
    fireEvent.click(screen.getByRole('button', { name: /90%/ }))
    fireEvent.click(screen.getByRole('button', { name: /End of term/ }))
    expect(screen.getByText('Aim for 90% by 9 Apr. You are at 45% now.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))

    await waitFor(() => expect(saveStudyGoals).toHaveBeenCalled())
    expect(saveStudyGoals).toHaveBeenCalledWith('u1', [
      { subject: 'mathematics', topic: 'fractions', target: 90, by: '2027-04-09' },
    ])
    expect(await screen.findByText(/Goal saved\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change goal' })).toBeInTheDocument()
  })

  it('puts the goal back and says so when it cannot be saved', async () => {
    saveStudyGoals.mockRejectedValue(new Error('offline'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mount('/study-topic?subject=mathematics&topic=fractions')
    fireEvent.click(await screen.findByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t save/)
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeInTheDocument()
  })

  it('never saves over goals it could not read, and offers another try', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockGoals = new Error('offline')
    mount('/study-topic?subject=mathematics&topic=fractions')
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t load your goals/)
    expect(screen.queryByRole('button', { name: 'Save goal' })).toBeNull()
    mockGoals = [{ subject: 'mathematics', topic: 'decimals', target: 80, by: '2027-02-22' }]
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(saveStudyGoals).toHaveBeenCalled())
    expect(saveStudyGoals.mock.calls[0][1].map((g) => g.topic)).toEqual(['fractions', 'decimals'])
  })

  it('with ten goals, says so and lets one be removed', async () => {
    mockGoals = [
      { subject: 'mathematics', topic: 'decimals', target: 80, by: '2027-02-22' },
      ...Array.from({ length: 9 }, (_, i) => ({ subject: 'english', topic: `old-topic-${i}`, target: 70, by: '2026-01-01' })),
    ]
    mount('/study-topic?subject=mathematics&topic=fractions')
    expect(await screen.findByText('You have 10 goals. Remove one to add another.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save goal' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove goal: Old topic 0' }))
    expect(await screen.findByRole('button', { name: 'Save goal' })).toBeInTheDocument()
    expect(saveStudyGoals.mock.calls[0][1]).toHaveLength(9)
  })

  it('an existing goal shows as saved, and can be removed', async () => {
    mockGoals = [{ subject: 'mathematics', topic: 'fractions', target: 80, by: '2027-02-22' }]
    mount('/study-topic?subject=mathematics&topic=fractions')
    expect(await screen.findByText('Goal saved. Aim for 80% by 22 Feb. You are at 45% now.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove goal' }))
    await waitFor(() => expect(saveStudyGoals).toHaveBeenCalledWith('u1', []))
    expect(await screen.findByRole('heading', { name: 'Set as goal' })).toBeInTheDocument()
  })
})
