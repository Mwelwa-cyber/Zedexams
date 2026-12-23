/**
 * Home opens from the copy already on this phone, then takes the live answer.
 *
 * Firestore is mocked with one switch per side: the network answers when the
 * test says so, and the cache answers at once with whatever it was given.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const net = { release: null, gate: null, fromCache: false, notes: 0, results: [], fail: false }
const disk = { notes: 0, results: [], reads: 0 }

const noteDocs = (n) => Array.from({ length: n }, (_, i) => ({
  id: `n${i}`,
  data: () => ({ title: `Note ${i}`, noteFormat: 'rich', subject: 'Mathematics', grade: '7', isPublished: true }),
}))
const snapOf = (name, notes, fromCache) => ({
  docs: name === 'lessons' ? noteDocs(notes) : [],
  metadata: { fromCache },
})

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => name,
  doc: (_db, name) => name,
  query: (name) => name,
  where: () => null,
  limit: () => null,
  getDocs: async (name) => {
    await net.gate
    if (net.fail) throw new Error('unavailable')
    return snapOf(name, net.notes, net.fromCache)
  },
  getDoc: async () => {
    await net.gate
    if (net.fail) throw new Error('unavailable')
    return { exists: () => true, data: () => ({ xp: 50 }) }
  },
  getDocsFromCache: async (name) => { disk.reads += 1; return snapOf(name, disk.notes, true) },
  getDocFromCache: async () => { disk.reads += 1; return { exists: () => true, data: () => ({ xp: 20 }) } },
}))

const auth = { currentUser: { uid: 'u1' }, userProfile: { id: 'u1', grade: '7' } }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))

const QUIZ = { id: 'q1', title: 'Fractions', subject: 'Mathematics', grade: '7', isPublished: true }
const api = {
  getUserResults: async (_uid, _n, { fromCache = false } = {}) => {
    if (fromCache) return disk.results
    await net.gate
    return net.fail ? [] : net.results
  },
  getQuizzes: async (_filters, { fromCache = false } = {}) => {
    if (fromCache) return [QUIZ]
    await net.gate
    return net.fail ? [] : [QUIZ]
  },
  getQuizById: async () => null,
}
vi.mock('../../../hooks/useLearnerFirestore', () => ({ useLearnerFirestore: () => api }))
const timetables = {}
vi.mock('../../../hooks/useExamTimetables', () => ({ default: () => timetables }))
const EXAM = { examId: 'e1' }
vi.mock('../../../utils/examService', () => ({
  getTodaysExamsBySubject: async () => { await net.gate; return [EXAM] },
  checkTodaysLocks: async () => { await net.gate; return {} },
}))

import useLearnerDashboard from './useLearnerDashboard'
import { savedHomeKey } from '../lib/savedHomeCore'

const KEY = savedHomeKey('u1', '7')
const mark = (over = {}) => window.localStorage.setItem(KEY, JSON.stringify({
  materials: 3, quizzes: 1, noteProgress: 0, results: 0, stats: true, ...over,
}))
const hold = () => { net.gate = new Promise((resolve) => { net.release = resolve }) }
const answer = async () => { await act(async () => { net.release(); await net.gate }) }
const home = () => renderHook(() => useLearnerDashboard({ savedFirst: true }))

beforeEach(() => {
  window.localStorage.clear()
  Object.assign(net, { fromCache: false, notes: 4, results: [], fail: false })
  Object.assign(disk, { notes: 3, results: [], reads: 0 })
  hold()
})

describe('useLearnerDashboard, saved copy first', () => {
  it('shows the saved copy at once, without today\'s exams, then the live answer', async () => {
    mark()
    const { result } = home()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.saved).toBe('updating')
    expect(result.current.data.notesCount).toBe(3)
    expect(result.current.data.xp).toBe(20)
    expect(result.current.data.todaysExams.exams).toEqual([])

    await answer()
    await waitFor(() => expect(result.current.saved).toBe(null))
    expect(result.current.data.notesCount).toBe(4)
    expect(result.current.data.xp).toBe(50)
    expect(result.current.data.todaysExams.exams).toEqual([EXAM])
    expect(JSON.parse(window.localStorage.getItem(KEY)).materials).toBe(4)
  })

  it('waits for the network the first time, then remembers the full load', async () => {
    const { result } = home()
    await act(async () => { await new Promise((r) => { setTimeout(r, 20) }) })
    expect(result.current.loading).toBe(true)
    expect(disk.reads).toBe(0)
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(window.localStorage.getItem(KEY)).not.toBe(null)
  })

  it('does not trust a cache that holds less than the last full load', async () => {
    mark({ materials: 60 })
    const { result } = home()
    await waitFor(() => expect(disk.reads).toBeGreaterThan(0))
    await act(async () => { await new Promise((r) => { setTimeout(r, 20) }) })
    expect(result.current.loading).toBe(true)
  })

  it('keeps the saved copy when the network fails, and fetches again when it is back', async () => {
    mark()
    net.fail = true
    const { result } = home()
    await waitFor(() => expect(result.current.saved).toBe('updating'))
    await answer()
    await waitFor(() => expect(result.current.saved).toBe('kept'))
    expect(result.current.data.notesCount).toBe(3)
    expect(result.current.data.xp).toBe(20)

    net.fail = false
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(result.current.saved).toBe(null))
    await waitFor(() => expect(result.current.data.notesCount).toBe(4))
  })

  it('says so when Firestore, offline, answers from its own cache', async () => {
    mark()
    net.fromCache = true
    const { result } = home()
    await waitFor(() => expect(result.current.saved).toBe('updating'))
    await answer()
    await waitFor(() => expect(result.current.saved).toBe('kept'))
  })

  it('is for Home only: the other pages never read the saved copy', async () => {
    mark()
    const { result } = renderHook(() => useLearnerDashboard())
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(disk.reads).toBe(0)
    expect(result.current.saved).toBe(null)
  })
})
