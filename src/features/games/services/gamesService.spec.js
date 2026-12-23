import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map() // 'collection/id' -> data
const agg = { total: 0, fail: false }
const auth = { currentUser: { uid: 'u1' } }
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => name,
  doc: (_db, col, id) => `${col}/${id}`,
  getDoc: vi.fn(),
  getDocs: async (name) => ({
    docs: [...store.entries()].filter(([k]) => k.startsWith(`${name}/`))
      .map(([k, v]) => ({ id: k.split('/')[1], data: () => v })),
  }),
  query: (name) => name,
  where: () => null,
  orderBy: () => null,
  limit: () => null,
  addDoc: vi.fn(),
  serverTimestamp: () => 'TS',
  sum: (field) => field,
  getAggregateFromServer: async () => {
    if (agg.fail) throw new Error('needs index')
    return { data: () => ({ total: agg.total }) }
  },
  runTransaction: async (_db, run) => run({
    get: async (ref) => ({ exists: () => store.has(ref), data: () => store.get(ref) }),
    set: (ref, data) => store.set(ref, data),
    update: (ref, data) => store.set(ref, { ...store.get(ref), ...data }),
    delete: (ref) => store.delete(ref),
  }),
}))
vi.mock('../../../firebase/config', () => ({ db: {}, get auth() { return auth } }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../utils/learningDay', () => ({ recordLearning: vi.fn() }))

const { listGameTombstonesForAdmin, readRoundBaseline, readRoundOutcome, setGameActive } = await import('./gamesService.js')
const { loadDeletedGameIds } = await import('../../../utils/gameTombstones.js')

beforeEach(() => {
  store.clear()
  agg.total = 0
  agg.fail = false
})

describe('setGameActive', () => {
  it('hides the bundled copy of a deactivated game, and brings it back on activate', async () => {
    store.set('games/g1', { title: 'Times tables', type: 'timed_quiz', grade: 7, subject: 'mathematics' })
    expect((await setGameActive('g1', false)).outcome).toBe('ok')
    expect([...await loadDeletedGameIds()]).toEqual(['g1'])
    // The fields firestore.rules requires of the document.
    expect(store.get('gameTombstones/g1')).toMatchObject({ gameId: 'g1', gameTitle: 'Times tables', deletedAt: 'TS', deletedBy: 'u1' })
    // Not a deletion: the importer must not list it as one.
    expect(await listGameTombstonesForAdmin()).toEqual({})

    expect((await setGameActive('g1', true)).outcome).toBe('ok')
    expect([...await loadDeletedGameIds()]).toEqual([])
  })
})

describe('round progression', () => {
  it('uses every point ever saved, so a finished round never lowers the level', async () => {
    agg.total = 5000 // far more than the newest 40 rounds would add up to
    const baseline = await readRoundBaseline('g1')
    expect(baseline.beforeTotal).toBe(5000)
    const { levelChange } = await readRoundOutcome({ score: 0, baseline })
    expect(levelChange?.leveledUp ?? false).toBe(false)
  })

  it('falls back to the recent rounds when the total cannot be read', async () => {
    agg.fail = true
    store.set('scores/a', { gameId: 'g1', score: 30 })
    store.set('scores/b', { gameId: 'g1', score: 20 })
    expect((await readRoundBaseline('g1')).beforeTotal).toBe(50)
  })
})
