import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const getUsersPage = vi.fn()
const countUsers = vi.fn()
vi.mock('./firestore/adminData.js', () => ({
  getUsersPage: (...a) => getUsersPage(...a),
  countUsers: (...a) => countUsers(...a),
}))

import { useAdminUsersPaged } from './useAdminUsersPaged.js'

const page = (ids, done) => ({ rows: ids.map((id) => ({ id })), cursor: `after-${ids[ids.length - 1]}`, done })

beforeEach(() => {
  getUsersPage.mockReset()
  countUsers.mockReset()
  countUsers.mockResolvedValue(5)
})

describe('useAdminUsersPaged', () => {
  it('loads the first page and the true total as separate numbers', async () => {
    getUsersPage.mockResolvedValueOnce(page(['a', 'b'], false))
    const { result } = renderHook(() => useAdminUsersPaged('learner'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.users.map((u) => u.id)).toEqual(['a', 'b'])
    expect(result.current.total).toBe(5)
    expect(result.current.done).toBe(false)
    expect(getUsersPage).toHaveBeenCalledWith({ roleSet: 'learner' })
  })

  it('load more appends the next page from the cursor', async () => {
    getUsersPage.mockResolvedValueOnce(page(['a', 'b'], false))
    const { result } = renderHook(() => useAdminUsersPaged('all'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    getUsersPage.mockResolvedValueOnce(page(['c'], true))
    await act(() => result.current.loadMore())
    expect(getUsersPage).toHaveBeenLastCalledWith({ roleSet: 'all', after: 'after-b' })
    expect(result.current.users.map((u) => u.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.done).toBe(true)
  })

  it('load all keeps going until the last page', async () => {
    getUsersPage.mockResolvedValueOnce(page(['a'], false))
    const { result } = renderHook(() => useAdminUsersPaged('all'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    getUsersPage
      .mockResolvedValueOnce(page(['b'], false))
      .mockResolvedValueOnce(page(['c'], false))
      .mockResolvedValueOnce(page(['d'], true))
    await act(() => result.current.loadAll())
    expect(result.current.users.map((u) => u.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(result.current.done).toBe(true)
  })

  it('a failed first load is an error, not an empty list that looks complete', async () => {
    getUsersPage.mockRejectedValueOnce(new Error('permission-denied'))
    const { result } = renderHook(() => useAdminUsersPaged('all'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toMatch(/Could not load users/)
    expect(result.current.done).toBe(false)
  })

  it('a failed "load more" keeps what was loaded and says it is incomplete', async () => {
    getUsersPage.mockResolvedValueOnce(page(['a'], false))
    const { result } = renderHook(() => useAdminUsersPaged('all'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    getUsersPage.mockRejectedValueOnce(new Error('unavailable'))
    await act(() => result.current.loadMore())
    expect(result.current.users.map((u) => u.id)).toEqual(['a'])
    expect(result.current.error).toMatch(/incomplete/)
    expect(result.current.done).toBe(false)
  })

  it('switching the role drops a late answer from the old role', async () => {
    let resolveOld
    getUsersPage.mockReturnValueOnce(new Promise((r) => { resolveOld = r }))
    const { result, rerender } = renderHook(({ role }) => useAdminUsersPaged(role), { initialProps: { role: 'teacher' } })
    getUsersPage.mockResolvedValueOnce(page(['admin1'], true))
    rerender({ role: 'admin' })
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { resolveOld(page(['teacher1'], true)) })
    expect(result.current.users.map((u) => u.id)).toEqual(['admin1'])
  })

  it('says so when only this device answered, and loads again from the start', async () => {
    getUsersPage.mockResolvedValueOnce({ ...page(['a', 'z'], false), fromDevice: true })
    const { result } = renderHook(() => useAdminUsersPaged('all'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toMatch(/Only the people saved on this device/)
    getUsersPage.mockResolvedValueOnce(page(['a', 'm', 'z'], true))
    await act(() => result.current.loadAll())
    await waitFor(() => expect(result.current.users.map((u) => u.id)).toEqual(['a', 'm', 'z']))
    expect(getUsersPage).toHaveBeenLastCalledWith({ roleSet: 'all' })
    expect(result.current.error).toBeNull()
  })
})
