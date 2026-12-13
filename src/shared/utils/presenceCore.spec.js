import { describe, it, expect } from 'vitest'
import {
  ONLINE_WINDOW_MS, PRESENCE_MIN_GAP_MS, countByGroup, isOnlineAt, onlineList, roleGroup, shouldBeat,
} from './presenceCore'

const NOW = Date.UTC(2026, 11, 13, 9, 0, 0)
const ts = (msAgo) => ({ toMillis: () => NOW - msAgo })

describe('isOnlineAt', () => {
  it('counts a stamp inside the window and drops one outside it', () => {
    expect(isOnlineAt(ts(60 * 1000), NOW)).toBe(true)
    expect(isOnlineAt(ts(ONLINE_WINDOW_MS), NOW)).toBe(true)
    expect(isOnlineAt(ts(ONLINE_WINDOW_MS + 1), NOW)).toBe(false)
  })
  it('treats a missing or odd stamp as offline', () => {
    expect(isOnlineAt(null, NOW)).toBe(false)
    expect(isOnlineAt('yesterday', NOW)).toBe(false)
  })
})

describe('shouldBeat', () => {
  it('beats first time, never while hidden, and not twice inside the gap', () => {
    expect(shouldBeat({ lastBeatAt: null, now: NOW, visible: true })).toBe(true)
    expect(shouldBeat({ lastBeatAt: null, now: NOW, visible: false })).toBe(false)
    expect(shouldBeat({ lastBeatAt: NOW - 10_000, now: NOW, visible: true })).toBe(false)
    expect(shouldBeat({ lastBeatAt: NOW - PRESENCE_MIN_GAP_MS, now: NOW, visible: true })).toBe(true)
  })
})

describe('roleGroup', () => {
  it('folds the legacy and super roles into their audience', () => {
    expect(roleGroup('student')).toBe('learner')
    expect(roleGroup('learner')).toBe('learner')
    expect(roleGroup('superAdmin')).toBe('admin')
    expect(roleGroup('teacher')).toBe('teacher')
    expect(roleGroup('parent')).toBe('parent')
    expect(roleGroup(undefined)).toBe('other')
  })
})

describe('onlineList', () => {
  const entries = [
    { uid: 't1', lastActiveAt: ts(4 * 60 * 1000) },
    { uid: 'l1', lastActiveAt: ts(30 * 1000) },
    { uid: 'gone', lastActiveAt: ts(20 * 60 * 1000) },
    { uid: 'unknown', lastActiveAt: ts(60 * 1000) },
  ]
  const directory = {
    t1: { name: 'Bright Mwita', email: 'b@example.com', role: 'teacher' },
    l1: { name: 'Chipo', email: 'c@example.com', role: 'student' },
    gone: { name: 'Old', email: '', role: 'teacher' },
    unknown: null,
  }

  it('joins names, drops stale stamps, newest first', () => {
    const rows = onlineList(entries, directory, { now: NOW })
    expect(rows.map((r) => r.uid)).toEqual(['l1', 'unknown', 't1'])
    expect(rows[0]).toMatchObject({ name: 'Chipo', group: 'learner' })
    expect(rows[1]).toMatchObject({ name: '', group: 'other' })
  })

  it('limits to one audience', () => {
    expect(onlineList(entries, directory, { now: NOW, group: 'teacher' }).map((r) => r.uid)).toEqual(['t1'])
    expect(onlineList(entries, directory, { now: NOW, group: 'learner' }).map((r) => r.uid)).toEqual(['l1'])
  })

  it('counts by audience', () => {
    expect(countByGroup(onlineList(entries, directory, { now: NOW }))).toMatchObject({ learner: 1, teacher: 1, other: 1 })
  })
})
