/**
 * Quiz by topic (/topics): one subject at a time, and every row leads
 * somewhere. A locked topic opens the unlock sheet for a learner and sign-in
 * for a visitor; a free one opens its quiz.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
const auth = { currentUser: null, userProfile: null, isLearner: false, loading: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../learnerHome', () => ({ subjectPictureForSlug: () => null }))
const requestUnlock = vi.fn(() => true)
vi.mock('../../../services/entitlements', () => ({ useUnlockFlow: () => ({ requestUnlock }) }))
const getTopicCatalog = vi.fn()
vi.mock('./topicQuizService', () => ({ getTopicCatalog: () => getTopicCatalog() }))

import TopicQuizHubPage from './TopicQuizHubPage'

const topic = (key, label, count, freeCount) => ({ key, label, count, freeCount, papers: 2 })
const catalog = {
  grades: [{
    grade: '7',
    subjects: [
      { slug: 'english', subject: 'English', topics: [topic('tenses', 'Tenses', 20, 8)] },
      { slug: 'mathematics', subject: 'Mathematics', topics: [topic('ratio', 'Ratio', 12, 6), topic('sets', 'Sets', 9, 1)] },
    ],
  }],
}

function Where() {
  const { pathname, search } = useLocation()
  return <p data-testid="where">{pathname}{search}</p>
}
const mount = () => render(
  <MemoryRouter initialEntries={['/topics']}>
    <Where />
    <Routes>
      <Route path="/topics" element={<TopicQuizHubPage />} />
      <Route path="*" element={<p>another page</p>} />
    </Routes>
  </MemoryRouter>,
)
const signIn = (profile = { role: 'learner', grade: 7 }) => {
  Object.assign(auth, { currentUser: { uid: 'u1' }, userProfile: profile, isLearner: profile?.role === 'learner', loading: !profile })
}

beforeEach(() => {
  localStorage.clear()
  requestUnlock.mockReset().mockReturnValue(true)
  getTopicCatalog.mockReset().mockResolvedValue(catalog)
  Object.assign(auth, { currentUser: null, userProfile: null, isLearner: false, loading: false })
})

describe('Quiz by topic', () => {
  it('shows one subject at a time and remembers the last one picked', async () => {
    const first = mount()
    expect(await screen.findByRole('heading', { name: 'English' })).toBeTruthy()
    expect(screen.queryByText('Ratio')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Mathematics/ }))
    expect(screen.getByRole('heading', { name: 'Mathematics' })).toBeTruthy()
    expect(screen.getByText('Ratio').closest('a')).toHaveAttribute('href', '/topics/7/mathematics/ratio')
    expect(screen.queryByText('Tenses')).toBeNull()
    first.unmount()

    mount()
    expect(await screen.findByRole('heading', { name: 'Mathematics' })).toBeTruthy()
  })

  it('opens the unlock sheet from a locked topic, for a learner', async () => {
    signIn()
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Mathematics/ }))
    const row = screen.getByRole('button', { name: /Sets/ })
    expect(within(row).getByText(/Premium · 9 questions/)).toBeTruthy()
    fireEvent.click(row)
    expect(requestUnlock).toHaveBeenCalledWith('FULL_ACCESS', { screen: 'topics' })
    expect(screen.getByTestId('where').textContent).toBe('/topics')
  })

  it('a locked topic still leads somewhere when the sheet is not shown', async () => {
    signIn()
    requestUnlock.mockReturnValue(false)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Mathematics/ }))
    fireEvent.click(screen.getByRole('button', { name: /Sets/ }))
    expect(screen.getByTestId('where').textContent).toBe('/my-subscription')
  })

  it('sends a visitor to sign in from a locked topic, and has a back button', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Mathematics/ }))
    expect(screen.getByText('Sets').closest('a')).toHaveAttribute('href', '/login?next=/topics')
    expect(screen.getByRole('button', { name: 'Back to Papers' })).toBeTruthy()
  })

  it('never says a topic is locked before the plan is known', async () => {
    signIn(null)
    mount()
    expect(await screen.findByText('Loading the topics…')).toBeTruthy()
    expect(screen.queryByText(/Premium/)).toBeNull()
  })

  it('offers Try again when the topics could not be loaded', async () => {
    getTopicCatalog.mockRejectedValueOnce(new Error('offline'))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'English' })).toBeTruthy()
  })
})
