import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn()
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => (data) => call(data) }))

import { changeAnswer, checkAnswers } from './bankAnswersService'

const questions = Array.from({ length: 20 }, (_, i) => ({ ids: [`q${i}`] }))
const part = over => ({ data: { done: 8, findings: 1, noPicture: 0, failed: 0, stopped: null, ...over } })

describe('bankAnswersService', () => {
  beforeEach(() => { call.mockReset() })

  it('checks a few at a time and adds up what was done', async () => {
    call.mockResolvedValue(part())
    const seen = []
    const out = await checkAnswers(questions, { atOnce: 8, onProgress: p => seen.push(p.looked) })
    expect(call.mock.calls.map(([d]) => d.groups.length)).toEqual([8, 8, 4])
    expect([out.done, out.findings, seen]).toEqual([24, 3, [8, 16, 20]])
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
