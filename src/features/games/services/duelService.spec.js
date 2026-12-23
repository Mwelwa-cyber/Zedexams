import { describe, it, expect, vi, beforeEach } from 'vitest'

// Order of writes to the learner's own queue doc, against a rule that allows
// create but not update.
const log = []
let exists = false
vi.mock('firebase/firestore', () => ({
  doc: () => ({}),
  getDoc: vi.fn(),
  setDoc: async () => {
    log.push('set')
    if (exists) throw new Error('permission-denied')
    exists = true
  },
  deleteDoc: async () => { log.push('delete'); exists = false },
  onSnapshot: () => { log.push('watch'); return () => {} },
}))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => vi.fn() }))
vi.mock('../../../firebase/config', () => ({ default: {}, db: {}, auth: { currentUser: { uid: 'me' } } }))

const { joinQueue } = await import('./duelService.js')

beforeEach(() => { log.length = 0; exists = false })

describe('joinQueue', () => {
  it('clears an entry left by an earlier visit, then joins', async () => {
    exists = true
    const onError = vi.fn()
    joinQueue({ grade: 7, onError })
    await vi.waitFor(() => expect(log).toEqual(['delete', 'set', 'watch']))
    expect(onError).not.toHaveBeenCalled()
  })

  it('does not join after being cancelled', async () => {
    joinQueue({ grade: 7 })()
    await new Promise((r) => setTimeout(r, 5))
    expect(log).toEqual(['delete', 'delete'])
  })
})
