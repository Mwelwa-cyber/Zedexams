/**
 * guideApi.loadGuide: a guide comes from the server (the books' door), with the
 * account's sign-in, and never for a note that has no guide.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const askBooks = vi.fn()
let currentUser
vi.mock('../../../utils/booksDoor', () => ({ askBooks: (...a) => askBooks(...a) }))
vi.mock('../../../firebase/config', () => ({
  get auth() { return { currentUser } },
  getAppCheckToken: async () => 'app-check-token',
}))

import { loadGuide } from './guideApi'

const answer = (status, body) => ({ ok: status === 200, status, json: async () => body })

describe('loadGuide', () => {
  beforeEach(() => {
    askBooks.mockReset()
    currentUser = { getIdToken: async () => 'id-token' }
  })

  it('asks the server for one guide, signed in', async () => {
    askBooks.mockResolvedValue(answer(200, { noteKey: 'g7sci_ss_1_1', title: 'A made-up guide' }))
    expect(await loadGuide('g7sci_ss_1_1')).toEqual({ noteKey: 'g7sci_ss_1_1', title: 'A made-up guide' })
    const [search, init] = askBooks.mock.calls[0]
    expect(search.toString()).toBe('guide=g7sci_ss_1_1')
    expect(init.headers).toEqual({ Authorization: 'Bearer id-token', 'X-Firebase-AppCheck': 'app-check-token' })
    expect(init.cache).toBe('no-store')
  })

  it('asks nothing for a note with no guide', async () => {
    expect(await loadGuide('no_such_note')).toBeNull()
    expect(askBooks).not.toHaveBeenCalled()
  })

  it('fails when the server says no, or sends another guide', async () => {
    askBooks.mockResolvedValue(answer(404, { reason: 'no-guide' }))
    await expect(loadGuide('g7sci_ss_1_1')).rejects.toThrow('no-guide')
    askBooks.mockResolvedValue(answer(200, { noteKey: 'g7sci_ss_1_2' }))
    expect(await loadGuide('g7sci_ss_1_1')).toBeNull()
  })

  it('fails signed out, without asking', async () => {
    currentUser = null
    await expect(loadGuide('g7sci_ss_1_1')).rejects.toThrow('signed-out')
    expect(askBooks).not.toHaveBeenCalled()
  })
})
