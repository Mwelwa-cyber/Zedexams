/**
 * The attempt hook's writes — the order of them is what keeps a learner's work.
 *
 *   • A tap still inside the debounce is SENT when the page is hidden or
 *     closed, and when the screen goes away. It used to be dropped.
 *   • A resume puts back a tap the device saved but the server never got.
 *   • A hand-in that could not be marked is reported to the EXAM screen
 *     (`submitError`), not to the cover the learner cannot see.
 *   • Practice records its cursor as the learner goes, and a finished run is
 *     closed so the next Practice starts fresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const svc = vi.hoisted(() => ({
  startAttempt: vi.fn(),
  patchAttempt: vi.fn(() => Promise.resolve({ ok: true })),
  submitAttempt: vi.fn(),
  abandonAttempt: vi.fn(() => Promise.resolve({ ok: true })),
  savePracticeProgress: vi.fn(() => Promise.resolve({ ok: true })),
}))

const fire = vi.hoisted(() => ({ getDocFromServer: vi.fn() }))
const signedIn = vi.hoisted(() => ({ currentUser: null }))
vi.mock('../../../../firebase/config', () => ({ db: {}, auth: signedIn }))
vi.mock('firebase/firestore', () => ({ doc: (_db, col, id) => `${col}/${id}`, ...fire }))
vi.mock('../services/paperQuizService', () => ({
  ...svc,
  QUIZ_CALL: {
    OK: 'ok', UNAUTHENTICATED: 'unauthenticated', NEEDS_FULL_PAPER: 'needs_full_paper',
    UNAVAILABLE: 'unavailable', OFFLINE: 'offline', FAILED: 'failed',
  },
}))
vi.mock('../../../../utils/visitorId', () => ({ resolveVisitorId: (uid) => uid || 'anon' }))

import { usePaperQuizAttempt } from './usePaperQuizAttempt'
import { settleDeviceExams } from '../services/deviceExam'
import { resetPaperExamMarked, subscribePaperExamMarked } from '../../../../shared/utils/paperExamMarked'

const goOnline = (value) => Object.defineProperty(navigator, 'onLine', { value, configurable: true })

const QUESTIONS = [
  { id: 'q1', options: ['a', 'b'], correctAnswer: 'A' },
  { id: 'q2', options: ['a', 'b'], correctAnswer: 'B' },
  { id: 'q3', options: ['a', 'b'], correctAnswer: 'A' },
]
const LOCAL_KEY = 'zedexams:paperQuizRun:p1:u1'

function served({ mode = 'exam', answers = {}, updatedAtMs = null, attemptId = 'a1', resumed = false } = {}) {
  return {
    ok: true,
    data: {
      resumed,
      attempt: {
        attemptId, mode, status: 'in_progress', startedAtMs: 1000,
        expiresAtMs: mode === 'exam' ? Date.now() + 3_600_000 : null,
        answers, flags: [], updatedAtMs, serverNowMs: Date.now(),
      },
      questions: QUESTIONS,
    },
  }
}

async function startHook(mode, response) {
  svc.startAttempt.mockResolvedValueOnce(response)
  const hook = renderHook(() => usePaperQuizAttempt({ paperId: 'p1', uid: 'u1' }))
  await act(async () => {
    await hook.result.current.start({ mode, strictForward: false, questions: QUESTIONS, freeSet: null, unlocked: true })
  })
  return hook
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  Object.values(svc).forEach((fn) => fn.mockClear())
  fire.getDocFromServer.mockReset()
  fire.getDocFromServer.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }))
  resetPaperExamMarked()
  signedIn.currentUser = { uid: 'u1' }
  goOnline(true)
  window.localStorage.clear()
})
afterEach(() => { vi.useRealTimers() })

describe('a tap inside the debounce is never lost', () => {
  it('is sent the moment the page is hidden', async () => {
    const { result } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[0], index: 1 }) })
    expect(svc.patchAttempt).not.toHaveBeenCalled()
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q1: 1 }, flags: undefined })
  })

  it('is sent when the screen goes away', async () => {
    const { result, unmount } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[1], index: 0 }) })
    unmount()
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q2: 0 }, flags: undefined })
  })
})

describe('resume', () => {
  it('puts back a tap the device saved but the server never got, and sends it on', async () => {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify({
      attemptId: 'a1', mode: 'exam', answers: { q1: 1, q2: 0 }, savedAtMs: Date.now(),
    }))
    const { result } = await startHook('exam', served({ answers: { q1: 1 }, updatedAtMs: Date.now() - 60_000, resumed: true }))
    expect(result.current.answers).toEqual({ q1: 1, q2: 0 })
    expect(result.current.currentIndex).toBe(2)
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q2: 0 }, flags: undefined })
  })

  it('a practice run resumes with its answers and coaching rather than blank', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', attemptId: 'pr1', answers: { q1: 0 }, resumed: true }))
    expect(result.current.answers).toEqual({ q1: 0 })
    expect(result.current.revealed).toEqual({ q1: true })
    expect(result.current.resumed).toBe(true)
  })
})

describe('a marked exam', () => {
  it('hands back what the server recorded, and the board points when it sends them', async () => {
    const { result } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[0], index: 0 }) })
    const marked = {
      attemptId: 'a1', status: 'submitted', submittedAtMs: 77, timeUsedSec: 9,
      score: { right: 1, total: 3, percent: 33 }, bySection: [{ name: 'The paper', right: 1, total: 3 }],
      rows: [{ questionId: 'q1', selectedIndex: 0, correctIndex: 0, correct: true }], boardPoints: 53,
    }
    svc.submitAttempt.mockResolvedValueOnce({ ok: true, data: marked })
    let out
    await act(async () => { out = await result.current.submit({ questions: QUESTIONS }) })
    expect(out.result).toMatchObject({ id: 'a1', mode: 'exam', status: 'submitted', submittedAtMs: 77, score: { percent: 33 } })
    expect(result.current.boardPoints).toBe(53)
    // A server that does not send points yet.
    const again = await startHook('exam', served())
    svc.submitAttempt.mockResolvedValueOnce({ ok: true, data: { ...marked, boardPoints: undefined } })
    await act(async () => { await again.result.current.submit({ questions: QUESTIONS }) })
    expect(again.result.current.boardPoints).toBeNull()
  })
})

describe('the clock running out while a hand-in is waiting', () => {
  it('hands the exam in once and keeps the points', async () => {
    const { result } = await startHook('exam', served())
    let reply
    svc.submitAttempt.mockImplementationOnce(() => new Promise((resolve) => { reply = resolve }))
    svc.submitAttempt.mockResolvedValue({ ok: true, data: { attemptId: 'a1', status: 'submitted', rows: [] } })
    let tapped
    let timeUp
    await act(async () => {
      tapped = result.current.submit({ questions: QUESTIONS })
      timeUp = await result.current.submit({ questions: QUESTIONS })
    })
    expect(timeUp.ok).toBe(false)
    expect(svc.submitAttempt).toHaveBeenCalledTimes(1)
    await act(async () => {
      reply({ ok: true, data: { attemptId: 'a1', status: 'submitted', rows: [], boardPoints: 53 } })
      await tapped
    })
    expect(result.current.boardPoints).toBe(53)
  })

  it('can be handed in again after the first try fails', async () => {
    const { result } = await startHook('exam', served())
    svc.submitAttempt.mockResolvedValueOnce({ ok: false, reason: 'offline' })
    svc.submitAttempt.mockResolvedValueOnce({ ok: true, data: { attemptId: 'a1', status: 'submitted', rows: [] } })
    await act(async () => { await result.current.submit({ questions: QUESTIONS }) })
    let again
    await act(async () => { again = await result.current.submit({ questions: QUESTIONS }) })
    expect(again.ok).toBe(true)
  })
})

describe('a finished paper opened again', () => {
  it('sends nothing and leaves the device copy of a run alone', async () => {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify({ attemptId: 'a9', mode: 'exam', answers: { q1: 1 } }))
    const { result } = renderHook(() => usePaperQuizAttempt({ paperId: 'p1', uid: 'u1' }))
    act(() => {
      result.current.review({
        mode: 'exam', questions: QUESTIONS, answers: { q1: 0 }, marked: { rows: [], percent: 60 }, timeUsedSec: 5,
      })
    })
    expect(result.current.marked.percent).toBe(60)
    expect(result.current.finishReason).toBe('review')
    act(() => { result.current.startFixup(['q2']) })
    expect(result.current.isFixup).toBe(true)
    expect(result.current.questions.map((q) => q.id)).toEqual(['q2'])
    act(() => { result.current.reset() })
    expect(result.current.isFixup).toBe(false)
    expect(window.localStorage.getItem(LOCAL_KEY)).not.toBeNull()
    expect(svc.submitAttempt).not.toHaveBeenCalled()
    expect(svc.patchAttempt).not.toHaveBeenCalled()
    expect(svc.savePracticeProgress).not.toHaveBeenCalled()
  })
})

describe('a hand-in that could not be marked', () => {
  it('is reported to the exam screen, with the answers kept', async () => {
    const { result } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[0], index: 1 }) })
    svc.submitAttempt.mockResolvedValueOnce({ ok: false, reason: 'offline', data: {} })
    let out
    await act(async () => { out = await result.current.submit({ questions: QUESTIONS }) })
    expect(out.ok).toBe(false)
    expect(result.current.submitError).toMatch(/Try again/)
    expect(result.current.startError).toBe('')
    expect(result.current.answers).toEqual({ q1: 1 })

    svc.submitAttempt.mockResolvedValueOnce({
      ok: true,
      data: { status: 'submitted', rows: [], questions: [], timeUsedSec: 60, boardNote: 'not-first-try' },
    })
    await act(async () => { out = await result.current.submit({ questions: QUESTIONS }) })
    expect(out.ok).toBe(true)
    expect(result.current.submitError).toBe('')
    expect(result.current.boardNote).toBe('not-first-try')
    expect(svc.submitAttempt).toHaveBeenLastCalledWith({ attemptId: 'a1', answers: { q1: 1 } })
  })
})

describe('practice progress', () => {
  it('is recorded as the learner goes: the whole run, the question\'s place, throttled', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', attemptId: 'pr1' }))
    act(() => { result.current.choose({ question: QUESTIONS[0], index: 0, reveal: true }) })
    act(() => { result.current.choose({ question: QUESTIONS[1], index: 1, reveal: true }) })
    expect(svc.savePracticeProgress).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(5000) })
    expect(svc.savePracticeProgress).toHaveBeenCalledTimes(1)
    expect(svc.savePracticeProgress).toHaveBeenCalledWith({
      paperId: 'p1', lastQuestionN: 2, answered: { q1: 0, q2: 1 }, replace: true, finished: false,
    })
  })

  it('a finished run is closed and marked finished, so the next Practice starts fresh', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', attemptId: 'pr1' }))
    act(() => {
      QUESTIONS.forEach((q) => result.current.choose({ question: q, index: 0, reveal: true }))
    })
    await act(async () => { await result.current.submit({ questions: QUESTIONS }) })
    expect(svc.abandonAttempt).toHaveBeenCalledWith({ attemptId: 'pr1', completed: true })
    expect(svc.savePracticeProgress).toHaveBeenLastCalledWith({
      paperId: 'p1', lastQuestionN: 3, answered: { q1: 0, q2: 0, q3: 0 }, replace: true, finished: true,
    })
    expect(svc.submitAttempt).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(LOCAL_KEY)).toBeNull()
  })

  it('a fix-up run touches neither the cursor nor the device copy', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', attemptId: 'pr1' }))
    await act(async () => { await result.current.submit({ questions: QUESTIONS }) })
    svc.savePracticeProgress.mockClear()
    act(() => { result.current.startFixup(['q2']) })
    act(() => { result.current.choose({ question: QUESTIONS[1], index: 1, reveal: true }) })
    act(() => { vi.advanceTimersByTime(6000) })
    expect(svc.savePracticeProgress).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(LOCAL_KEY)).toBeNull()
  })
})

describe('an exam and a practice run on one paper', () => {
  it('sitting the exam leaves the practice copy on the device', async () => {
    const practiceCopy = JSON.stringify({ attemptId: 'pr1', mode: 'practice', answers: { q1: 0 }, savedAtMs: 5 })
    // Saved by an older build, under the key both modes used to share.
    window.localStorage.setItem(LOCAL_KEY, practiceCopy)
    const { result } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[1], index: 1 }) })
    expect(JSON.parse(window.localStorage.getItem(LOCAL_KEY)).answers).toEqual({ q2: 1 })
    expect(window.localStorage.getItem(`${LOCAL_KEY}:practice`)).toBe(practiceCopy)
  })

  it('trying the paper again after a fix-up set keeps the practice copy', async () => {
    const practiceCopy = JSON.stringify({ attemptId: 'pr1', mode: 'practice', answers: { q1: 0 } })
    window.localStorage.setItem(`${LOCAL_KEY}:practice`, practiceCopy)
    const { result } = await startHook('exam', served())
    act(() => { result.current.startFixup(['q2']) })
    act(() => { result.current.reset() })
    expect(window.localStorage.getItem(`${LOCAL_KEY}:practice`)).toBe(practiceCopy)
  })

  it('practice opened offline carries on from the device copy', async () => {
    window.localStorage.setItem(`${LOCAL_KEY}:practice`, JSON.stringify({ attemptId: 'pr1', mode: 'practice', answers: { q1: 0 } }))
    const { result } = await startHook('practice', { ok: false, reason: 'offline', data: {} })
    expect(result.current.answers).toEqual({ q1: 0 })
    expect(result.current.resumed).toBe(true)
  })
})

describe('leaving an exam with "don\'t count this" while offline', () => {
  it('is sent again before the next start, and blocks an exam until it lands', async () => {
    const { result } = await startHook('exam', served())
    svc.abandonAttempt.mockResolvedValueOnce({ ok: false, reason: 'offline', data: {} })
    await act(async () => { await result.current.abandon() })
    expect(result.current.answers).toEqual({})

    const begin = () => result.current.start({ mode: 'exam', strictForward: false, questions: QUESTIONS, freeSet: null, unlocked: true })
    svc.startAttempt.mockClear()
    svc.abandonAttempt.mockResolvedValueOnce({ ok: false, reason: 'offline', data: {} })
    let out
    await act(async () => { out = await begin() })
    expect(out.ok).toBe(false)
    expect(svc.startAttempt).not.toHaveBeenCalled()

    svc.startAttempt.mockResolvedValueOnce(served({ attemptId: 'a2' }))
    await act(async () => { out = await begin() })
    expect(out.ok).toBe(true)
    expect(svc.abandonAttempt).toHaveBeenLastCalledWith({ attemptId: 'a1' })
    // Told once: nothing left to send.
    svc.abandonAttempt.mockClear()
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(svc.abandonAttempt).not.toHaveBeenCalled()
  })
})

describe('leaving an exam for now', () => {
  it('sends the last tap, ends nothing, and hands back what the cover shows', async () => {
    const { result } = await startHook('exam', served())
    act(() => { result.current.choose({ question: QUESTIONS[0], index: 0 }) })
    let run
    act(() => { run = result.current.leaveForNow() })
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q1: 0 }, flags: undefined })
    expect(svc.abandonAttempt).not.toHaveBeenCalled()
    expect(run).toMatchObject({ id: 'a1', answered: 1 })
    expect(run.expiresAtMs).toBeGreaterThan(Date.now())
  })
})

describe('practice again from question 1', () => {
  const options = { strictForward: false, questions: QUESTIONS, freeSet: null, unlocked: true }

  it('empties the account copy and closes its open run before starting afresh', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', answers: { q1: 0 } }))
    svc.startAttempt
      .mockResolvedValueOnce(served({ mode: 'practice', answers: { q1: 0 }, resumed: true }))
      .mockResolvedValueOnce(served({ mode: 'practice', attemptId: 'a2' }))
    let out
    await act(async () => { out = await result.current.startAgain(options) })
    expect(svc.savePracticeProgress).toHaveBeenCalledWith({ paperId: 'p1', lastQuestionN: 0, answered: {}, replace: true, finished: false })
    expect(svc.abandonAttempt).toHaveBeenCalledWith({ attemptId: 'a1' })
    expect(out.ok).toBe(true)
    expect(result.current.answers).toEqual({})
    expect(result.current.currentIndex).toBe(0)
  })

  it('changes nothing on the device when the server cannot be reached', async () => {
    const { result } = await startHook('practice', served({ mode: 'practice', answers: { q1: 0 } }))
    const before = result.current.practicePlace({ questions: QUESTIONS, freeSet: null, unlocked: true })
    expect(before).toEqual({ question: 2, answered: 1 })
    svc.savePracticeProgress.mockResolvedValueOnce({ ok: false, reason: 'offline' })
    let out
    await act(async () => { out = await result.current.startAgain(options) })
    expect(out.ok).toBe(false)
    expect(result.current.startError).toMatch(/You can still carry on/)
    expect(result.current.practicePlace({ questions: QUESTIONS, freeSet: null, unlocked: true })).toEqual(before)
  })
})

describe('a visitor practising without an account', () => {
  const VISITOR_KEY = 'zedexams:paperQuizRun:p1:anon:practice'
  const DONE_KEY = 'zedexams:paperQuizDone:p1:anon'
  const start = { mode: 'practice', strictForward: false, questions: QUESTIONS, freeSet: null, unlocked: false }
  const visit = (props = { paperId: 'p1', uid: null }) => renderHook((p) => usePaperQuizAttempt(p), { initialProps: props })

  it('starts from the phone at once, and never asks the server', async () => {
    const { result } = visit()
    await act(async () => { await result.current.start(start) })
    expect(result.current.ready).toBe(true)
    act(() => result.current.choose({ question: QUESTIONS[0], index: 1, reveal: true }))
    expect(JSON.parse(localStorage.getItem(VISITOR_KEY)).answers).toEqual({ q1: 1 })
    Object.values(svc).forEach((fn) => expect(fn).not.toHaveBeenCalled())
  })

  it('keeps the finished run until the next one has an answer', async () => {
    const { result } = visit()
    await act(async () => { await result.current.start(start) })
    act(() => result.current.choose({ question: QUESTIONS[0], index: 0, reveal: true }))
    act(() => result.current.choose({ question: QUESTIONS[1], index: 0, reveal: true }))
    act(() => result.current.choose({ question: QUESTIONS[2], index: 0, reveal: true }))
    await act(async () => { await result.current.submit({ questions: QUESTIONS }) })
    expect(localStorage.getItem(VISITOR_KEY)).toBeNull()
    expect(result.current.lastDone()).toMatchObject({ finished: true, right: 2, total: 3, answered: { q1: 0, q2: 0, q3: 0 } })

    act(() => result.current.reset())
    await act(async () => { await result.current.start(start) })
    expect(localStorage.getItem(DONE_KEY)).not.toBeNull()
    act(() => result.current.choose({ question: QUESTIONS[0], index: 1, reveal: true }))
    expect(result.current.lastDone()).toBeNull()
  })

  it('the account they make carries the run on, once, and the server\'s own answers win', async () => {
    localStorage.setItem(VISITOR_KEY, JSON.stringify({ attemptId: null, mode: 'practice', answers: { q1: 1, q2: 1 }, savedAtMs: Date.now() - 60_000 }))
    const user = { uid: 'new', metadata: { creationTime: new Date().toUTCString() } }
    const { result } = visit({ paperId: 'p1', uid: 'new', user })
    expect(result.current.practicePlace({ questions: QUESTIONS, freeSet: null, unlocked: false })).toEqual({ question: 3, answered: 2 })
    expect(localStorage.getItem(VISITOR_KEY)).toBeNull()

    svc.startAttempt.mockResolvedValueOnce(served({ mode: 'practice', answers: { q1: 0 }, updatedAtMs: Date.now() - 3_600_000 }))
    await act(async () => { await result.current.start(start) })
    expect(result.current.answers).toEqual({ q1: 0, q2: 1 })
  })

  it('an account that was here before the visitor never gets the answers', () => {
    localStorage.setItem(VISITOR_KEY, JSON.stringify({ attemptId: null, mode: 'practice', answers: { q1: 1 }, savedAtMs: Date.now() }))
    const user = { uid: 'old', metadata: { creationTime: 'Mon, 02 Mar 2026 08:00:00 GMT' } }
    const { result } = visit({ paperId: 'p1', uid: 'old', user })
    expect(result.current.practicePlace({ questions: QUESTIONS, freeSet: null, unlocked: false })).toBeNull()
    expect(localStorage.getItem(VISITOR_KEY)).not.toBeNull()
  })
})

describe('an exam answered without internet', () => {
  const MIN = 60_000
  const onServer = (over) => ({
    data: () => ({ mode: 'exam', status: 'in_progress', answers: { q1: 0 }, expiresAtMs: Date.now() - MIN, ...over }),
  })
  const keepRun = (over) => window.localStorage.setItem(LOCAL_KEY, JSON.stringify({
    attemptId: 'a1', mode: 'exam', answers: { q1: 0, q2: 1, q3: 0 }, savedAtMs: Date.now() - 5 * MIN,
    expiresAtMs: Date.now() - MIN, clockOffsetMs: 0, ...over,
  }))
  const marked = { ok: true, data: { status: 'expired', bySection: [{}], score: { right: 3, total: 3, percent: 100 } } }
  const open = async () => {
    const hook = renderHook(() => usePaperQuizAttempt({ paperId: 'p1', uid: 'u1' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    return hook
  }

  it('is handed in with every answer when the paper opens, and counted once', async () => {
    keepRun()
    const counted = []
    subscribePaperExamMarked((e) => counted.push(e))
    fire.getDocFromServer.mockResolvedValue(onServer())
    svc.submitAttempt.mockResolvedValue(marked)
    const { result } = await open()
    expect(svc.submitAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q2: 1, q3: 0 } })
    expect(result.current.settled).toEqual({ marked: true, words: 'Your exam time ran out. We handed in your 3 answers. You got 3 of 3.' })
    expect(window.localStorage.getItem(LOCAL_KEY)).toBeNull()
    expect(counted).toHaveLength(1)
  })

  it('waits for the internet, and Start does not open a new exam in front of it', async () => {
    goOnline(false)
    keepRun()
    const { result } = await open()
    expect(result.current.settled.words).toMatch(/Your 3 answers are safe on this phone/)
    await act(async () => { await result.current.start({ mode: 'exam', questions: QUESTIONS, unlocked: true }) })
    expect(svc.startAttempt).not.toHaveBeenCalled()
    // Its time is over, so there is nothing to carry on.
    expect(result.current.startError).toMatch(/hand in your last exam/)

    goOnline(true)
    fire.getDocFromServer.mockResolvedValue(onServer())
    svc.submitAttempt.mockResolvedValue(marked)
    let out
    await act(async () => { out = await result.current.start({ mode: 'exam', questions: QUESTIONS, unlocked: true }) })
    expect(svc.submitAttempt).toHaveBeenCalledTimes(1)
    // Their old exam was marked: no new clock is started on them by surprise.
    expect(out).toEqual({ ok: false, marked: true })
    expect(svc.startAttempt).not.toHaveBeenCalled()
  })

  it('keeps the answers when the hand-in does not get through', async () => {
    keepRun()
    fire.getDocFromServer.mockResolvedValue(onServer())
    svc.submitAttempt.mockResolvedValue({ ok: false, reason: 'offline' })
    await open()
    expect(JSON.parse(window.localStorage.getItem(LOCAL_KEY)).answers).toEqual({ q1: 0, q2: 1, q3: 0 })
  })

  it('that is still running is not handed in: only its answers go', async () => {
    keepRun({ expiresAtMs: Date.now() + 30 * MIN })
    fire.getDocFromServer.mockResolvedValue(onServer({ expiresAtMs: Date.now() + 30 * MIN }))
    await open()
    expect(svc.submitAttempt).not.toHaveBeenCalled()
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q2: 1, q3: 0 } })
  })

  it('of a phone whose slow clock was put right is not handed in while time is left', async () => {
    const end = Date.now() + 50 * MIN
    keepRun({ expiresAtMs: end, clockOffsetMs: 180 * MIN })
    fire.getDocFromServer
      .mockResolvedValueOnce(onServer({ expiresAtMs: end }))
      .mockResolvedValue(onServer({ expiresAtMs: end, updatedAt: { toMillis: () => Date.now() } }))
    await open()
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q2: 1, q3: 0 } })
    expect(svc.submitAttempt).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(LOCAL_KEY)).not.toBeNull()
  })

  it('of a phone that is still slow is handed in once the server says the time is over', async () => {
    const end = Date.now() + 50 * MIN
    keepRun({ expiresAtMs: end, clockOffsetMs: 180 * MIN })
    fire.getDocFromServer
      .mockResolvedValueOnce(onServer({ expiresAtMs: end }))
      .mockResolvedValue(onServer({ expiresAtMs: end, updatedAt: { toMillis: () => end + 130 * MIN } }))
    svc.submitAttempt.mockResolvedValue(marked)
    const { result } = await open()
    expect(svc.submitAttempt).toHaveBeenCalledTimes(1)
    expect(result.current.settled.marked).toBe(true)
  })

  it('that was closed with fewer answers says so, and sends nothing', async () => {
    keepRun()
    fire.getDocFromServer.mockResolvedValue(onServer({ status: 'expired', bySection: [{}], score: { right: 1, total: 3, percent: 33 } }))
    const { result } = await open()
    expect(svc.submitAttempt).not.toHaveBeenCalled()
    expect(result.current.settled.words).toMatch(/before 2 answers on this phone reached us, so they were not counted. You got 1 of 3/)
  })

  it('belongs to one child: another one signed in here sends nothing', async () => {
    keepRun()
    expect(await settleDeviceExams('u2')).toEqual([])
    expect(fire.getDocFromServer).not.toHaveBeenCalled()
  })

  it('stays on the phone when another child signs in half way', async () => {
    const key = (paper) => `zedexams:paperQuizRun:${paper}:u1`
    for (const paper of ['p1', 'p2']) {
      window.localStorage.setItem(key(paper), JSON.stringify({
        attemptId: `a-${paper}`, mode: 'exam', answers: { q1: 0 }, savedAtMs: Date.now() - 5 * MIN, expiresAtMs: Date.now() - MIN, clockOffsetMs: 0,
      }))
    }
    fire.getDocFromServer.mockResolvedValue(onServer({ answers: {} }))
    svc.submitAttempt.mockImplementation(async () => { signedIn.currentUser = { uid: 'u2' }; return marked })
    await settleDeviceExams('u1')
    expect(svc.submitAttempt).toHaveBeenCalledTimes(1)
    expect(['p1', 'p2'].filter((paper) => window.localStorage.getItem(key(paper)))).toHaveLength(1)

    // Refused because the account changed while the call was on its way.
    signedIn.currentUser = { uid: 'u1' }
    svc.submitAttempt.mockResolvedValue({ ok: false, reason: 'needs_full_paper' })
    await settleDeviceExams('u1')
    expect(svc.submitAttempt).toHaveBeenCalledTimes(2)
    expect(['p1', 'p2'].filter((paper) => window.localStorage.getItem(key(paper)))).toHaveLength(1)
  })

  it('says the time is up, on the first try, when the clock ran out without internet', async () => {
    const hook = await startHook('exam', served())
    act(() => { hook.result.current.choose({ question: QUESTIONS[0], index: 1 }) })
    svc.submitAttempt.mockResolvedValue({ ok: false, reason: 'offline' })
    // The clock on screen shows 0:00 up to a second before the exam's own end.
    vi.setSystemTime(Date.now() + 3_600_000 - 400)
    await act(async () => { await hook.result.current.submit({ questions: QUESTIONS }) })
    expect(hook.result.current.submitError).toMatch(/^Time is up, but there is no internet/)
  })

  it('takes no answer after the time is over', async () => {
    const hook = await startHook('exam', served())
    act(() => { hook.result.current.choose({ question: QUESTIONS[0], index: 1 }) })
    vi.setSystemTime(Date.now() + 2 * 3_600_000)
    act(() => { hook.result.current.choose({ question: QUESTIONS[1], index: 1 }) })
    expect(hook.result.current.answers).toEqual({ q1: 1 })
  })

  it('sends the taps that did not get through as soon as the internet is back', async () => {
    const hook = await startHook('exam', served())
    svc.patchAttempt.mockResolvedValueOnce({ ok: false, reason: 'offline' })
    act(() => { hook.result.current.choose({ question: QUESTIONS[0], index: 1 }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    svc.patchAttempt.mockClear()
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(svc.patchAttempt).toHaveBeenCalledWith({ attemptId: 'a1', answers: { q1: 1 }, flags: undefined })
  })
})
