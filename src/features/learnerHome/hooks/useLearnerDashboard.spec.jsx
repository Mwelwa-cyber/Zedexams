/**
 * Home opens from the copy already on this phone, then takes the live answer,
 * and reads the list of the grade's notes rather than the notes.
 *
 * Firestore is mocked with one switch per side: the network answers when the
 * test says so, and the cache answers at once with whatever it was given.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const net = { release: null, gate: null, fromCache: false, notes: 0, term: null, title: null, results: [], fail: false, list: true, fullReads: 0, probes: 0, listFails: false, attempts: [], stats: null, progress: [] }
const disk = { notes: 0, results: [], reads: 0, list: true }

const noteDocs = (n) => Array.from({ length: n }, (_, i) => ({
  id: `n${i}`,
  data: () => ({ title: net.title || `Note ${i}`, noteFormat: 'rich', subject: 'Mathematics', grade: '7', isPublished: true, ...(net.term ? { term: net.term } : {}) }),
}))
const snapOf = (name, notes, fromCache) => ({
  docs: name === 'lessons' ? noteDocs(notes)
    : name === 'paperQuizAttempts' ? net.attempts.map((a) => ({ id: a.id, data: () => a }))
      : name === 'noteProgress' ? net.progress.map((p) => ({ id: p.noteId, data: () => p }))
        : name === 'results' ? net.results.map((x) => ({ id: x.id, data: () => x }))
          : [],
  metadata: { fromCache },
})
const capped = (snap, max) => (max
  ? { ...snap, docs: [...snap.docs].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, max) }
  : snap)
// notesIndex/{grade}, or a missing document when the server has not built it.
const listSnap = (exists, notes, fromCache) => ({
  exists: () => exists,
  metadata: { fromCache },
  data: () => ({
    notes: noteDocs(notes).map((d) => ({ id: d.id, ...d.data(), hasContent: true, slideCount: 0 })),
    updatedAt: { toMillis: () => Date.now() },
  }),
})

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => name,
  doc: (_db, name) => name,
  // Past-paper exams and note progress are read by equality alone, so their
  // limit is applied here as Firestore applies it: in document id order.
  query: (name, ...parts) => {
    const max = parts.find((p) => p?.limit)?.limit
    return name === 'paperQuizAttempts' || name === 'noteProgress' ? { name, max } : name
  },
  where: () => null,
  limit: (n) => ({ limit: n }),
  getDocs: async (q) => {
    const name = q?.name || q
    if (name === 'lessons') net.fullReads += 1
    if (name === 'results') net.probes += 1
    await net.gate
    if (net.fail) throw new Error('unavailable')
    return capped(snapOf(name, net.notes, net.fromCache), q?.max)
  },
  getDoc: async (name) => {
    await net.gate
    if (net.fail) throw new Error('unavailable')
    if (name === 'notesIndex') return listSnap(net.list, net.notes, net.fromCache)
    return { exists: () => true, data: () => net.stats }
  },
  getDocsFromCache: async (q) => { disk.reads += 1; return snapOf(q?.name || q, disk.notes, true) },
  getDocFromCache: async (name) => {
    disk.reads += 1
    if (name !== 'notesIndex') return { exists: () => true, data: () => ({ xp: 20 }) }
    if (!disk.list) throw new Error('not in cache')
    return listSnap(true, disk.notes, true)
  },
}))

const auth = { currentUser: { uid: 'u1' }, userProfile: { id: 'u1', grade: '7' } }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))

const QUIZ = { id: 'q1', title: 'Fractions', subject: 'Mathematics', grade: '7', isPublished: true }
const api = {
  getUserResults: async (_uid, _n, { fromCache = false } = {}) => {
    if (fromCache) return disk.results
    await net.gate
    return net.fail || net.listFails ? [] : net.results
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

import useLearnerDashboard from './useLearnerDashboard'
import { savedHomeKey } from '../lib/savedHomeCore'

const KEY = savedHomeKey('u1', '7')
const mark = (over = {}) => window.localStorage.setItem(KEY, JSON.stringify({
  materials: 3, quizzes: 1, noteProgress: 0, results: 0, stats: true, ...over,
}))
const hold = () => { net.gate = new Promise((resolve) => { net.release = resolve }) }
const answer = async () => { await act(async () => { net.release(); await net.gate }) }
const home = (options) => renderHook(() => useLearnerDashboard({ savedFirst: true, ...options }))

beforeEach(() => {
  window.localStorage.clear()
  Object.assign(net, { fromCache: false, notes: 4, term: null, title: null, results: [], fail: false, list: true, fullReads: 0, probes: 0, listFails: false, attempts: [], stats: { xp: 50 }, progress: [] })
  delete auth.canAccessFullContent
  Object.assign(disk, { notes: 3, results: [], reads: 0, list: true })
  hold()
})

describe('useLearnerDashboard, saved copy first', () => {
  it('shows the saved copy at once, then the live answer', async () => {
    mark()
    const { result } = home()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.saved).toBe('updating')
    expect(result.current.data.notesCount).toBe(3)
    expect(result.current.data.xp).toBe(20)

    await answer()
    await waitFor(() => expect(result.current.saved).toBe(null))
    expect(result.current.data.notesCount).toBe(4)
    expect(result.current.data.xp).toBe(50)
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

  it('opens from full notes saved before the list was on the phone', async () => {
    mark()
    disk.list = false
    const { result } = home()
    await waitFor(() => expect(result.current.saved).toBe('updating'))
    expect(result.current.data.notesCount).toBe(3)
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

describe('useLearnerDashboard, the notes list', () => {
  it('never downloads the notes when the list is there', async () => {
    const { result } = home()
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.notesCount).toBe(4)
    expect(net.fullReads).toBe(0)
  })

  it('reads the full notes when there is no list yet', async () => {
    net.list = false
    const { result } = home()
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.notesCount).toBe(4)
    expect(net.fullReads).toBe(1)
  })
})

describe('useLearnerDashboard, between terms', () => {
  afterEach(() => { vi.useRealTimers() })

  it('revises the term that closed while the cards show the term about to open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-13T10:00:00+02:00'))
    net.term = '3'
    net.title = 'Perfect Squares' // a Term 3 topic of the Grade 7 plan
    net.stats = { processedAttempts: [{ attemptId: 'game:g1:2026-12-10', recordedAt: Date.parse('2026-12-10T10:00:00+02:00') }] }
    net.notes = 1
    const { result } = home()
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.subjectsTerm).toBe(1)
    expect(result.current.data.holidayRevision.term).toBe(3)
    expect(result.current.data.holidayRevision.items.map((i) => i.to)).toContain('/notes/n0')
  })

  it('makes no revision list for a learner who has not started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-13T10:00:00+02:00'))
    net.term = '3'
    net.title = 'Perfect Squares'
    net.notes = 1
    const { result } = home()
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data.holidayRevision).toBeNull()
  })
})

describe('useLearnerDashboard, what counts as study', () => {
  afterEach(() => { vi.useRealTimers() })
  const NOW = Date.parse('2026-12-16T12:00:00+02:00') // a Wednesday
  const loaded = async (options) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const hook = home(options)
    await answer()
    await waitFor(() => expect(hook.result.current.loading).toBe(false))
    return hook.result.current.data
  }

  it('a marked past-paper exam ticks the paper row, counts the day and shows its score', async () => {
    net.attempts = [{
      id: 'a1', status: 'submitted', score: { percent: 26 }, submittedAtMs: NOW - 3600000,
      paperTitle: 'Mathematics 2025', subject: 'Mathematics', topicScores: { Fractions: { correct: 2, total: 8 } },
    }]
    const data = await loaded({ extras: true })
    expect(data.studyToday).toEqual({ note: false, quiz: false, paper: true })
    expect(data.studyDaysThisWeek).toBe(1)
    expect(data.progress.scoreMarks).toEqual([expect.objectContaining({ kind: 'paper', pct: 26 })])
    expect(data.progress.finishedMarks).toHaveLength(1)
    expect(data.recentActivity[0]).toMatchObject({ title: 'Mathematics 2025', score: 26 })
    expect(data.planWeakTopic).toMatchObject({ topic: 'Fractions', path: '/take-quiz?subject=mathematics&topic=fractions' })
    // The subject's own percentage keeps its meaning: notes and quizzes only.
    expect(data.subjects.every((s) => !s.percent)).toBe(true)
  })

  it('counts today’s exam and today’s note for a learner with a long history', async () => {
    // Ids sort by paper and note name, not by date: the newest can be last.
    const old = (i) => `${String(i).padStart(3, '0')}`
    net.attempts = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `a${old(i)}`, status: 'submitted', score: { percent: 50 }, submittedAtMs: NOW - 40 * 86400000 })),
      { id: 'z-newest', status: 'submitted', score: { percent: 88 }, submittedAtMs: NOW - 3600000, subject: 'Mathematics', paperTitle: 'Mathematics 2025' },
    ]
    net.progress = [
      ...Array.from({ length: 120 }, (_, i) => ({ noteId: `n${old(i)}`, status: 'completed', updatedAt: NOW - 40 * 86400000 })),
      { noteId: 'z-newest', status: 'completed', updatedAt: NOW - 3600000 },
    ]
    const data = await loaded({ extras: true })
    expect(data.studyToday).toEqual({ note: true, quiz: false, paper: true })
    expect(data.recentActivity[0]).toMatchObject({ title: 'Mathematics 2025', score: 88 })
  })

  it('the Daily Quiz, a game and a Focus session count as days, and tick nothing', async () => {
    net.stats = { processedAttempts: [
      { attemptId: 'daily_quiz:2026-12-14', recordedAt: Date.parse('2026-12-14T10:00:00+02:00') },
      { attemptId: 'game:g1:2026-12-16', recordedAt: NOW - 60000 },
    ] }
    const data = await loaded()
    expect(data.studyDaysThisWeek).toBe(2)
    expect(data.studyToday).toEqual({ note: false, quiz: false, paper: false })
  })

  it('a free learner is moved on from a note they have read as far as they can', async () => {
    auth.canAccessFullContent = false
    net.progress = [{ noteId: 'n0', status: 'active', step: 2, maxStep: 6, percent: 33, updatedAt: { toMillis: () => NOW - 60000 } }]
    const free = await loaded()
    expect(free.learningResume?.id).not.toBe('n0')
    expect(free.startHere?.id).not.toBe('n0')
  })

  it('a learner with full access keeps their place in the same note', async () => {
    auth.canAccessFullContent = true
    net.progress = [{ noteId: 'n0', status: 'active', step: 2, maxStep: 6, percent: 33, updatedAt: { toMillis: () => NOW - 60000 } }]
    const data = await loaded()
    expect(data.learningResume?.id).toBe('n0')
  })
})

describe('useLearnerDashboard, scores that did not load', () => {
  const RESULT = { id: 'r1', quizId: 'q1', subject: 'Mathematics', percentage: 80, topicScores: { Fractions: { correct: 8, total: 10 } }, completedAt: '2026-12-15T10:00:00Z' }
  const progress = async () => {
    const hook = renderHook(() => useLearnerDashboard({ extras: true }))
    await answer()
    await waitFor(() => expect(hook.result.current.loading).toBe(false))
    return hook.result.current.data.progress
  }

  it('says so when the read failed', async () => {
    net.fail = true
    expect((await progress()).scoresFailed).toBe(true)
  })

  it('says so with no network, when the phone has nothing saved', async () => {
    net.fromCache = true
    expect((await progress()).scoresFailed).toBe(true)
  })

  it('says so when only the list of results failed', async () => {
    net.results = [RESULT]
    net.listFails = true
    expect((await progress()).scoresFailed).toBe(true)
  })

  it('a learner with no results yet is not told that anything failed', async () => {
    const data = await progress()
    expect(data.scoresFailed).toBe(false)
    expect(data.topicScores).toEqual([])
  })

  it('a learner with results costs no extra read', async () => {
    net.results = [RESULT]
    const data = await progress()
    expect(data.scoresFailed).toBe(false)
    expect(data.topicScores).toHaveLength(1)
    expect(net.probes).toBe(0)
  })

  it('Home, which shows no topic scores, never pays for the check', async () => {
    const { result } = home()
    await answer()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(net.probes).toBe(0)
  })
})
