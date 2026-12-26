/**
 * A note is "saved" when its words AND its pictures are on the device.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ native: false, note: null }))
const downloadForOffline = vi.hoisted(() => vi.fn())
vi.mock('../../../utils/runtime', () => ({ SITE_ORIGIN: 'https://zedexams.com', isNativePlatform: () => state.native }))
vi.mock('../../../offline/contentCache.js', () => ({ downloadForOffline }))
vi.mock('../hooks/useOfflineNote', () => ({ fetchNoteForCache: async () => state.note }))

const { getQuizById, getQuestions } = vi.hoisted(() => ({ getQuizById: vi.fn(async () => ({})), getQuestions: vi.fn(async () => []) }))
vi.mock('../../../hooks/firestore/learnerData', () => ({ getQuizById }))
vi.mock('../../../hooks/firestore/authoringData', () => ({ getQuestions }))

import { saveNoteOffline } from './saveNoteOffline'

let kept
const answer = (status, type = 'image/png') => ({ ok: status < 400, status, headers: { get: () => type } })
const picture = (name) => ({ type: 'image', url: `https://zedexams.com/notes/${name}` })

beforeEach(() => {
  kept = new Map()
  state.native = false
  state.note = { id: 'n1', blocks: [picture('a.png'), { type: 'tapexplore', items: [{ image: '/notes/b.jpg' }, picture('a.png')] }] }
  downloadForOffline.mockReset()
  downloadForOffline.mockResolvedValue({})
  vi.stubGlobal('caches', { open: async (name) => ({
    match: async (path) => kept.get(`${name} ${path}`),
    put: async (path, res) => { kept.set(`${name} ${path}`, res) },
  }) })
  vi.stubGlobal('fetch', vi.fn(async () => answer(200)))
})
afterEach(() => vi.unstubAllGlobals())

describe('saveNoteOffline', () => {
  it('keeps every picture once, from this site, before the note counts as saved', async () => {
    await saveNoteOffline('n1')
    expect([...kept.keys()].sort()).toEqual(['note-diagrams /notes/a.webp', 'note-diagrams /notes/b.webp'])
    const { type, id, fetcher } = downloadForOffline.mock.calls[0][0]
    expect([type, id, await fetcher()]).toEqual(['note', 'n1', state.note])
  })

  it('is not saved when a picture did not arrive, and a retry fetches only that one', async () => {
    fetch.mockImplementation(async (path) => { if (path.includes('b.webp')) throw new TypeError('offline'); return answer(200) })
    await expect(saveNoteOffline('n1')).rejects.toThrow('1 of 2 pictures')
    expect(downloadForOffline).not.toHaveBeenCalled()
    fetch.mockReset()
    fetch.mockResolvedValue(answer(200))
    await saveNoteOffline('n1')
    expect(fetch.mock.calls).toEqual([['/notes/b.webp']])
    expect(downloadForOffline).toHaveBeenCalled()
  })

  it('a picture the site does not have does not stop the note, and is not stored', async () => {
    fetch.mockImplementation(async (path) => (path.includes('a.webp') ? answer(404) : answer(200, 'text/html')))
    await saveNoteOffline('n1')
    expect(kept.size).toBe(0)
    expect(downloadForOffline).toHaveBeenCalled()
  })

  it('the Android app fetches only the pictures its build does not carry', async () => {
    state.native = true
    fetch.mockImplementation(async (url) => (url === '/notes/b.webp' ? answer(200, 'text/html') : answer(200)))
    await saveNoteOffline('n1')
    expect([...kept.keys()]).toEqual(['note-diagrams /notes/b.webp'])
    expect(fetch).toHaveBeenCalledWith('https://zedexams.com/notes/b.webp')
    expect(fetch).not.toHaveBeenCalledWith('https://zedexams.com/notes/a.webp')
  })

  it('the app still saves the note when the site does not let it read a picture, but not when there is no internet', async () => {
    state.native = true
    let online = true
    fetch.mockImplementation(async (url, opts) => {
      if (online && opts?.mode === 'no-cors') return answer(0)
      throw new TypeError('Failed to fetch')
    })
    await saveNoteOffline('n1')
    expect(downloadForOffline).toHaveBeenCalledTimes(1)
    online = false
    await expect(saveNoteOffline('n1')).rejects.toThrow('could not be saved')
  })

  it('stops and says so when the phone is full', async () => {
    vi.stubGlobal('caches', { open: async () => ({
      match: async () => undefined,
      put: async () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }) },
    }) })
    await expect(saveNoteOffline('n1')).rejects.toMatchObject({ name: 'QuotaExceededError' })
  })

  it('reads the note’s quiz too, and a quiz that cannot be read does not stop the note', async () => {
    state.note.blocks.push({ type: 'quiz', quizId: 'q1' })
    getQuestions.mockRejectedValueOnce(new Error('offline'))
    await saveNoteOffline('n1')
    expect(getQuizById).toHaveBeenCalledWith('q1')
    expect(downloadForOffline).toHaveBeenCalled()
  })

  it('a note that is not there is not saved', async () => {
    state.note = null
    await expect(saveNoteOffline('n1')).rejects.toThrow()
    expect(downloadForOffline).not.toHaveBeenCalled()
  })
})
