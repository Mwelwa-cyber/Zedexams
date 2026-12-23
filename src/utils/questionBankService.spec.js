import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDocs = vi.fn()
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal()),
  collection: () => 'bank',
  query: (...parts) => parts.slice(1),
  where: (field) => ({ where: field }),
  orderBy: (field, dir) => ({ orderBy: field, dir }),
  limit: (n) => ({ limit: n }),
  getDocs: (...a) => getDocs(...a),
}))

const { searchQuestionBank } = await import('./questionBankService.js')

const snap = (...ids) => ({ docs: ids.map((id, i) => ({ id, data: () => ({ createdAt: { seconds: 100 - i } }) })) })

describe('searchQuestionBank', () => {
  beforeEach(() => { getDocs.mockReset() })

  it('reads the newest rows of both banks and says when older ones were left out', async () => {
    getDocs.mockResolvedValueOnce(snap('a', 'b')).mockResolvedValueOnce(snap('c'))
    const res = await searchQuestionBank('u1', { max: 2 })
    for (const [parts] of getDocs.mock.calls) {
      expect(parts).toContainEqual({ orderBy: 'createdAt', dir: 'desc' })
      expect(parts).toContainEqual({ limit: 2 })
    }
    expect(res.rows).toHaveLength(3)
    expect(res.hasMore).toBe(true)
  })

  it('still answers while the index is being built', async () => {
    getDocs.mockRejectedValueOnce(Object.assign(new Error('index'), { code: 'failed-precondition' }))
      .mockResolvedValue(snap('a'))
    expect(await searchQuestionBank('u1', { scope: 'mine' })).toMatchObject({ rows: [{ id: 'a' }], hasMore: false, error: null })
  })

  it('reports any other failure', async () => {
    getDocs.mockRejectedValue(new Error('offline'))
    expect((await searchQuestionBank('u1')).error).toBe('offline')
  })
})
