import { describe, it, expect } from 'vitest'
import {
  KIND,
  dailyEvents,
  dayLabel,
  groupByDay,
  noteEvents,
  summarizeDays,
  testEvents,
  timeLabel,
} from './learnerDayActivityCore'

const ts = (ms) => ({ toMillis: () => ms })
// 14 Dec 2026, 10:00 Lusaka (UTC+2) = 08:00 UTC.
const MON_10 = Date.UTC(2026, 11, 14, 8, 0)
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

describe('testEvents', () => {
  it('puts a result on its Lusaka day, with score and pass', () => {
    const [e] = testEvents([{ id: 'r1', quizTitle: 'G7 Science 2019', subject: 'Science', percentage: 64, score: 32, totalMarks: 50, mode: 'exam', completedAt: ts(MON_10) }])
    expect(e).toMatchObject({ kind: KIND.TEST, day: '2026-12-14', title: 'G7 Science 2019', percentage: 64, score: 32, total: 50, mode: 'exam', passed: true })
  })

  it('a result finished at 23:30 UTC belongs to the next Lusaka day', () => {
    const [e] = testEvents([{ id: 'r', completedAt: ts(Date.UTC(2026, 11, 13, 23, 30)) }])
    expect(e.day).toBe('2026-12-14')
  })

  it('drops a result with no time rather than inventing a day', () => {
    expect(testEvents([{ id: 'r' }])).toEqual([])
  })
})

describe('dailyEvents', () => {
  it('keeps the quiz day from `date`, and says when it was not finished', () => {
    const [done, open] = dailyEvents([
      { id: 'a', date: '2026-12-14', status: 'submitted', correct: 7, total: 10, points: 70, submittedAt: ts(MON_10) },
      { id: 'b', date: '2026-12-13', status: 'started', total: 10, perQuestion: [{}, {}] },
    ])
    expect(done).toMatchObject({ day: '2026-12-14', finished: true, correct: 7, points: 70, at: MON_10 })
    expect(open).toMatchObject({ day: '2026-12-13', finished: false, answered: 2, points: null, at: null })
  })
})

describe('noteEvents', () => {
  it('shows a note opened and finished on one day once, as finished', () => {
    const ev = noteEvents([{ id: 'u_n1', title: 'Democracy', startedAt: ts(MON_10), lastOpenedAt: ts(MON_10 + HOUR), completedAt: ts(MON_10 + HOUR) }])
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ day: '2026-12-14', step: 'finished', at: MON_10 + HOUR })
  })

  it('a note started one day and reopened later shows on both days', () => {
    const ev = noteEvents([{ id: 'u_n2', title: 'Fractions', percent: 40, startedAt: ts(MON_10 - 2 * DAY), lastOpenedAt: ts(MON_10) }])
    expect(ev.map((e) => [e.day, e.step]).sort()).toEqual([['2026-12-12', 'started'], ['2026-12-14', 'opened']])
  })
})

describe('groupByDay', () => {
  it('groups every source by day, newest day and newest event first', () => {
    const days = groupByDay({
      results: [
        { id: 'r1', quizTitle: 'A', percentage: 80, completedAt: ts(MON_10) },
        { id: 'r2', quizTitle: 'B', percentage: 40, completedAt: ts(MON_10 + 2 * HOUR) },
        { id: 'r3', quizTitle: 'C', percentage: 50, completedAt: ts(MON_10 - DAY) },
      ],
      daily: [{ id: 'd', date: '2026-12-14', status: 'submitted', submittedAt: ts(MON_10 - HOUR) }],
      games: [{ id: 'g', gameTitle: 'Spelling Ride', playedAt: ts(MON_10 + HOUR) }],
      notes: [{ id: 'n', title: 'Plants', startedAt: ts(MON_10 - DAY) }],
    })
    expect(days.map((d) => d.day)).toEqual(['2026-12-14', '2026-12-13'])
    expect(days[0].events.map((e) => e.title)).toEqual(['B', 'Spelling Ride', 'A', 'Daily Quiz'])
    expect(days[0].counts).toEqual({ tests: 2, daily: 1, games: 1, notes: 0 })
    expect(days[0].testAverage).toBe(60)
    expect(days[1].counts).toEqual({ tests: 1, daily: 0, games: 0, notes: 1 })
  })

  it('nothing on record is no days', () => {
    expect(groupByDay({})).toEqual([])
  })
})

describe('summarizeDays', () => {
  it('counts active days in the last 7 and 30 Lusaka days', () => {
    const days = ['2026-12-14', '2026-12-10', '2026-12-01', '2026-10-01'].map((day) => ({ day }))
    expect(summarizeDays(days, new Date(MON_10))).toEqual({
      today: '2026-12-14', activeDays: 4, lastActiveDay: '2026-12-14', activeLast7: 2, activeLast30: 3,
    })
  })
})

describe('labels', () => {
  it('names today and yesterday, and dates the rest', () => {
    expect(dayLabel('2026-12-14', '2026-12-14')).toBe('Today')
    expect(dayLabel('2026-12-13', '2026-12-14')).toBe('Yesterday')
    expect(dayLabel('2026-12-10', '2026-12-14')).toMatch(/10 Dec 2026/)
    expect(dayLabel('nope', '2026-12-14')).toBe('—')
  })

  it('gives times in Lusaka time', () => {
    expect(timeLabel(MON_10)).toBe('10:00')
    expect(timeLabel(null)).toBe('')
  })
})
