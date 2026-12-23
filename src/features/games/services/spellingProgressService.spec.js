import { beforeEach, describe, expect, it, vi } from 'vitest'

// The server's documents, by uid, and what the next read should do.
const server = new Map()
let readFails = false
let nextRead = null // when set, the next read waits for it
const auth = { currentUser: null }
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  doc: (_db, _col, uid) => uid,
  getDoc: async (uid) => {
    if (readFails) throw new Error('unavailable')
    const wait = nextRead
    nextRead = null
    if (wait) await wait
    return { exists: () => server.has(uid), data: () => server.get(uid) }
  },
  getDocs: vi.fn(),
  limit: vi.fn(),
  query: vi.fn(),
  setDoc: async (uid, data) => { server.set(uid, JSON.parse(JSON.stringify(data))) },
  serverTimestamp: () => 'TS',
}))
vi.mock('../../../firebase/config', () => ({ db: {}, get auth() { return auth } }))

const { deviceKey, loadSpellingProgress, saveSpellingProgress } = await import('./spellingProgressService.js')

const GAME = 'g'
const signIn = (uid) => { auth.currentUser = uid ? { uid } : null }

beforeEach(() => {
  server.clear()
  localStorage.clear()
  readFails = false
  nextRead = null
  signIn(null)
})

describe('spelling progress on a shared phone', () => {
  it('never gives one learner the practice of the last one', async () => {
    signIn('A')
    await saveSpellingProgress(GAME, { stars: { 1: 3 } })
    signIn('B')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({})
    await saveSpellingProgress(GAME, { stars: { 2: 1 } })
    expect(server.get('B').stars).toEqual({ 2: 1 })
    signIn('A')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 1: 3 })
  })

  it('carries signed-out work into the first account only', async () => {
    await saveSpellingProgress(GAME, { stars: { 1: 2 } })
    signIn('A')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 1: 2 })
    signIn('B')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({})
  })

  it('does not merge the old ownerless record into an account that has its own', async () => {
    localStorage.setItem(deviceKey(GAME), JSON.stringify({ stars: { 5: 3 } }))
    server.set('A', { stars: { 1: 1 } })
    signIn('A')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 1: 1 })
    signIn('B')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({})
  })

  it('gives the old ownerless record to an account with nothing saved yet', async () => {
    localStorage.setItem(deviceKey(GAME), JSON.stringify({ stars: { 5: 3 } }))
    signIn('A')
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 5: 3 })
  })
})

describe('saving when the server cannot be read', () => {
  it('writes nothing over the server record, and keeps the work on the device', async () => {
    server.set('A', { stars: { 1: 3, 2: 3 } })
    signIn('A')
    readFails = true
    expect(await saveSpellingProgress(GAME, { stars: { 3: 1 } })).toBe(false)
    expect(server.get('A')).toEqual({ stars: { 1: 3, 2: 3 } })
    readFails = false
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 1: 3, 2: 3, 3: 1 })
  })
})

describe('saves that overlap', () => {
  it('keeps the device copy when a stage is started before the record has loaded', async () => {
    signIn('A')
    await saveSpellingProgress(GAME, { stars: { 1: 3 } })
    readFails = true
    await saveSpellingProgress(GAME, { stars: {}, pool: {} }) // the screen's blank record
    expect((await loadSpellingProgress(GAME)).progress.stars).toEqual({ 1: 3 })
  })

  it('a slow earlier save does not undo the finished stage a later one stored', async () => {
    signIn('A')
    let release
    nextRead = new Promise((resolve) => { release = resolve })
    const resume = { stage: 1, runId: 'r1', session: 's1', words: ['CAT', 'DOG'], index: 1, startedAtMs: 5 }
    const slow = saveSpellingProgress(GAME, { stars: {}, resume })
    await saveSpellingProgress(GAME, { stars: { 1: 3 }, resume: null, settledRuns: ['r1'] })
    release()
    await slow
    expect(server.get('A').stars).toEqual({ 1: 3 })
    expect(server.get('A').resume ?? null).toBeNull()
  })
})
