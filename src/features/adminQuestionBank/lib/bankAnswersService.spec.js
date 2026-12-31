import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn()
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => (data) => call(data) }))

import { changeAnswer, checkAnswers, undoRun } from './bankAnswersService'

const questions = Array.from({ length: 20 }, (_, i) => ({ ids: [`q${i}`] }))
const part = over => ({ data: { done: 8, corrected: 0, findings: 1, noPicture: 0, failed: 0, stopped: null, rows: [], ...over } })

describe('bankAnswersService', () => {
  beforeEach(() => { call.mockReset() })

  it('checks a few at a time and adds up what was done', async () => {
    call.mockResolvedValue(part())
    const seen = []
    const out = await checkAnswers(questions, { atOnce: 8, onProgress: p => seen.push(p.looked) })
    expect(call.mock.calls.map(([d]) => d.groups.length)).toEqual([8, 8, 4])
    expect([out.done, out.findings, seen]).toEqual([24, 3, [8, 16, 20]])
    expect(call.mock.calls[0][0].correct).toBeUndefined()
  })

  it('corrects under one name for the whole run, and hands over what changed', async () => {
    call.mockResolvedValueOnce(part({ corrected: 1, rows: [{ id: 'q1' }] })).mockResolvedValue(part())
    const rows = []
    const out = await checkAnswers(questions, { correct: true, onRows: r => rows.push(...r) })
    expect(new Set(call.mock.calls.map(([d]) => d.correct)).size).toBe(1)
    expect(call.mock.calls[0][0].correct).toMatch(/^[\w-]{8,64}$/)
    expect([out.corrected, rows]).toEqual([1, [{ id: 'q1' }]])
  })

  it('puts a whole run back a part at a time, and gives up on what will not move', async () => {
    const back = over => ({ data: { rows: [{ id: 'a' }], changedSince: 0, failed: 0, more: true, ...over } })
    call.mockResolvedValueOnce(back()).mockResolvedValueOnce(back({ rows: [], changedSince: 2 })).mockResolvedValue(back({ rows: [], failed: 3 }))
    expect(await undoRun('batch-1')).toEqual({ back: 1, failed: 3 })
    expect(call).toHaveBeenCalledTimes(3)
  })

  it('stops when the AI money is used up, and when told to', async () => {
    call.mockResolvedValueOnce(part()).mockResolvedValue(part({ done: 0, stopped: 'budget' }))
    expect(await checkAnswers(questions, { atOnce: 8 })).toMatchObject({ done: 8, stopped: 'budget' })
    expect(call).toHaveBeenCalledTimes(2)
    call.mockReset()
    expect((await checkAnswers(questions, { shouldStop: () => true })).done).toBe(0)
    expect(call).not.toHaveBeenCalled()
  })

  it('names the version it saw, so an answer never lands on a changed question', async () => {
    call.mockResolvedValue({ data: { rows: [] } })
    await changeAnswer({ id: 'a', version: 4 }, { choice: 2, guide: 'g' })
    expect(call.mock.calls[0][0]).toMatchObject({ action: 'change', id: 'a', version: 4, choice: 2, guide: 'g', byClaude: false })
  })
})
