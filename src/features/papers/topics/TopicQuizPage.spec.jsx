/**
 * The topic quiz page: picks from the index, runs the paper-quiz runner in
 * practice mode, and marks in the browser. Questions are shown as stored.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getTopicIndex = vi.fn()
const loadTopicQuestions = vi.fn()

vi.mock('./topicQuizService', () => ({
  getTopicIndex: (...a) => getTopicIndex(...a),
  loadTopicQuestions: (...a) => loadTopicQuestions(...a),
}))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: null }) }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import { tapClock } from '../../../shared/hooks/useTapGuard'
import TopicQuizPage from './TopicQuizPage'

const refs = [1, 2, 3, 4, 5, 6].map((n) => ({
  quizId: 'qa', id: `q${n}`, n, year: 2019, free: n <= 5, source: '2019 past paper',
}))

function renderAt(path = '/topics/7/integrated-science/plants') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/topics/:grade/:subject/:topic" element={<TopicQuizPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('TopicQuizPage', () => {
  beforeEach(() => {
    // Every tap here comes a second after the last: none is a double tap.
    let now = 0
    vi.spyOn(tapClock, 'now').mockImplementation(() => { now += 1000; return now })
    getTopicIndex.mockReset()
    loadTopicQuestions.mockReset()
    localStorage.clear()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('asks only free questions without premium, and shows each as stored', async () => {
    getTopicIndex.mockResolvedValue({
      grade: '7', subject: 'Integrated Science',
      topics: [{ key: 'plants', label: 'Plants', refs }],
    })
    loadTopicQuestions.mockImplementation(async (picked) => picked.map((r) => ({
      id: `qa~${r.id}`, type: 'mcq', text: `Which part of a plant makes food? (${r.id})`,
      options: ['Root', 'Leaf', 'Stem', 'Flower'], correctAnswer: 1,
      section: `From the 2019 past paper, question ${r.n}`,
    })))
    renderAt()
    await waitFor(() => expect(loadTopicQuestions).toHaveBeenCalled())
    const picked = loadTopicQuestions.mock.calls[0][0]
    expect(picked).toHaveLength(5)
    expect(picked.every((r) => r.free)).toBe(true)
    expect(await screen.findByText(/Question 1 of 5/)).toBeTruthy()
    expect(screen.getByText(/From the 2019 past paper, question/)).toBeTruthy()
    expect(screen.getByText(/Which part of a plant makes food/)).toBeTruthy()
  })

  it('says so when the topic is not in the index', async () => {
    getTopicIndex.mockResolvedValue({ grade: '7', subject: 'Integrated Science', topics: [] })
    renderAt()
    expect(await screen.findByText(/no questions just now/)).toBeTruthy()
  })

  it('marks the run, and does not call the same questions another ten', async () => {
    getTopicIndex.mockResolvedValue({
      grade: '7', subject: 'Integrated Science',
      topics: [{ key: 'plants', label: 'Plants', refs: refs.slice(0, 1) }],
    })
    loadTopicQuestions.mockResolvedValue([{
      id: 'qa~q1', type: 'mcq', text: 'Which part makes food?',
      options: ['Root', 'Leaf'], correctAnswer: 1, section: 'From the 2019 past paper, question 1',
    }])
    renderAt()
    const leaf = await screen.findByText('Leaf')
    fireEvent.click(leaf)
    fireEvent.click(await screen.findByText('See how you did'))
    expect(await screen.findByText('1 of 1 right')).toBeTruthy()
    expect(screen.getByText('Try these again')).toBeTruthy()
    expect(screen.queryByText('Try another ten')).toBeNull()
    expect(screen.queryByText(/with Premium/)).toBeNull()
    expect(screen.queryByText('Look at these again')).toBeNull()
    // A finished run is not offered again.
    expect(localStorage.getItem('zx.topicQuizRun.v1:anon:7/integrated-science/plants')).toBeNull()
  })

  it('shows a missed question again with the pick and the right answer', async () => {
    getTopicIndex.mockResolvedValue({
      grade: '7', subject: 'Integrated Science',
      topics: [{ key: 'plants', label: 'Plants', refs: refs.slice(0, 1) }],
    })
    loadTopicQuestions.mockResolvedValue([{
      id: 'qa~q1', type: 'mcq', text: 'Which part makes food?',
      options: ['Root', 'Leaf'], correctAnswer: 1, section: 'From the 2019 past paper, question 1',
    }])
    renderAt()
    fireEvent.click(await screen.findByText('Root'))
    fireEvent.click(await screen.findByText('See how you did'))
    expect(await screen.findByText('Look at these again')).toBeTruthy()
    expect(screen.getByText('Which part makes food?')).toBeTruthy()
    expect(screen.getByText('You picked A, Root')).toBeTruthy()
    expect(screen.getByText('Right answer: B, Leaf')).toBeTruthy()
  })

  it('keeps the questions and answers when the learner goes back and returns', async () => {
    getTopicIndex.mockResolvedValue({
      grade: '7', subject: 'Integrated Science',
      topics: [{ key: 'plants', label: 'Plants', refs }],
    })
    loadTopicQuestions.mockImplementation(async (picked) => picked.map((r) => ({
      id: `qa~${r.id}`, type: 'mcq', text: `Which part of a plant makes food? (${r.id})`,
      options: ['Root', 'Leaf', 'Stem', 'Flower'], correctAnswer: 1,
      section: `From the 2019 past paper, question ${r.n}`,
    })))
    const first = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'B. Leaf' }))
    const firstPick = loadTopicQuestions.mock.calls[0][0]
    first.unmount()

    renderAt()
    await waitFor(() => expect(loadTopicQuestions).toHaveBeenCalledTimes(2))
    // The same ten (here five), not a fresh random draw…
    expect(loadTopicQuestions.mock.calls[1][0]).toEqual(firstPick)
    // …and the runner says it picked up where the learner left off.
    expect(await screen.findByText(/carrying on where you left off/)).toBeTruthy()
  })

  const asQuestions = async (picked) => picked.map((r) => ({
    id: `qa~${r.id}`, type: 'mcq', text: `Question ${r.id}`, options: ['Root', 'Leaf'], correctAnswer: 1, section: '',
  }))
  const index = (list) => ({ grade: '7', subject: 'Integrated Science', topics: [{ key: 'plants', label: 'Plants', refs: list }] })
  const finish = async (n) => {
    for (let i = 0; i < n; i += 1) {
      fireEvent.click(await screen.findByRole('button', { name: 'B. Leaf' }))
      fireEvent.click(await screen.findByText(i === n - 1 ? 'See how you did' : 'Continue'))
    }
  }

  it('offers another ten when there are more, and says how many need Premium', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ quizId: 'qa', id: `q${i}`, n: i, year: 2019, free: i < 12, source: '' }))
    getTopicIndex.mockResolvedValue(index(many))
    loadTopicQuestions.mockImplementation(asQuestions)
    renderAt()
    await finish(10)
    expect(await screen.findByText('Try another ten')).toBeTruthy()
    expect(screen.getByRole('link', { name: '2 more questions with Premium' }).getAttribute('href')).toBe('/pricing')
  })

  it('Try again after a failed load keeps the half-done run', async () => {
    const key = 'zx.topicQuizRun.v1:anon:7/integrated-science/plants'
    getTopicIndex.mockResolvedValue(index(refs))
    loadTopicQuestions.mockImplementation(asQuestions)
    const first = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'B. Leaf' }))
    first.unmount()

    getTopicIndex.mockRejectedValueOnce(new Error('offline'))
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/carrying on where you left off/)).toBeTruthy()
    expect(localStorage.getItem(key)).not.toBeNull()
  })

  it('a failed load in a later round keeps that round\'s answers too', async () => {
    getTopicIndex.mockResolvedValue(index(refs.slice(0, 2)))
    loadTopicQuestions.mockImplementation(asQuestions)
    renderAt()
    await finish(2)
    getTopicIndex.mockRejectedValueOnce(new Error('offline'))
    const again = await screen.findByText('Try these again')
    fireEvent.click(again)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Question 1 of 2/)).toBeTruthy()
  })
})
