import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn()
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => (data) => call(data) }))

import { askClaudeForTopics, askGroups, fileTopics } from './bankTopicsService'

const q = (id, list = 'a') => ({ ids: [id], list, topic: 'Sets', subtopic: '' })

describe('bankTopicsService', () => {
  beforeEach(() => { call.mockReset() })

  it('files in parts under one name, so one Undo takes them all back', async () => {
    call.mockImplementation(async d => ({ data: { filed: d.items.length, failed: 0 } }))
    expect(await fileTopics(Array.from({ length: 130 }, (_, i) => q(`q${i}`)))).toEqual({ filed: 130, failed: 0 })
    expect(call.mock.calls.map(([d]) => d.items.length)).toEqual([100, 30])
    expect(new Set(call.mock.calls.map(([d]) => d.run)).size).toBe(1)
  })

  it('asks about one subject and grade at a time', () => {
    const groups = askGroups([q('1'), q('2', 'b'), q('3'), q('4')], 2)
    expect(groups.map(g => g.map(x => x.ids[0]))).toEqual([['1', '3'], ['4'], ['2']])
  })

  it('keeps what Claude answered, and stops once it keeps failing', async () => {
    call.mockResolvedValueOnce({ data: { topics: { 1: 'Sets' }, grades: { 1: { old: 'G4', new: '' } } } }).mockRejectedValue(new Error('budget'))
    const out = await askClaudeForTopics([[q('1')], [q('2')], [q('3')], [q('4')]])
    expect(out).toEqual({ topics: { 1: 'Sets' }, grades: { 1: { old: 'G4', new: '' } }, failed: 2 })
    expect(call).toHaveBeenCalledTimes(3)
  })
})
