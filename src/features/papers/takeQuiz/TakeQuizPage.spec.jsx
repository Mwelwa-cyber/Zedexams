/**
 * The Z-Study Take a quiz screen. Its rules are node-tested in
 * takeQuizCore.test.js; what needs a DOM is the flow the mockup draws:
 * subject → topic (with the learner's score) → length → Start, an answer that
 * locks with Z saying whether it was right and naming the right answer, Next
 * only forward, and the results with what to look at again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getTopicCatalog = vi.fn()
const getTopicIndex = vi.fn()
const loadTopicQuestions = vi.fn()

vi.mock('../topics/topicQuizService', () => ({
  getTopicCatalog: (...a) => getTopicCatalog(...a),
  getTopicIndex: (...a) => getTopicIndex(...a),
  loadTopicQuestions: (...a) => loadTopicQuestions(...a),
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: null, userProfile: { grade: 7, displayName: 'Chanda Phiri' } }),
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
    expect(screen.getByText('You picked A, Two. The right answer is B, Three.')).toBeInTheDocument()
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

  it('says so when the quizzes cannot be read', async () => {
    getTopicCatalog.mockRejectedValue(new Error('offline'))
    mount()
    expect(await screen.findByText(/could not load the quizzes/)).toBeInTheDocument()
  })
})
