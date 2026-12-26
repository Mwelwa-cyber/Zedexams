/**
 * The Z-Study Take a quiz screen. Its rules are node-tested in
 * takeQuizCore.test.js; what needs a DOM is the flow the mockup draws:
 * subject → topic (with the learner's score) → length → Start, an answer that
 * locks with Z saying whether it was right and naming the right answer, Next
 * only forward, and the results with what to look at again.
 */
import { activeContexts } from '../../../services/entitlements/activity'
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
const loadMixedSubjects = vi.fn()
const requestUnlock = vi.fn()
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
  loadMixedSubjects: (...a) => loadMixedSubjects(...a),
  loadPracticeQuestions: (...a) => loadPracticeQuestions(...a),
  paperSubjectSlug: (s) => String(s || '').toLowerCase().replace(/ /g, '-'),
}))
vi.mock('../../../hooks/useLearnerFirestore', () => ({
  useLearnerFirestore: () => firestoreApi,
}))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUser, userProfile: { grade: 7, displayName: 'Chanda Phiri' } }),
}))
vi.mock('../../../services/entitlements', () => ({ useUnlockFlow: () => ({ requestUnlock }) }))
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
import { tapClock } from '../../../shared/hooks/useTapGuard'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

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

// Every look at the clock is a second later, so a test's taps are never a
// double tap. `freeze()` stops it, to make one.
let clock = 0
let step = 1000
const freeze = () => { step = 0 }
const wait = () => { clock += 1000 }

beforeEach(() => {
  step = 1000
  vi.spyOn(tapClock, 'now').mockImplementation(() => { clock += step; return clock })
  localStorage.clear()
  requestUnlock.mockReset()
  // No "Mix of everything" unless a test asks for it.
  loadMixedSubjects.mockReset().mockResolvedValue(new Set())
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
    expect(screen.getByRole('heading', { name: 'Great work, Chanda!' })).toHaveFocus()
    expect(screen.getByText('4 of 5 on Fractions')).toBeInTheDocument()
    expect(screen.getByText('1 to look at again')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByText('What is question 1?')).toBeInTheDocument()
    // A weak topic with a quiz is offered to practise.
    expect(screen.getByRole('link', { name: /Practise/ })).toHaveAttribute('href', '/take-quiz?subject=english&topic=verbs')

    fireEvent.click(screen.getByRole('button', { name: 'Try another quiz' }))
    expect(screen.getByText('1. Pick a subject')).toBeInTheDocument()
  })

  const start = async (topic = /Fractions/) => {
    fireEvent.click(await screen.findByRole('button', { name: topic }))
    fireEvent.click(screen.getByRole('button', { name: '5 questions' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
  }

  it('the phone\'s Back closes the text size menu, not the quiz', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Text size/ }))
    expect(screen.getByRole('group', { name: 'Text size for questions' })).toBeInTheDocument()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.queryByRole('group', { name: 'Text size for questions' })).toBeNull()
    expect(screen.getByText(/^Question 1 of/)).toBeInTheDocument()
  })

  it('a double tap never answers a question or skips one', async () => {
    mount()
    await start()
    freeze()
    // The second tap of a double tap on an answer's place, straight after Next.
    wait()
    fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Question 1 of 5')).toBeInTheDocument()
    wait()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
    expect(screen.getByText('Question 2 of 5')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    wait()
    fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
  })

  it('the cross leaves at once with nothing answered, and asks after an answer', async () => {
    mount()
    await start()
    // The menu is put away while a question is up, and there is one way out.
    await waitFor(() => expect(document.body).toHaveClass('zs-tq-running'))
    // No race invite, reminder or offer may open over a question.
    expect(activeContexts()).toContain('quiz_active')
    expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leave this quiz' }))
    expect(screen.getByText('1. Pick a subject')).toBeInTheDocument()
    expect(document.body).not.toHaveClass('zs-tq-running')
    expect(activeContexts()).toEqual([])

    await start()
    fireEvent.click(screen.getByRole('button', { name: /^B\. Three/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave this quiz' }))
    const ask = screen.getByRole('alertdialog', { name: 'Leave this quiz?' })
    expect(ask).toHaveTextContent('Your answers so far will not be saved.')
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep going' }))
    expect(screen.getByText('Question 1 of 5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Leave this quiz' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(screen.getByText('1. Pick a subject')).toBeInTheDocument()
    expect(saveResult).not.toHaveBeenCalled()
  })

  it('under 70% reading the note leads, and the same topic can be done again', async () => {
    mockUser = { uid: 'u1' }
    fetchLearnerNotes.mockResolvedValue([{ id: 'n-frac', title: '2.1 Fractions', subject: 'Mathematics', grade: '7' }])
    mount()
    await start()
    for (let n = 1; n <= 5; n += 1) {
      fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
      fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
    }
    const read = screen.getByRole('link', { name: 'Read the note on Fractions' })
    expect(read).toHaveClass('lhx-btn-primary')
    expect(read).toHaveAttribute('href', '/notes/n-frac')
    const share = decodeURIComponent(screen.getByTestId('share-with-parent').getAttribute('href'))
    expect(share).toContain('0 out of 5 in Mathematics')
    expect(share).toContain('I want to practise more: Fractions.')
    fireEvent.click(screen.getByRole('button', { name: 'Practise this topic again' }))
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    expect(loadTopicQuestions).toHaveBeenCalledTimes(2)
  })

  it('Mix of everything is picked to begin with, and changes no topic score', async () => {
    mockUser = { uid: 'u1' }
    loadMixedSubjects.mockResolvedValue(new Set(['mathematics']))
    mount()
    const mix = await screen.findByRole('button', { name: /Mix of everything/ })
    expect(mix).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '5 questions' }))
    expect(screen.getByText('5 mixed Mathematics questions · about 6 min')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
    for (let n = 1; n <= 5; n += 1) {
      fireEvent.click(screen.getByRole('button', { name: /^A\. Two/ }))
      fireEvent.click(screen.getByRole('button', { name: n === 5 ? 'See my score' : 'Next' }))
    }
    expect(screen.getByText(/will not change your topic scores/)).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByTestId('share-with-parent').getAttribute('href'))).not.toContain('practise more')
    await waitFor(() => expect(saveResult).toHaveBeenCalledTimes(1))
    expect(saveResult.mock.calls[0][0]).toMatchObject({ quizTitle: 'Mixed Mathematics questions', topicScores: {} })
    // The subject and number are remembered on this phone.
    expect(JSON.parse(localStorage.getItem('zs:tq:last'))).toEqual({ slug: 'mathematics', count: 5 })
  })

  it('a topic in the link is never replaced by the mix', async () => {
    loadMixedSubjects.mockResolvedValue(new Set(['english', 'mathematics']))
    mount('/take-quiz?subject=english&topic=verbs')
    expect(await screen.findByRole('button', { name: /Mix of everything/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /Verbs/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens on the subject and number picked last time', async () => {
    localStorage.setItem('zs:tq:last', JSON.stringify({ slug: 'english', count: 5 }))
    mount()
    expect(await screen.findByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Mathematics' }))
    fireEvent.click(await screen.findByRole('button', { name: /Fractions/ }))
    expect(screen.getByRole('button', { name: '5 questions' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('still opens on the last subject when only the second list to load has it', async () => {
    localStorage.setItem('zs:tq:last', JSON.stringify({ slug: 'english', count: 5 }))
    fetchLearnerNotes.mockResolvedValue([{ id: 'n-frac', title: '2.1 Fractions', subject: 'Mathematics', grade: '7' }])
    let arrive
    getTopicCatalog.mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    mount()
    expect(await screen.findByRole('button', { name: 'Mathematics' })).toHaveAttribute('aria-pressed', 'true')
    await act(async () => { arrive(catalog) })
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a locked topic says Premium and opens the unlock sheet', async () => {
    getTopicCatalog.mockResolvedValue({
      grades: [{ grade: '7', subjects: [{ slug: 'english', subject: 'English', topics: [{ key: 'verbs', label: 'Verbs', count: 9, freeCount: 1, papers: 3 }] }] }],
    })
    mount()
    const verbs = await screen.findByRole('button', { name: /Verbs/ })
    expect(verbs).toHaveTextContent('Premium')
    fireEvent.click(verbs)
    expect(requestUnlock).toHaveBeenCalledWith('FULL_ACCESS', { screen: 'take-quiz' })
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
