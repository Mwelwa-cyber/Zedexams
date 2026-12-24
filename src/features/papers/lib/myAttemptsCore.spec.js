import { describe, it, expect } from 'vitest'
import { finishedPractice, formatRunTime, formatWhen, groupPracticeRuns, groupQuizAttempts, triesLine } from './myAttemptsCore'

const quiz = (paperId, percent, submittedAtMs, extra = {}) => ({
  paperId, mode: 'exam', status: 'submitted', score: { percent, right: 0, total: 0 }, submittedAtMs, ...extra,
})

describe('groupQuizAttempts', () => {
  it('keeps one card per paper with the best score, the try count and the newest time', () => {
    const g = groupQuizAttempts([quiz('a', 40, 100), quiz('a', 62, 50), quiz('b', 81, 300)])
    expect(g).toEqual([
      { paperId: 'b', tries: 1, bestPercent: 81, lastMs: 300 },
      { paperId: 'a', tries: 2, bestPercent: 62, lastMs: 100 },
    ])
  })

  it('leaves out practice-mode runs and anything without a score', () => {
    expect(groupQuizAttempts([quiz('a', 50, 1, { mode: 'practice' }), { paperId: 'b', status: 'submitted' }])).toEqual([])
  })
})

describe('finishedPractice', () => {
  it('lists only quiz practice the learner reached the end of, newest first', () => {
    expect(finishedPractice([
      { paperId: 'a', finished: true, answered: { q1: 0, q2: 1 }, updatedAt: { toMillis: () => 10 } },
      { paperId: 'b', finished: true, answered: { q1: 0 }, updatedAt: { toMillis: () => 30 } },
      { paperId: 'c', finished: false, answered: { q1: 0 } },
      { paperId: 'd', finished: true, answered: {} },
    ])).toEqual([
      { paperId: 'b', answered: 1, lastMs: 30 },
      { paperId: 'a', answered: 2, lastMs: 10 },
    ])
    expect(finishedPractice(null)).toEqual([])
  })
})

describe('groupPracticeRuns', () => {
  it('keeps the shortest real time as the best, and only handed-in runs', () => {
    const g = groupPracticeRuns([
      { paperId: 'p', status: 'submitted', elapsedSeconds: 3000, submittedAt: 10, paperTitle: 'Maths' },
      { paperId: 'p', status: 'submitted', elapsedSeconds: 2400, submittedAt: 20 },
      { paperId: 'p', status: 'abandoned', elapsedSeconds: 60, submittedAt: 30 },
    ])
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ paperId: 'p', tries: 2, bestSeconds: 2400, lastMs: 20, title: 'Maths' })
  })
})

describe('wording', () => {
  it('reads times and counts plainly, with a 24-hour clock', () => {
    expect(formatRunTime(0)).toBe('No time')
    expect(formatRunTime(188)).toBe('3 min 08 s')
    expect(formatRunTime(2520)).toBe('42 min')
    expect(formatRunTime(3900)).toBe('1 h 05 min')
    expect(triesLine(1)).toBe('1 try')
    expect(triesLine(3)).toBe('3 tries')
    // 14:40 UTC on Monday 14 Dec 2026 is 16:40 in Lusaka.
    expect(formatWhen(Date.UTC(2026, 11, 14, 14, 40))).toBe('Mon 14 Dec, 16:40')
    expect(formatWhen(0)).toBe('')
  })
})
