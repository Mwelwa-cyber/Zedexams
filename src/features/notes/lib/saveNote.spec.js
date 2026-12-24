/** The editor's save looks at the stored note first, and never waits offline. */
import { afterEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ stored: null, update: vi.fn(), queued: vi.fn(), runs: 0 }))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()), doc: (_db, ...path) => path.join('/'), updateDoc: h.queued, serverTimestamp: () => 'now',
  runTransaction: async (_db, fn) => {
    h.runs += 1
    return fn({ get: async () => ({ exists: () => Boolean(h.stored), data: () => h.stored }), update: h.update })
  },
}))
const { saveNote, updateNote } = await import('./firestore')

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); h.runs = 0 })

describe('saveNote', () => {
  it('writes in the same step as it looked, never through the offline queue', async () => {
    h.stored = { title: 'Old', subject: 'Mathematics', status: 'draft', blocks: [{ type: 'heading', text: 'Fractions' }] }
    const check = vi.fn()
    await saveNote('n1', { title: ' New ' }, check)
    expect(check).toHaveBeenCalledWith({ id: 'n1', ...h.stored })
    expect(h.update).toHaveBeenCalledWith('lessons/n1', expect.objectContaining({ title: 'New', updatedAt: 'now' }))
    expect(h.update.mock.calls[0][1].searchText).toContain('fractions')
    expect(h.queued).not.toHaveBeenCalled()
  })

  it('writes nothing when the check refuses, or the note is gone', async () => {
    h.stored = { title: 'Old', status: 'published' }
    await expect(saveNote('n1', { title: 'x' }, () => { throw new Error('live') })).rejects.toThrow('live')
    h.stored = null
    await expect(saveNote('n1', { title: 'x' })).rejects.toThrow(/gone/)
    expect(h.update).not.toHaveBeenCalled()
  })

  it('fails at once without internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(saveNote('n1', { title: 'x' })).rejects.toMatchObject({ code: 'unavailable' })
    expect(h.runs).toBe(0)
  })

  it('takes no status, like updateNote', async () => {
    h.stored = { status: 'draft' }
    await expect(saveNote('n1', { status: 'published' })).rejects.toThrow(/publishNote/)
    await expect(updateNote('n1', { status: 'published' })).rejects.toThrow(/publishNote/)
  })
})
