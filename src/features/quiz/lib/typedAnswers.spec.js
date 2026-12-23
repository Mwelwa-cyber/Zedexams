import { describe, it, expect, vi } from 'vitest'
import { markTypedAnswers, numericAnswer, setRowAnswer, withTypedAnswers } from './typedAnswers.js'

describe('typedAnswers', () => {
  it('fills skipped rows so nothing undefined reaches Firestore', () => {
    expect(setRowAnswer(undefined, 2, 'soap')).toEqual(['', '', 'soap'])
    expect(setRowAnswer([3], 2, 1, -1)).toEqual([3, -1, 1])
    expect(setRowAnswer(['a', 'b'], 0, 'c')).toEqual(['c', 'b'])
  })

  it('reads a number, or nothing', () => {
    expect(numericAnswer(' 3.5 ')).toEqual({ value: 3.5 })
    expect(numericAnswer('0')).toEqual({ value: 0 })
    expect(numericAnswer('')).toBeNull()
    expect(numericAnswer('-')).toBeNull()
  })

  it('counts what is in a box without overwriting a saved answer', () => {
    const questions = [{ id: 'n', type: 'numeric' }, { id: 's', type: 'short_answer' }, { id: 'm', type: 'mcq' }]
    expect(withTypedAnswers(questions, { s: { text: 'saved', correct: true } }, { n: '12', s: 'other', m: 'x' }))
      .toEqual({ n: { value: 12 }, s: { text: 'saved', correct: true } })
  })

  it('marks only what is unmarked, and never rejects', async () => {
    const questions = ['a', 'b', 'c', 'd'].map(id => ({ id, type: 'short_answer' }))
    const check = vi.fn(async (q) => {
      if (q.id === 'b') throw new Error('offline')
      return { correct: false }
    })
    const out = await markTypedAnswers(questions, {
      a: { text: 'x' }, b: { text: 'y' }, c: { text: 'z', correct: true }, d: { text: 'w', pending: true },
    }, check)
    expect(out).toEqual({
      a: { text: 'x', correct: false }, b: { text: 'y', pending: true }, c: { text: 'z', correct: true }, d: { text: 'w', pending: true },
    })
    expect(check).toHaveBeenCalledTimes(2)
  })
})
