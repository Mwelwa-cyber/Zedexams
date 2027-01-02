import { describe, it, expect, vi, beforeEach } from 'vitest'

// A small in-memory questionBank: enough for the sweep's reads and batches.
const store = new Map()
const state = { failCommit: false }
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), where: () => ({}), increment: (n) => n,
  updateDoc: async (id, data) => { store.set(id, { ...store.get(id), ...data }) },
  documentId: () => 'id', serverTimestamp: () => 'now', getCountFromServer: vi.fn(),
  orderBy: () => ({}), limit: (n) => ({ limit: n }), startAfter: (id) => ({ after: id }),
  query: (...parts) => Object.assign({}, ...parts),
  doc: (_db, _c, id) => id,
  getDoc: async (id) => ({ exists: () => store.has(id), id, data: () => store.get(id) }),
  getDocs: async (q) => {
    const docs = [...store.keys()].sort()
      .filter((id) => ['needs_admin', 'duplicate'].includes(store.get(id).reviewStatus) && (!q.after || id > q.after))
      .slice(0, q.limit).map((id) => ({ id, data: () => store.get(id) }))
    return { docs, empty: !docs.length }
  },
  writeBatch: () => {
    const writes = []
    return {
      update: (id, data) => writes.push([id, data]),
      commit: async () => {
        if (state.failCommit) throw new Error('offline')
        writes.forEach(([id, data]) => store.set(id, { ...store.get(id), ...data }))
      },
    }
  },
}))
vi.mock('../../../utils/questionBankService', () => ({
  bumpQuestionUsage: vi.fn(),
  parseBankQuestion: (row) => { try { return JSON.parse(row.data) } catch { return null } },
}))

import { clearReviewQueue, mergeWithExisting } from './adminQuestionBankService'
import { isSameQuestion, queueStep } from './clearQueueCore'
import { ANSWER_FLOOR, sweepHeldNote, sweepState } from './reviewQueueCore'
import sweepCore from '../../../../functions/agents/questionSweepCore.js'

const mcq = { type: 'mcq', text: 'Which nutrient repairs tissues?', options: ['Proteins', 'Fats'], correctAnswer: 0, passage: null }
const good = { answerCorrectness: 95, accuracy: 95 }
const waiting = (over = {}) => ({ reviewStatus: 'needs_admin', data: JSON.stringify(mcq), aiReview: { recommendation: 'needs_admin', scores: good }, ...over })
const copyOf = (id, question = mcq) => ({ reviewStatus: 'duplicate', duplicateOf: id, data: JSON.stringify(question) })
const status = (id) => store.get(id).reviewStatus

beforeEach(() => { store.clear(); state.failCommit = false })

describe('queueStep', () => {
  it('approves what the checker did not reject or doubt', () => {
    expect(queueStep(waiting(), mcq)).toBe('approve')
    expect(queueStep(waiting({ aiReview: { recommendation: 'approve', scores: good } }), mcq)).toBe('approve')
  })
  it('keeps a doubted answer, a check that never ran, no answer, and an unreadable question', () => {
    expect(queueStep(waiting({ aiReview: { recommendation: 'needs_admin', scores: { answerCorrectness: 40, accuracy: 90 } } }), mcq)).toBe('keep')
    expect(queueStep(waiting({ aiReview: { recommendation: 'needs_admin' } }), mcq)).toBe('keep')
    expect(queueStep(waiting(), { ...mcq, answerKnown: false })).toBe('keep')
    expect(queueStep(waiting(), null)).toBe('keep')
    expect(queueStep(waiting({ aiReview: { recommendation: 'reject', scores: good } }), mcq)).toBe('keep')
  })
})

describe('the checker working by itself', () => {
  it('doubts an answer at the same score on the page and on the server', () => {
    expect(sweepCore.ANSWER_FLOOR).toBe(ANSWER_FLOOR)
  })
  it('never says it is working when it is not', () => {
    const ran = (ago) => ({ autoApprove: true, sweep: { lastRunAt: { toMillis: () => 1e9 - ago } } })
    expect(sweepState(null, 1e9)).toBe('off')
    expect(sweepState({ ...ran(0), autoApprove: false }, 1e9)).toBe('off')
    expect(sweepState({ ...ran(0), paused: true }, 1e9)).toBe('paused')
    expect(sweepState({ autoApprove: true }, 1e9)).toBe('starting')
    expect(sweepState(ran(3 * 3600e3), 1e9)).toBe('late')
    expect(sweepState(ran(60e3), 1e9)).toBe('working')
  })
  it('has words for every reason AI work is held back', () => {
    for (const held of ['budget', 'day', 'ai_down']) expect(sweepHeldNote({ held })).not.toBe('')
    expect(sweepHeldNote({ held: null })).toBe('')
  })
})

describe('isSameQuestion', () => {
  const doc = (text) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  it('ignores the order of choices, capitals and how the words are stored', () => {
    expect(isSameQuestion(mcq, { ...mcq, text: doc('Which  nutrient repairs TISSUES?'), options: ['Fats', 'Proteins'], correctAnswer: 1 })).toBe(true)
  })
  it('tells apart a sign, an answer, a choice and a picture', () => {
    const sum = { type: 'mcq', text: 'Work out 3 + 4', options: ['7', '1'], correctAnswer: 0, passage: null }
    expect(isSameQuestion(sum, { ...sum, text: 'Work out 3 - 4' })).toBe(false)
    expect(isSameQuestion(mcq, { ...mcq, correctAnswer: 1 })).toBe(false)
    expect(isSameQuestion(mcq, { ...mcq, options: ['Proteins', 'Water'] })).toBe(false)
    expect(isSameQuestion({ ...mcq, imageUrl: 'a' }, { ...mcq, imageUrl: 'a' })).toBe(false)
    const { passage: _none, ...mayHaveLostItsMap } = mcq
    expect(isSameQuestion(mayHaveLostItsMap, mayHaveLostItsMap)).toBe(false)
  })
  it('tells apart two fractions', () => {
    const frac = (num) => ({ ...mcq, text: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mathFraction', attrs: { num, den: '4' } }] }] }) })
    expect(isSameQuestion(frac('1'), frac('3'))).toBe(false)
    expect(isSameQuestion(frac('1'), frac('1'))).toBe(true)
  })
})

describe('clearReviewQueue', () => {
  it('goes through every page', async () => {
    for (let i = 0; i < 450; i += 1) store.set(`q${String(i).padStart(3, '0')}`, waiting())
    expect(await clearReviewQueue({ adminUid: 'a' })).toEqual({ looked: 450, approved: 450, merged: 0, kept: 0, stopped: false })
    expect([...store.values()].every((r) => r.reviewStatus === 'approved' && r.masterEligible && r.reviewedBy === 'a')).toBe(true)
  })

  it('leaves Special Papers as they are, and goes on past a page of them', async () => {
    for (let i = 0; i < 200; i += 1) store.set(`a${String(i).padStart(3, '0')}`, waiting({ subject: 'special-paper-1' }))
    store.set('b', waiting({ subject: 'Mathematics' }))
    expect(await clearReviewQueue({ adminUid: 'a' })).toMatchObject({ looked: 1, approved: 1 })
    expect([status('a000'), status('a199'), status('b')]).toEqual(['needs_admin', 'needs_admin', 'approved'])
  })

  it('puts away copies of a question it has just approved, through another copy', async () => {
    store.set('a', copyOf('b'))
    store.set('b', copyOf('z'))
    store.set('c', copyOf('z', { ...mcq, text: 'Which nutrient gives energy?' }))
    store.set('d', copyOf('gone'))
    store.set('z', waiting())
    expect(await clearReviewQueue({ adminUid: 'a' })).toMatchObject({ approved: 1, merged: 2, kept: 2 })
    expect([status('a'), status('b'), status('c'), status('d')]).toEqual(['merged', 'merged', 'duplicate', 'duplicate'])
    expect(store.get('a').duplicateOf).toBe('z')
  })

  it('leaves a copy waiting when its original is not in the shared bank', async () => {
    store.set('a', copyOf('p'))
    store.set('p', { reviewStatus: 'private_saved', masterEligible: false, data: JSON.stringify(mcq) })
    expect(await clearReviewQueue({ adminUid: 'a' })).toMatchObject({ merged: 0, kept: 1 })
  })

  it('stops when asked, and reports a save that failed', async () => {
    store.set('z', waiting())
    expect(await clearReviewQueue({ adminUid: 'a', shouldStop: () => true })).toMatchObject({ looked: 0, stopped: true })
    state.failCommit = true
    await expect(clearReviewQueue({ adminUid: 'a' })).rejects.toThrow('offline')
    expect(status('z')).toBe('needs_admin')
  })
})

describe('mergeWithExisting', () => {
  it('follows a question that was put away itself to the one that was kept', async () => {
    store.set('kept', { reviewStatus: 'approved', data: '{}' })
    store.set('away', { reviewStatus: 'merged', duplicateOf: 'kept', data: '{}' })
    store.set('a', copyOf('away'))
    await mergeWithExisting('a', 'away', 'admin')
    expect(store.get('a')).toMatchObject({ reviewStatus: 'merged', duplicateOf: 'kept' })
  })

  it('never puts away the last one of a question', async () => {
    store.set('a', copyOf('away'))
    store.set('away', { reviewStatus: 'merged', duplicateOf: 'a', data: '{}' })
    await expect(mergeWithExisting('a', 'away', 'admin')).rejects.toThrow('no longer there')
    await expect(mergeWithExisting('a', 'deleted', 'admin')).rejects.toThrow('no longer there')
    expect(status('a')).toBe('duplicate')
  })
})
