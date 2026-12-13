import { describe, it, expect } from 'vitest'
import {
  RECENT_LIMIT,
  activityVerdict,
  summarizeGenerations,
  summarizeRegisters,
  summarizeSessions,
  summarizeTeacherActivity,
} from './teacherActivityCore'

const ts = (ms) => ({ toMillis: () => ms })

describe('summarizeGenerations', () => {
  it('counts by tool, newest first, with labels from the caller', () => {
    const s = summarizeGenerations([
      { id: 'a', tool: 'scheme_of_work', createdAt: ts(1000), inputs: { subject: 'History', grade: 'F3' } },
      { id: 'b', tool: 'lesson_plan', createdAt: ts(3000) },
      { id: 'c', tool: 'scheme_of_work', createdAt: ts(2000) },
    ], { toolLabel: (t) => ({ scheme_of_work: 'Scheme of Work', lesson_plan: 'Lesson Plan' })[t] })
    expect(s.total).toBe(3)
    expect(s.byTool).toEqual([
      { tool: 'scheme_of_work', label: 'Scheme of Work', count: 2 },
      { tool: 'lesson_plan', label: 'Lesson Plan', count: 1 },
    ])
    expect(s.lastAt).toBe(3000)
    expect(s.firstAt).toBe(1000)
    expect(s.recent.map((r) => r.id)).toEqual(['b', 'c', 'a'])
    expect(s.recent[2]).toMatchObject({ subject: 'History', grade: 'F3' })
  })

  it('keeps only the newest few as recent', () => {
    const rows = Array.from({ length: RECENT_LIMIT + 3 }, (_, i) => ({ id: `g${i}`, tool: 'worksheet', createdAt: ts(i) }))
    expect(summarizeGenerations(rows).recent).toHaveLength(RECENT_LIMIT)
  })

  it('is safe on nothing', () => {
    expect(summarizeGenerations()).toMatchObject({ total: 0, byTool: [], lastAt: null, recent: [] })
  })
})

describe('summarizeSessions', () => {
  it('takes the newest sign-in and the newest sighting', () => {
    const s = summarizeSessions([
      { signedInAt: 100, lastSeenAt: 500 },
      { signedInAt: 300, lastSeenAt: null },
    ])
    expect(s).toEqual({ count: 2, lastSignInAt: 300, lastSeenAt: 500 })
  })

  it('reports no sign-ins as null, not zero time', () => {
    expect(summarizeSessions([])).toEqual({ count: 0, lastSignInAt: null, lastSeenAt: null })
  })
})

describe('summarizeRegisters', () => {
  it('adds up classes, learners and marked days, and finds the latest day', () => {
    const s = summarizeRegisters([
      { id: 'c1', className: '5A', learnerCount: 30, daysMarked: 4, lastMarkedDate: '2026-12-10' },
      { id: 'c2', className: '5B', learnerCount: 28, daysMarked: 2, lastMarkedDate: '2026-12-12' },
    ])
    expect(s).toMatchObject({ classes: 2, learners: 58, daysMarked: 6, lastMarkedDate: '2026-12-12' })
  })

  it('an unknown day count stays unknown rather than reading as zero', () => {
    const s = summarizeRegisters([{ id: 'c1', className: '5A', learnerCount: 3, daysMarked: null }])
    expect(s.daysMarked).toBeNull()
    expect(s.classes).toBe(1)
  })
})

describe('activityVerdict', () => {
  it('making something or keeping a register is activity', () => {
    expect(activityVerdict({ made: { total: 1 }, signIns: { count: 0 }, register: { classes: 0 } })).toBe('active')
    expect(activityVerdict({ made: { total: 0 }, signIns: { count: 0 }, register: { classes: 1 } })).toBe('active')
  })

  it('a sign-in alone is not yet activity', () => {
    expect(activityVerdict({ made: { total: 0 }, signIns: { count: 2 }, register: { classes: 0 } })).toBe('signed_in')
  })

  it('nothing on record says so', () => {
    expect(summarizeTeacherActivity({}).verdict).toBe('none')
  })
})
