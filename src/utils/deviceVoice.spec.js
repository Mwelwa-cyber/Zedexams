import { describe, it, expect, vi, afterEach } from 'vitest'

const runtime = { native: false }
vi.mock('./runtime.js', () => ({ isNativePlatform: () => runtime.native }))

const { deviceVoiceUsable } = await import('./deviceVoice.js')

const realSynth = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
const realUtter = window.SpeechSynthesisUtterance

function withSynth(voices) {
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: voices === null ? undefined : { getVoices: () => voices } })
  window.SpeechSynthesisUtterance = function SpeechSynthesisUtterance() {}
}

afterEach(() => {
  runtime.native = false
  if (realSynth) Object.defineProperty(window, 'speechSynthesis', realSynth)
  else delete window.speechSynthesis
  window.SpeechSynthesisUtterance = realUtter
})

describe('deviceVoiceUsable', () => {
  it('is false with no speech engine at all (the usual Android app WebView)', () => {
    runtime.native = true
    withSynth(null)
    expect(deviceVoiceUsable()).toBe(false)
  })

  it('is false in the app when the engine lists no voice', () => {
    runtime.native = true
    withSynth([])
    expect(deviceVoiceUsable()).toBe(false)
  })

  it('is true in the app when the phone has a voice', () => {
    runtime.native = true
    withSynth([{ name: 'English' }])
    expect(deviceVoiceUsable()).toBe(true)
  })

  it('trusts a website browser that has not listed its voices yet', () => {
    withSynth([])
    expect(deviceVoiceUsable()).toBe(true)
  })
})
