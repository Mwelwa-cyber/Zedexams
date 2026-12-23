/**
 * The Z-Study Take a quiz screen. Its rules are node-tested in
 * takeQuizCore.test.js; what needs a DOM is the flow the mockup draws:
 * subject → topic (with the learner's score) → length → Start, an answer that
 * locks with Z saying whether it was right and naming the right answer, Next
 * only forward, and the results with what to look at again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getTopicCatalog = vi.fn()
const getTopicIndex = vi.fn()
const loadTopicQuestions = vi.fn()
const fetchLearnerNotes = vi.fn()
const loadMixedQuestions = vi.fn()
const saveResult = vi.fn()
const loadPracticeQuestions = vi.fn()
// One object for the whole run, as the real hook returns.
const firestoreApi = { saveResult: (...a) => saveResult(...a), getQuizzes: vi.fn() }
let mockUser = null

vi.mock('../topics/topicQuizService', () => ({
  getTopicCatalog: (...a) => getTopicCatalog(...a),
  getTopicIndex: (...a) => getTopicIndex(...a),
  loadTopicQuestions: (...a) => loadTopicQuestions(...a),
}))
vi.mock('../../notes', () => ({ fetchLearnerNotes: (...a) => fetchLearnerNotes(...a) }))
vi.mock('./mixedQuestionsService', () => ({
  loadMixedQuestions: (...a) => loadMixedQuestions(...a),
  loadPracticeQuestions: (...a) => loadPracticeQuestions(...a),
  paperSubjectSlug: (s) => String(s || '').toLowerCase().replace(/ /g, '-'),
}))
vi.mock('../../../hooks/useLearnerFirestore', () => ({
  useLearnerFirestore: () => firestoreApi,
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser, userProfile: { grade: 7, displayName: 'Chanda Phiri' } }),
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../shared/components/quizReaction/QuizReaction', () => ({ default: () => null }))
vi.mock('../../questionReports', () => ({ ReportMistakeButton: () => null }))

let mockDash
vi.mock('../../learnerHome', () => ({
  useLearnerDashboard: () => mockDash,
  subjectPictureForSlug: () => null,
}))

import TakeQuizPage from './TakeQuizPage'

const catalog = {
  grades: [{
    grade: '7',
    subjects: [
      {
        slug: 'mathematics',
        subject: 'Mathematics',
        topics: [
          { key: 'fractions', label: 'Fractions', count: 12, freeCount: 12, papers: 3 },
          { key: 'decimals', label: 'Decimals', count: 6, freeCount: 6, papers: 2 },
        ],
      },
      {
        slug: 'english',
        subject: 'English',
        topics: [{ key: 'verbs', label: 'Verbs', count: 5, freeCount: 5, papers: 1 }],
      },
    ],
  }],
}

const refs = Array.from({ length: 12 }, (_, i) => ({ quizId: 'qa', id: `q${i + 1}`, n: i + 1, free: true }))

function question(n) {
  return {
    id: `qa~q${n}`,
    type: 'mcq',
    text: `What is question ${n}?`,
    options: ['Two', 'Three', 'Four', 'Five'],
    correctAnswer: 1,
  }
}

function mount(path = '/take-quiz') {
  return render(<MemoryRouter initialEntries={[path]}><TakeQuizPage /></MemoryRouter>)
}

beforeEach(() => {
  getTopicCatalog.mockReset().mockResolvedValue(catalog)
  getTopicIndex.mockReset().mockResolvedValue({ topics: [{ key: 'fractions', label: 'Fractions', refs }] })
  // Numbered by position, so the test knows which question it is on.
  loadTopicQuestions.mockReset().mockImplementation(async (picked) => picked.map((r, i) => question(i + 1)))
  fetchLearnerNotes.mockReset().mockResolvedValue([])
  loadMixedQuestions.mockReset().mockImplementation(async ({ count }) => Array.from({ length: count }, (_, i) => question(i + 1)))
  saveResult.mockReset().mockResolvedValue('r1')
  loadPracticeQuestions.mockReset().mockImplementation(async ({ count }) => Array.from({ length: count }, (_, i) => question(i + 1)))
  firestoreApi.getQuizzes.mockReset().mockResolvedValue([])
  mockUser = null
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  mockDash = {
    loading: false,
    error: null,
    data: {
      progress: {
        topicScores: [{ subject: 'mathematics', subjectLabel: 'Mathematics', topic: 'Fractions', correct: 9, total: 20, percent: 45 }],
      },
      weakTopics: [{ subject: 'english', subjectLabel: 'English', topic: 'Verbs', percent: 40 }],
    },
  }
})

describe('TakeQuizPage', () => {
  it('lists the grade\'s subjects and the topics with the learner\'s own score', async () => {
    mount()
    expect(await screen.findByRole('button', { name: 'Mathematics' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument()
    // The first subject opens once the topics are read.
    const fractions = await screen.findByRole('button', { name: /Fractions/ })
    expect(within(fractions).getByText('45%')).toBeInTheDocument()
    expect(within(fractions).getByText('Needs work')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Decimals/ })).getByText('Not tried yet')).toBeInTheDocument()
    // Nothing starts until a topic is picked.
    expect(screen.getByRole('button', { name: 'Start quiz' })).toBeDisabled()
    // The quiz library stays one tap away.
    expect(screen.getByRole('link', { name: /All quizzes/ })).toHaveAttribute('href', '/quizzes/all')
  })

  it('offers only the lengths a topic can fill', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Decimals/ }))
    expect(screen.getByRole('button', { name: /^5/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^10/ })).toBeDisabled()
    expect(screen.getByText('5 questions on Decimals · about 6 min')).toBeInTheDocument()
  })

  it('runs the quiz: an answer locks, Z names the right answer, then the score', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: /^5/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))

    await waitFor(() => expect(loadTopicQuestions).toHaveBeenCalled())
    expect(loadTopicQuestions.mock.calls[0][0]).toHaveLength(5)
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    expect(screen.getByText('What is question 1?')).toBeInTheDocument()

    // A pick that is not right: Z says so kindly and names the right answer.
    fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
    expect(screen.getByText('Good try!')).toBeInTheDocument()
    expect(screen.getByText('You picked A, Two.')).toBeInTheDocument()
    // The right answer is named once, on its own green line.
    expect(screen.getAllByText('Right answer')).toHaveLength(1)
    expect(screen.getByText('B, Three')).toBeInTheDocument()
    // Locked: no second pick, and no way back.
    expect(screen.getByRole('button', { name: /^B\. Three/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^(Previous|Back)$/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    for (let n = 2; n <= 5; n += 1) {
      expect(screen.getByText(`Question ${n} of 5`)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /^B\. Three/ }))
      expect(screen.getByText('Nice one!')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
    }

    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(screen.getByText('Good work, Chanda!')).toBeInTheDocument()
    expect(screen.getByText('4 right')).toBeInTheDocument()
    expect(screen.getByText('1 to look at again')).toBeInTheDocument()
    expect(screen.getByText('What is question 1?')).toBeInTheDocument()
    // A weak topic with a quiz is offered to practise.
    expect(screen.getByRole('link', { name: /Practise/ })).toHaveAttribute('href', '/take-quiz?subject=english&topic=verbs')

    fireEvent.click(screen.getByRole('button', { name: 'Try another quiz' }))
    expect(screen.getByText('1. Pick a subject')).toBeInTheDocument()
  })

  it('opens on the subject and topic a link names', async () => {
    mount('/take-quiz?subject=english&topic=verbs')
    const verbs = await screen.findByRole('button', { name: /Verbs/ })
    expect(verbs).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('lists the notes\' topics, and runs mixed questions on one with none tagged', async () => {
    mockUser = { uid: 'u1' }
    fetchLearnerNotes.mockResolvedValue([
      { id: 'n-ratio', title: '4.3 Ratio and Proportion', subject: 'Mathematics', grade: '7' },
      { id: 'n-frac', title: '2.1 Fractions', subject: 'Mathematics', grade: '7' },
      { id: 'n-tips', title: 'How to Study & Exam Tips', subject: 'Mathematics', grade: '7' },
    ])
    mount()
    expect(fetchLearnerNotes).toHaveBeenCalledWith({ grade: '7' })
    fireEvent.click(await screen.findByRole('button', { name: /Ratio and Proportion/ }))
    // Not a topic: study tips are left off the list.
    expect(screen.queryByRole('button', { name: /How to Study/ })).toBeNull()
    expect(await screen.findByText(/Mixed questions from Mathematics past papers/)).toBeInTheDocument()
    expect(screen.queryByText(/being added/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^5/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    await waitFor(() => expect(loadMixedQuestions).toHaveBeenCalled())
    expect(loadMixedQuestions.mock.calls[0][0]).toMatchObject({ grade: '7', slug: 'mathematics', count: 5 })
    expect(getTopicIndex).not.toHaveBeenCalled()
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    // The line stays over the questions, so the learner knows what they are.
    expect(screen.getByText(/Mixed questions from Mathematics past papers/)).toBeInTheDocument()
    for (let n = 1; n <= 5; n += 1) {
      fireEvent.click(screen.getByRole('button', { name: /^B\. Three/ }))
      fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
    }
    await waitFor(() => expect(saveResult).toHaveBeenCalledTimes(1))
    // The result does not call it a score on the topic, and offers the note.
    expect(screen.getByText('5 of 5 · Mixed questions from Mathematics')).toBeInTheDocument()
    expect(screen.getByText(/not your score for Ratio and Proportion/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Read the note on Ratio/ })).toHaveAttribute('href', '/notes/n-ratio')
    // A mixed run counts for the streak and the week, but not for the topic.
    expect(saveResult.mock.calls[0][0]).toMatchObject({ userId: 'u1', quizType: 'topic_quiz', score: 5, totalMarks: 5, topicScores: {} })
  })

  it('a topic run saves its marks under the topic', async () => {
    mockUser = { uid: 'u1' }
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: /^5/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    for (let n = 1; n <= 5; n += 1) {
      fireEvent.click(screen.getByRole('button', { name: /^B\. Three/ }))
      fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
    }
    await waitFor(() => expect(saveResult).toHaveBeenCalledTimes(1))
    expect(saveResult.mock.calls[0][0]).toMatchObject({
      subject: 'Mathematics',
      percentage: 100,
      topicScores: { Fractions: { correct: 5, total: 5 } },
    })
  })

  describe('a topic with its own practice quiz', () => {
    beforeEach(() => {
      mockUser = { uid: 'u1' }
      fetchLearnerNotes.mockResolvedValue([{ id: 'n-ratio', title: '4.3 Ratio', subject: 'Mathematics', grade: '7' }])
      firestoreApi.getQuizzes.mockResolvedValue([
        { id: 'pq', title: '4.3 Ratio — Practice Quiz', subject: 'Mathematics', questionCount: 10, isDemo: true },
      ])
    })
    const startFive = async () => {
      mount('/take-quiz?subject=mathematics&topic=ratio')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Start quiz' })).toBeEnabled())
      fireEvent.click(screen.getByRole('button', { name: /^5/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
      await screen.findByText('Question 1 of 5')
    }

    it('asks that quiz\'s questions and files the score under the topic', async () => {
      await startFive()
      expect(loadPracticeQuestions).toHaveBeenCalledWith({ quizId: 'pq', count: 5 })
      expect(loadMixedQuestions).not.toHaveBeenCalled()
      expect(screen.queryByText(/Mixed questions/)).toBeNull()
      for (let n = 1; n <= 5; n += 1) {
        fireEvent.click(screen.getByRole('button', { name: /^B\. Three/ }))
        fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
      }
      await waitFor(() => expect(saveResult).toHaveBeenCalledTimes(1))
      expect(saveResult.mock.calls[0][0]).toMatchObject({ topicScores: { Ratio: { correct: 5, total: 5 } } })
      // Back on the list, the topic shows the score just earned.
      fireEvent.click(screen.getByRole('button', { name: 'Try another quiz' }))
      expect(within(screen.getByRole('button', { name: /^Ratio/ })).getByText('100%')).toBeInTheDocument()
    })

    it('falls back to mixed questions when that quiz cannot be opened, and says so', async () => {
      loadPracticeQuestions.mockRejectedValue(new Error('permission-denied'))
      await startFive()
      expect(loadMixedQuestions).toHaveBeenCalled()
      expect(screen.getByText(/Mixed questions from Mathematics past papers/)).toBeInTheDocument()
    })
  })

  it('puts weak topics first and keeps a long list short', async () => {
    fetchLearnerNotes.mockResolvedValue(Array.from({ length: 12 }, (_, i) => (
      { id: `n${i}`, title: `4.${i + 1} Topic ${String.fromCharCode(65 + i)}`, subject: 'Mathematics', grade: '7' }
    )))
    mount()
    expect(await screen.findByText('Work on these first')).toBeInTheDocument()
    const topics = () => screen.getAllByRole('button', { name: /Fractions|Topic [A-L]|Decimals/ })
    expect(topics()[0]).toHaveTextContent('Fractions')
    expect(topics()).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 14 topics' }))
    expect(topics()).toHaveLength(14)
  })

  it('does not say "Not tried yet" before the scores are in', async () => {
    mockDash = { loading: true, error: null, data: null }
    mount()
    const decimals = await screen.findByRole('button', { name: /Decimals/ })
    expect(decimals).not.toHaveTextContent('Not tried yet')
  })

  it('shows a dash when the scores could not be read', async () => {
    mockDash = { loading: false, error: new Error('offline'), data: null }
    mount()
    expect(await screen.findByRole('button', { name: /Decimals/ })).toHaveTextContent('—')
  })

  it('shows a dash when the page loaded but the results did not', async () => {
    mockDash = { loading: false, error: null, data: { progress: { topicScores: [], scoresFailed: true } } }
    mount()
    const decimals = await screen.findByRole('button', { name: /Decimals/ })
    expect(decimals).toHaveTextContent('—')
    expect(decimals).not.toHaveTextContent('Not tried yet')
  })

  it('says so when the quizzes cannot be read', async () => {
    getTopicCatalog.mockRejectedValue(new Error('offline'))
    mount()
    expect(await screen.findByText(/could not load the quizzes/)).toBeInTheDocument()
  })

  it('a slow second list does not pull the learner back out of a quiz', async () => {
    let notesArrive
    fetchLearnerNotes.mockReturnValue(new Promise((resolve) => { notesArrive = resolve }))
    mount('/take-quiz?subject=mathematics&topic=fractions')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start quiz' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^5/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    await act(async () => { notesArrive([{ id: 'n', title: '4.3 Ratio', subject: 'Mathematics', grade: '7' }]) })
    expect(screen.getByText('Question 1 of 5')).toBeInTheDocument()
  })

  it('a topic only the notes have is still chosen when they arrive second', async () => {
    let notesArrive
    fetchLearnerNotes.mockReturnValue(new Promise((resolve) => { notesArrive = resolve }))
    mount('/take-quiz?subject=mathematics&topic=ratio')
    await act(async () => { notesArrive([{ id: 'n', title: '4.3 Ratio', subject: 'Mathematics', grade: '7' }]) })
    expect(await screen.findByRole('button', { name: /Ratio/ })).toHaveAttribute('aria-pressed', 'true')
  })
})
