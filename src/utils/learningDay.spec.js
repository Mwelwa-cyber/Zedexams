// recordLearningDay — the write behind the learning-days streak. The rule is
// node-tested in scripts/test-gamification-core.mjs; this covers the wrapper:
// one write a day per device, never a throw, nothing when signed out.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ auth: { currentUser: { uid: 'u1' } }, stored: null, sets: [], fail: false }))

vi.mock('../firebase/config', () => ({ auth: h.auth, db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ path: `${col}/${id}` }),
  serverTimestamp: () => 'SERVER_TIME',
  runTransaction: async (_db, fn) => {
    if (h.fail) throw Object.assign(new Error('offline'), { code: 'unavailable' })
    return fn({
      get: async () => ({ exists: () => h.stored != null, data: () => h.stored }),
      set: (ref, data, opts) => { h.sets.push({ ref, data, opts }) },
    })
  },
}))

import { recordLearningDay } from './learningDay'

// Midday UTC, so the Lusaka day is the same calendar day.
const at = (ymd) => new Date(`${ymd}T10:00:00Z`)

beforeEach(() => {
  window.localStorage.clear()
  h.auth.currentUser = { uid: 'u1' }
  h.stored = null
  h.sets = []
  h.fail = false
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('recordLearningDay', () => {
  it('starts a streak at 1 on the learner’s own document', async () => {
    const res = await recordLearningDay({ now: at('2026-12-13') })
    expect(res).toMatchObject({ ok: true, streak: 1 })
    expect(h.sets).toHaveLength(1)
    expect(h.sets[0].ref.path).toBe('learnerStats/u1')
    expect(h.sets[0].opts).toEqual({ merge: true })
    expect(h.sets[0].data).toMatchObject({
      userId: 'u1', currentStreak: 1, longestStreak: 1, lastActivityDate: '2026-12-13', updatedAt: 'SERVER_TIME',
    })
  })

  it('reaches Firestore once a day per device', async () => {
    await recordLearningDay({ now: at('2026-12-13') })
    const again = await recordLearningDay({ now: at('2026-12-13') })
    expect(again).toMatchObject({ ok: true, skipped: 'already_counted' })
    expect(h.sets).toHaveLength(1)
  })

  it('writes nothing when another device already counted today', async () => {
    h.stored = { currentStreak: 4, longestStreak: 4, lastActivityDate: '2026-12-13' }
    const res = await recordLearningDay({ now: at('2026-12-13') })
    expect(res).toMatchObject({ ok: true, streak: 4 })
    expect(h.sets).toHaveLength(0)
  })

  it('forgives one missed day', async () => {
    h.stored = { currentStreak: 4, longestStreak: 4, lastActivityDate: '2026-12-11' }
    const res = await recordLearningDay({ now: at('2026-12-13') })
    expect(res).toMatchObject({ ok: true, forgiven: true, streak: 5 })
    expect(h.sets[0].data.streakForgivenOn).toBe('2026-12-12')
  })

  it('does nothing when signed out', async () => {
    h.auth.currentUser = null
    expect(await recordLearningDay({ now: at('2026-12-13') })).toEqual({ ok: false, skipped: 'signed_out' })
    expect(h.sets).toHaveLength(0)
  })

  it('never throws, and tries again later after a failed write', async () => {
    h.fail = true
    expect(await recordLearningDay({ now: at('2026-12-13') })).toEqual({ ok: false, skipped: 'failed' })
    h.fail = false
    expect(await recordLearningDay({ now: at('2026-12-13') })).toMatchObject({ ok: true, streak: 1 })
  })
})
