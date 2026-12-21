/**
 * A downloaded reading: the sound is an object URL, but the word timings are
 * plain data. The live site's Content-Security-Policy lets audio play from
 * blob: and refuses fetch() of one, so timings handed over as a blob: address
 * never reached the player (no highlight, no start from a tapped word).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cachedReading, downloadReading } from './noteAudioStore'

const TIMINGS = { words: [{ text: 'Hello', start: 0, end: 0.4 }] }
const READING = { audioPath: 'note-audio/t.mp3', wordsPath: 'note-audio/t.words.json' }

vi.mock('../../../firebase/config', () => ({ storage: {} }))
vi.mock('firebase/storage', () => ({
  ref: (_storage, path) => path,
  // A string stands in for the Blob: Response reads both the same way.
  getBlob: vi.fn((path) => Promise.resolve(path.endsWith('.json') ? JSON.stringify(TIMINGS) : 'mp3-bytes')),
}))

let kept
const realCreate = URL.createObjectURL

beforeEach(() => {
  kept = new Map()
  URL.createObjectURL = vi.fn(() => 'blob:sound')
  vi.stubGlobal('caches', {
    open: () => Promise.resolve({
      match: (k) => Promise.resolve(kept.get(k)?.clone()),
      put: (k, res) => { kept.set(k, res); return Promise.resolve() },
      delete: (k) => Promise.resolve(kept.delete(k)),
    }),
  })
})

afterEach(() => {
  URL.createObjectURL = realCreate
  vi.unstubAllGlobals()
})

describe('noteAudioStore', () => {
  it('a download gives the sound as an address and the timings as data', async () => {
    expect(await downloadReading(READING)).toEqual({ audio: 'blob:sound', words: TIMINGS })
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
  })

  it('the copy kept on the device gives the same', async () => {
    await downloadReading(READING)
    expect(await cachedReading(READING)).toEqual({ audio: 'blob:sound', words: TIMINGS })
  })

  it('a kept copy with unreadable timings counts as not downloaded', async () => {
    await downloadReading(READING)
    for (const k of kept.keys()) if (k.endsWith('.json')) kept.set(k, new Response('not json'))
    expect(await cachedReading(READING)).toBeNull()
  })
})
