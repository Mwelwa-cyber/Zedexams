import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDocs = vi.fn()
const count = vi.fn()
const written = []
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal()),
  collection: () => 'bank',
  query: (...parts) => parts.slice(1),
  where: (field, _op, value) => ({ where: field, value }),
  orderBy: (field, dir) => ({ orderBy: field, dir }),
  limit: (n) => ({ limit: n }),
  getDocs: (...a) => getDocs(...a),
  doc: () => 'new row',
  serverTimestamp: () => 'now',
  getCountFromServer: async (parts) => {
    const n = await count(parts.find(p => p.where === 'captureKey').value, parts)
    return { data: () => ({ count: n }) }
  },
  writeBatch: () => ({ set: (_ref, row) => written.push(row), commit: async () => {} }),
}))

const { searchQuestionBank, captureQuestionsToBank } = await import('./questionBankService.js')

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

  it('leaves out Special Papers, a teacher\'s own too', async () => {
    const rows = [['a', 'special-paper-1'], ['b', 'Mathematics'], ['c', 'Special Paper 2']]
    getDocs.mockResolvedValue({ docs: rows.map(([id, subject]) => ({ id, data: () => ({ subject }) })) })
    expect((await searchQuestionBank('u1')).rows.map(r => r.id)).toEqual(['b'])
    expect((await searchQuestionBank('u1', { scope: 'mine' })).rows.map(r => r.id)).toEqual(['b'])
  })

  it('reports any other failure', async () => {
    getDocs.mockRejectedValue(new Error('offline'))
    expect((await searchQuestionBank('u1')).error).toBe('offline')
  })
})

describe('captureQuestionsToBank', () => {
  const paper = ['one', 'two', 'three'].map((text, i) => ({ type: 'mcq', text, options: ['a', 'b'], correctAnswer: 0, _id: `id${i}` }))
  const bank = new Set()
  const save = (questions, opts) => captureQuestionsToBank('u1', questions, { subject: 'Science', grade: '7' }, 'quiz_studio', opts)

  beforeEach(() => {
    written.length = 0
    bank.clear()
    count.mockReset()
    count.mockImplementation(keys => keys.filter(k => bank.has(k)).length)
  })

  it('adds a paper once, and afterwards only the question that changed', async () => {
    expect(await save(paper)).toEqual({ saved: 3, skipped: 0 })
    written.forEach(r => bank.add(r.captureKey))
    expect(await save(paper)).toEqual({ saved: 0, skipped: 3 })
    expect(await save([paper[0], { ...paper[1], correctAnswer: 1 }, paper[2]])).toEqual({ saved: 1, skipped: 2 })
    expect(written).toHaveLength(4)
    expect(JSON.parse(written[3].data)).toMatchObject({ text: 'two', correctAnswer: 1 })
    // Only the teacher's own rows may be counted: the rules refuse anything else.
    for (const [, parts] of count.mock.calls) expect(parts).toContainEqual({ where: 'ownerId', value: 'u1' })
  })

  it('says which quiz question a row comes from', async () => {
    await save(paper, { sourceRef: q => `quizzes/q/questions/${q._id}` })
    expect(written.map(r => r.sourceRef)).toEqual(['quizzes/q/questions/id0', 'quizzes/q/questions/id1', 'quizzes/q/questions/id2'])
  })

  it('keeps every question when the bank cannot be asked', async () => {
    count.mockRejectedValue(new Error('offline'))
    expect(await save(paper)).toEqual({ saved: 3, skipped: 0 })
  })

  it('leaves the import, which checks the whole bank itself, alone', async () => {
    await save(paper, { reviewState: { reviewStatus: 'approved', masterEligible: true } })
    expect(count).not.toHaveBeenCalled()
    expect(written[0]).toMatchObject({ reviewStatus: 'approved', masterEligible: true })
  })
})
