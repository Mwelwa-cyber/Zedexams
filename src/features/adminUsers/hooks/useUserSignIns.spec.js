/**
 * useUserSignIns — the admin Users list's "Last signed in" times.
 *
 * Pins the bug that left every row on "Last signed in: …": when the uid list
 * changed while a batch was in flight, the old effect cancelled that batch,
 * kept its uids marked as asked, and never cleared `loading`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], resolvers: [] }))

vi.mock('../services/userSignIns', () => ({
  SIGN_IN_BATCH: 2,
  fetchUserSignInBatch: (batch) => {
    h.calls.push(batch)
    return new Promise((resolve, reject) => { h.resolvers.push({ batch, resolve, reject }) })
  },
}))

import { useUserSignIns } from './useUserSignIns'

const answer = (i) => {
  const { batch, resolve } = h.resolvers[i]
  resolve(Object.fromEntries(batch.map((uid) => [uid, { lastSignInAt: 1, lastActiveAt: 1 }])))
}

beforeEach(() => { h.calls = []; h.resolvers = [] })

describe('useUserSignIns', () => {
  it('keeps an answer that arrives after the uid list changed, and stops loading', async () => {
    const { result, rerender } = renderHook(({ uids }) => useUserSignIns(uids), { initialProps: { uids: ['a'] } })
    expect(result.current.pending.has('a')).toBe(true)
    rerender({ uids: ['a', 'b'] })
    await act(async () => { answer(0); answer(1) })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(Object.keys(result.current.signIns).sort()).toEqual(['a', 'b'])
    expect(result.current.pending.size).toBe(0)
    expect(h.calls).toEqual([['a'], ['b']])
  })

  it('fills each batch in as soon as it answers', async () => {
    const { result } = renderHook(() => useUserSignIns(['a', 'b', 'c']))
    await act(async () => { answer(0) })
    await waitFor(() => expect(result.current.signIns.a).toBeTruthy())
    expect(result.current.pending.has('c')).toBe(true)
    expect(result.current.loading).toBe(true)
    await act(async () => { answer(1) })
    await waitFor(() => expect(result.current.loading).toBe(false))
  })

  it('gives up on a batch that never answers, and can try again', async () => {
    const { result } = renderHook(() => useUserSignIns(['a'], { timeoutMs: 20 }))
    await waitFor(() => expect(result.current.error).toMatch(/too long/))
    expect(result.current.loading).toBe(false)
    expect(result.current.pending.size).toBe(0)
    act(() => result.current.retry())
    await waitFor(() => expect(h.calls).toHaveLength(2))
    expect(result.current.error).toBe(null)
  })
})
