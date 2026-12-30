import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn()
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => (data) => call(data) }))

import { putCopiesAway, undoTidy } from './bankTidyService'

const groups = Array.from({ length: 120 }, (_, i) => ({ keep: `k${i}`, copies: [{ id: `c${i}` }] }))

describe('bankTidyService', () => {
  beforeEach(() => { call.mockReset(); call.mockImplementation(async d => ({ data: { putAway: d.groups.length, failed: 0 } })) })

  it('sends the groups in parts, under one name, so one Undo takes them all back', async () => {
    const seen = []
    expect(await putCopiesAway(groups, { onProgress: n => seen.push(n) })).toEqual({ putAway: 120, failed: 0 })
    expect(seen).toEqual([50, 100, 120])
    expect(new Set(call.mock.calls.map(([d]) => d.run)).size).toBe(1)
    expect(call.mock.calls[0][0].run).toMatch(/^[\w-]{8,64}$/)
    expect(call.mock.calls[2][0].groups.at(-1)).toEqual(['k119', 'c119'])
  })

  it('stops between parts when asked', async () => {
    expect(await putCopiesAway(groups, { shouldStop: () => call.mock.calls.length === 1 })).toEqual({ putAway: 50, failed: 0 })
  })

  it('keeps undoing until every question is back', async () => {
    call.mockResolvedValueOnce({ data: { back: 400, done: false } }).mockResolvedValueOnce({ data: { back: 12, done: true } })
    expect(await undoTidy('run-00001')).toBe(412)
  })
})
