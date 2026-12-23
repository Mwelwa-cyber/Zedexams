/** My attempts: what the learner has done, and never "nothing" when it could not look. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ record: {}, runs: async () => [] }))
vi.mock('../../../firebase/config', () => ({ db: {}, whenAppCheckReady: () => Promise.resolve() }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => AUTH }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/pastPapers', () => ({
  getCachedPublishedPapers: () => null,
  loadPublishedPapers: async () => [{ id: 'p1', title: 'English 2024', subject: 'english', grade: '7', year: 2024 }],
  listMyPaperAttempts: () => h.runs(),
}))
vi.mock('../quiz/services/paperQuizHistory', () => ({ listMyPaperRecord: async () => h.record }))

const AUTH = { currentUser: { uid: 'u1' } }

import MyPapersHistory from './MyPapersHistory'

const mount = () => render(<MemoryRouter><MyPapersHistory /></MemoryRouter>)

describe('My attempts', () => {
  beforeEach(() => {
    h.record = { submitted: [], live: [], practice: [], incomplete: false }
    h.runs = async () => []
  })

  it('says nothing is here only when that is known', async () => {
    mount()
    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument()
  })

  it('says it could not load when a read failed and nothing came back', async () => {
    h.record.incomplete = true
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your attempts')
    expect(screen.queryByText('Nothing here yet')).toBeNull()
  })

  it('shows what did load, with a way back to the answers', async () => {
    h.runs = () => Promise.reject(new Error('offline'))
    h.record.submitted = [{
      paperId: 'p1', mode: 'exam', status: 'submitted', startedAtMs: 1, submittedAtMs: 2, score: { right: 11, total: 50, percent: 22 },
    }]
    h.record.practice = [{ paperId: 'p1', finished: true, answered: { q1: 0 }, updatedAt: { toMillis: () => 3 } }]
    mount()
    expect(await screen.findByText('Quiz results')).toBeInTheDocument()
    expect(screen.getByText('Practised')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getAllByRole('link', { name: /See my answers/ }).map((a) => a.getAttribute('href')))
      .toEqual(['/papers/p1/quiz?answers=exam', '/papers/p1/quiz?answers=practice'])
  })
})
