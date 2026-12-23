import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// A voice still on its way must not start after Stop, after leaving the screen,
// or on top of a newer one.
vi.mock('../utils/ttsAuth', () => ({
  ttsAuthHeaders: vi.fn(async () => ({ Authorization: 'x' })),
  noteCloudVoiceRefusal: vi.fn(async () => {}),
}))
vi.mock('../utils/deviceVoice', () => ({
  DEVICE_VOICE_MISSING: 'no voice',
  deviceVoiceUsable: () => false,
}))

import { useSpeech } from './useSpeech'

let answers
let clips
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const playing = () => clips.filter((c) => c.playing)

beforeEach(() => {
  answers = []
  clips = []
  vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve, reject) => {
    answers.push({
      ok: () => resolve({ ok: true, blob: async () => ({}) }),
      fail: () => reject(new Error('offline')),
    })
  })))
  vi.stubGlobal('Audio', class {
    constructor() { this.playing = false; clips.push(this) }
    async play() { this.playing = true }
    pause() { this.playing = false }
  })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

describe('useSpeech', () => {
  it('plays the voice when it arrives', async () => {
    const { result } = renderHook(() => useSpeech())
    act(() => { result.current.speak('Question one', 'q1') })
    await settle()
    answers[0].ok()
    await settle()
    expect(playing()).toHaveLength(1)
    expect(result.current.activeId).toBe('q1')
  })

  it('stays silent when it was stopped while loading', async () => {
    const { result } = renderHook(() => useSpeech())
    act(() => { result.current.speak('Question one', 'q1') })
    await settle()
    act(() => { result.current.stop() })
    answers[0].ok()
    await settle()
    expect(playing()).toHaveLength(0)
    expect(result.current.speaking).toBe(false)
  })

  it('stays silent when the screen was left while loading', async () => {
    const { result, unmount } = renderHook(() => useSpeech())
    act(() => { result.current.speak('Question one', 'q1') })
    await settle()
    unmount()
    answers[0].ok()
    await settle()
    expect(playing()).toHaveLength(0)
  })

  it('never lets two voices talk at once, whichever answers first', async () => {
    const { result } = renderHook(() => useSpeech())
    act(() => { result.current.speak('Question one', 'q1') })
    await settle()
    act(() => { result.current.speak('Option A', 'a') })
    await settle()
    answers[1].ok()
    await settle()
    answers[0].ok()
    await settle()
    expect(playing()).toHaveLength(1)
    expect(result.current.activeId).toBe('a')
  })

  it('does not fall back to the device voice for a read that was stopped', async () => {
    const { result } = renderHook(() => useSpeech())
    act(() => { result.current.speak('Question one', 'q1') })
    await settle()
    act(() => { result.current.stop() })
    answers[0].fail()
    await settle()
    expect(result.current.notice).toBe(null)
  })
})
