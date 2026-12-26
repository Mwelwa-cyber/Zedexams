// recordLearning — the write behind the streak and the XP. The rules are
// node-tested in scripts/test-gamification-core.mjs; this covers the wrapper:
// one transaction on the learner's own document, the message it publishes,
// never a throw, nothing when signed out.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ auth: { currentUser: { uid: 'u1' } }, stored: null, sets: [], fail: false }))

vi.mock('../firebase/config', () => ({ auth: h.auth, db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ path: `${col}/${id}` }),
  serverTimestamp: () => 'SERVER_TIME',
  runTransaction: async (_db, fn) => {
    if (h.fail) throw Object.assign(new Error('offline'), { code: 'unavailable' })
    return fn({
      get: async () => ({ exists: () => h.stored != null, data: () => h.stored }),
      // Behave like merge:true so a second call reads what the first wrote.
      set: (ref, data, opts) => { h.sets.push({ ref, data, opts }); h.stored = { ...(h.stored || {}), ...data } },
    })
  },
}))

const phone = vi.hoisted(() => ({ widget: null }))
vi.mock('./runtime', () => ({
  isNativePlatform: () => Boolean(phone.widget),
  nativePlugin: (name) => (name === 'ZedStudyWidget' ? phone.widget : null),
}))

import { recordLearning, learningKey, sendWaitingLearning } from './learningDay'
import { clearStudyWidget, saveStudyWidget } from './studyWidgetBridge'
import { resetLearningMoments, subscribeLearningMoments } from '../shared/utils/learningMoments'
import { resetLearnerWins, subscribeLearnerWins } from '../shared/utils/learnerWins'

// Midday UTC, so the Lusaka day is the same calendar day.
const at = (ymd) => new Date(`${ymd}T10:00:00Z`)
let said

beforeEach(() => {
  h.auth.currentUser = { uid: 'u1' }
  h.stored = null
  h.sets = []
  h.fail = false
  said = []
  resetLearningMoments()
  subscribeLearningMoments((m) => said.push(m))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('learningKey', () => {
  it('pays a quiz and a game once a day, a note once, the Daily Quiz once per date', () => {
    expect(learningKey('quiz', 'q1', '2026-12-13')).toBe('quiz:q1:2026-12-13')
    expect(learningKey('game', 'g1', '2026-12-13')).toBe('game:g1:2026-12-13')
    expect(learningKey('note', 'n1', '2026-12-13')).toBe('note:n1')
    expect(learningKey('daily_quiz', null, '2026-12-13')).toBe('daily_quiz:2026-12-13')
    expect(learningKey('paper', 'a1', '2026-12-13')).toBe('paper:a1')
    expect(learningKey('quiz', null, '2026-12-13')).toBeNull()
  })
})

describe('recordLearning', () => {
  it('starts the streak and awards XP on the learner’s own document, in one write', async () => {
    const res = await recordLearning({ kind: 'quiz', id: 'q1', percentage: 92, now: at('2026-12-13') })
    expect(res.ok).toBe(true)
    expect(res.envelope).toMatchObject({ xpEarned: 45, streak: 1, firstOfDay: true })
    expect(h.sets).toHaveLength(1)
    expect(h.sets[0].ref.path).toBe('learnerStats/u1')
    expect(h.sets[0].opts).toEqual({ merge: true })
    expect(h.sets[0].data).toMatchObject({
      userId: 'u1', currentStreak: 1, lastActivityDate: '2026-12-13',
      xp: 45, level: 1, xpDay: '2026-12-13', xpToday: 45, updatedAt: 'SERVER_TIME',
    })
    expect(said).toHaveLength(1)
    expect(said[0].tone).toBe('day')
  })

  it('pays the same quiz once a day and writes nothing the second time', async () => {
    await recordLearning({ kind: 'quiz', id: 'q1', percentage: 92, now: at('2026-12-13') })
    const again = await recordLearning({ kind: 'quiz', id: 'q1', percentage: 100, now: at('2026-12-13') })
    expect(again.envelope).toMatchObject({ xpEarned: 0, repeat: true })
    expect(h.sets).toHaveLength(1)
    expect(said).toHaveLength(1)
  })

  it('a later activity the same day adds XP and says so', async () => {
    await recordLearning({ kind: 'quiz', id: 'q1', percentage: 92, now: at('2026-12-13') })
    await recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-13') })
    expect(h.sets).toHaveLength(2)
    expect(h.stored).toMatchObject({ xp: 65, xpToday: 65, currentStreak: 1 })
    expect(said[1]).toEqual({ tone: 'xp', text: '+20 XP. 35 to Level 2.' })
  })

  it('tells the learner when a missed day was forgiven', async () => {
    h.stored = { currentStreak: 5, longestStreak: 5, lastActivityDate: '2026-12-11' }
    const res = await recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-13') })
    expect(res.envelope).toMatchObject({ forgiven: true, streak: 6 })
    expect(h.sets[0].data).toMatchObject({ currentStreak: 6, streakForgivenOn: '2026-12-12' })
    expect(said[0].tone).toBe('forgiven')
    expect(said[0].text).toMatch(/missed a day.*streak is safe.*6 days in a row/)
  })

  it('publishes the win once: the streak, then the next quiz, never a repeat', async () => {
    const wins = []
    resetLearnerWins()
    subscribeLearnerWins((w) => wins.push(w))
    h.stored = { currentStreak: 2, longestStreak: 2, lastActivityDate: '2026-12-12' }
    await recordLearning({ kind: 'quiz', id: 'q1', percentage: 50, now: at('2026-12-13') })
    await recordLearning({ kind: 'quiz', id: 'q2', percentage: 50, now: at('2026-12-13') })
    await recordLearning({ kind: 'quiz', id: 'q2', percentage: 50, now: at('2026-12-13') })
    expect(wins.map((w) => w.event)).toEqual(['streak_extended', 'quiz_completed'])
    expect(wins[0].streak).toBe(3)
  })

  it('records nothing for work that belongs to another account', async () => {
    const res = await recordLearning({ kind: 'paper', id: 'a1', percentage: 50, uid: 'u2' })
    expect(res).toMatchObject({ ok: false, skipped: 'other_account' })
    expect(h.sets).toHaveLength(0)
    expect((await recordLearning({ kind: 'paper', id: 'a1', percentage: 50, uid: 'u1' })).ok).toBe(true)
  })

  it('does nothing when signed out or for an unknown kind', async () => {
    expect(await recordLearning({ kind: 'cheat', id: 'x' })).toMatchObject({ ok: false, skipped: 'unknown_kind' })
    h.auth.currentUser = null
    expect(await recordLearning({ kind: 'note', id: 'n1' })).toMatchObject({ ok: false, skipped: 'signed_out' })
    expect(h.sets).toHaveLength(0)
    expect(said).toHaveLength(0)
  })

  it('never throws when the write fails, and says nothing', async () => {
    h.fail = true
    await expect(recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-13') })).resolves.toMatchObject({ ok: false, skipped: 'failed' })
    expect(said).toHaveLength(0)
  })
})

describe('without internet', () => {
  const online = (value) => Object.defineProperty(navigator, 'onLine', { value, configurable: true })
  beforeEach(() => { window.localStorage.clear(); online(true) })

  it('keeps the activity and counts it later, on the day it was done', async () => {
    h.stored = { currentStreak: 2, longestStreak: 2, lastActivityDate: '2026-12-11', xp: 10 }
    vi.useFakeTimers({ now: at('2026-12-14') })
    h.fail = true
    await recordLearning({ kind: 'quiz', id: 'q1', percentage: 92, now: at('2026-12-12') })
    await recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-13') })
    expect(said).toEqual([])
    h.fail = false
    await sendWaitingLearning()
    expect(h.stored).toMatchObject({ currentStreak: 4, lastActivityDate: '2026-12-13' })
    expect(said).toHaveLength(1)
    expect(said[0].text).toMatch(/without internet is counted. \+75 XP/)
    // Sent once: nothing is left to send.
    const writes = h.sets.length
    await sendWaitingLearning()
    expect(h.sets).toHaveLength(writes)
    vi.useRealTimers()
  })

  it('counts older days before today, so today does not close the streak in front of them', async () => {
    h.stored = { currentStreak: 2, longestStreak: 2, lastActivityDate: '2026-12-11', xp: 10 }
    vi.useFakeTimers({ now: at('2026-12-13') })
    h.fail = true
    await recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-12') })
    h.fail = false
    await recordLearning({ kind: 'note', id: 'n2', now: at('2026-12-13') })
    expect(h.stored.currentStreak).toBe(4)
    vi.useRealTimers()
  })

  it('does not count one child’s work for another on the same phone', async () => {
    h.fail = true
    await recordLearning({ kind: 'note', id: 'n1' })
    h.fail = false
    h.auth.currentUser = { uid: 'u2' }
    await sendWaitingLearning()
    expect(h.sets).toEqual([])
  })
})

describe('the home screen widget (Android app)', () => {
  const HOME = {
    v: 1, signedIn: true, dayKey: '2026-12-16', weekStart: '2026-12-14', streak: 4, weekDays: 2,
    plan: [{ key: 'note', done: false }, { key: 'quiz', done: false }, { key: 'paper', done: false }], exam: null, slots: [],
  }
  const lastSent = () => JSON.parse(phone.widget.save.mock.calls.at(-1)[0].data)
  beforeEach(() => {
    window.localStorage.clear()
    phone.widget = { save: vi.fn(async () => {}), clear: vi.fn(async () => {}) }
    h.stored = { currentStreak: 4, longestStreak: 4, lastActivityDate: '2026-12-15' }
  })
  afterEach(() => { phone.widget = null })

  it('ticks the plan row and moves the streak without Home being opened', async () => {
    await saveStudyWidget(HOME, 'u1')
    await recordLearning({ kind: 'quiz', id: 'q1', percentage: 80, now: at('2026-12-16') })
    await vi.waitFor(() => expect(phone.widget.save).toHaveBeenCalledTimes(2))
    expect(lastSent()).toMatchObject({ streak: 5, weekDays: 3, plan: [{ done: false }, { key: 'quiz', done: true }, { done: false }] })
  })

  it('never touches another learner’s widget, or one that was emptied', async () => {
    await saveStudyWidget(HOME, 'u2')
    await recordLearning({ kind: 'quiz', id: 'q1', now: at('2026-12-16') })
    await clearStudyWidget()
    await recordLearning({ kind: 'note', id: 'n1', now: at('2026-12-16') })
    await new Promise((r) => { setTimeout(r, 20) })
    expect(phone.widget.save).toHaveBeenCalledTimes(1)
  })
})
