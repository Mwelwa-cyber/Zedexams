import { describe, expect, it, vi } from 'vitest'

const sdkCall = vi.fn()
vi.mock('firebase/functions', () => ({
  getFunctions: () => 'functions',
  httpsCallable: () => Object.assign((...args) => sdkCall(...args), { stream: 'stream' }),
}))

import { getFunctions, httpsCallable } from './functionsPlain'

describe('httpsCallable without the HTTP number', () => {
  it('takes the number off the message and keeps the rest of the error', async () => {
    const failure = Object.assign(new Error('Pick a class first. [400]'), { code: 'functions/invalid-argument', details: { a: 1 } })
    sdkCall.mockRejectedValueOnce(failure)
    await expect(httpsCallable()({ x: 1 })).rejects.toBe(failure)
    expect(failure).toMatchObject({ message: 'Pick a class first.', code: 'functions/invalid-argument', details: { a: 1 } })
  })

  it('passes a good answer, the arguments, streaming and the other exports through', async () => {
    sdkCall.mockResolvedValueOnce({ data: 7 })
    const call = httpsCallable()
    await expect(call({ x: 1 }, { timeout: 5 })).resolves.toEqual({ data: 7 })
    expect(sdkCall).toHaveBeenLastCalledWith({ x: 1 }, { timeout: 5 })
    expect(call.stream).toBe('stream')
    expect(getFunctions()).toBe('functions')
  })
})
