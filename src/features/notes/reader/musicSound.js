/**
 * musicSound: the sound of the live music card (MusicLab), made on the phone
 * with Web Audio, so there is no file to download and it works offline.
 *
 * Nothing is created before the learner taps something (phones refuse sound
 * until then). It follows the same mute switch as the quiz sounds
 * (src/utils/soundEffects.js). Only one thing plays at a time in the whole
 * note: a new tune or note stops the last one. Where sound cannot be made
 * (muted, an old phone, tests) a tune still runs in silence on the ordinary
 * clock, so the notes light up all the same.
 */
import { isMuted } from '../../../utils/soundEffects'
import { noteAt } from './musicCore'

let audio = null
let playing = null // { stop } of whatever sounds now

const AudioClass = () => (typeof window === 'undefined' ? null : window.AudioContext || window.webkitAudioContext || null)
export const canMakeSound = () => !!AudioClass()

function wake() {
  if (isMuted()) return null
  try {
    if (!audio || audio.state === 'closed') {
      const AC = AudioClass()
      if (!AC) return null
      audio = new AC()
    }
    if (audio.state !== 'running') audio.resume?.()?.catch?.(() => {})
    return audio
  } catch {
    return null
  }
}

const VOLUME = 0.2

/** A soft struck tone: a quick start, a slow fade like a piano string, then let go. */
function tone(ctx, out, freq, at, dur) {
  const env = ctx.createGain()
  const end = at + Math.max(0.12, dur * 0.94)
  env.gain.setValueAtTime(0.0001, at)
  env.gain.linearRampToValueAtTime(1, at + 0.012)
  env.gain.setTargetAtTime(0.0001, at + 0.012, 0.75)
  env.gain.setTargetAtTime(0.0001, end, 0.035)
  env.connect(out)
  // A small phone speaker loses the lowest sounds, so low notes get stronger overtones.
  const low = freq < 200 ? 1.6 : 1
  return [['triangle', 1, 0.8], ['sine', 2, 0.22 * low], ['sine', 3, 0.08 * low]].map(([type, times, level]) => {
    const osc = ctx.createOscillator()
    const mix = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq * times, at)
    mix.gain.setValueAtTime(level, at)
    osc.connect(mix)
    mix.connect(env)
    osc.start(at)
    osc.stop(end + 0.25)
    return osc
  })
}

let noise = null
/** A clap: a short burst of noise with the low and the very high part taken off. */
function clap(ctx, out, at) {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.15), ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  }
  const src = ctx.createBufferSource()
  const band = ctx.createBiquadFilter()
  const env = ctx.createGain()
  src.buffer = noise
  band.type = 'bandpass'
  band.frequency.setValueAtTime(1500, at)
  band.Q?.setValueAtTime(0.9, at)
  env.gain.setValueAtTime(0.0001, at)
  env.gain.linearRampToValueAtTime(3, at + 0.003)
  env.gain.setTargetAtTime(0.0001, at + 0.006, 0.028)
  src.connect(band)
  band.connect(env)
  env.connect(out)
  src.start(at)
  src.stop(at + 0.15)
  return [src]
}

const seconds = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000

/** Stop whatever sounds now, and tell the card that was playing it. */
export function stopSound() {
  const was = playing
  playing = null
  was?.stop()
}

/**
 * Play the events of `schedule()`.
 * @param {{ events: object[], total: number }} plan
 * @param {{ onNote?: (k: number) => void, onEnd?: () => void }} [on] `onNote`
 *   follows the audio clock, so the lit note is always the one you hear.
 *   `onEnd` is called once, at the end or when something else stops it.
 * @returns {() => void} stops this playing, and does nothing when it is over
 */
export function playEvents({ events, total }, { onNote, onEnd } = {}) {
  stopSound()
  const ctx = wake()
  let sources = []
  let out = null
  let frame = 0
  let now = seconds
  let zero = seconds() + 0.06
  if (ctx) {
    try {
      const at = ctx.currentTime + 0.06
      out = ctx.createGain()
      out.gain.setValueAtTime(VOLUME, ctx.currentTime)
      out.connect(ctx.destination)
      for (const e of events) {
        if (e.kind === 'note') sources.push(...tone(ctx, out, e.freq, at + e.at, e.dur))
        if (e.kind === 'clap') sources.push(...clap(ctx, out, at + e.at))
      }
      const late = Math.min(0.4, ctx.outputLatency || 0) // Bluetooth sound comes later
      now = () => ctx.currentTime - late
      zero = at
    } catch {
      sources = []
    }
  }

  const me = {
    stop() {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hidden)
      if (out && sources.length) {
        try {
          // A very short fade: cutting a sound dead makes a click.
          out.gain.setTargetAtTime(0, ctx.currentTime, 0.015)
          sources.forEach((s) => { try { s.stop(ctx.currentTime + 0.08) } catch { /* it had ended */ } })
        } catch { /* the sound is over anyway */ }
      }
      onEnd?.()
    },
  }
  const hidden = () => { if (document.hidden && playing === me) stopSound() }
  let lit = null
  const follow = () => {
    if (playing !== me) return
    const t = now() - zero
    if (t >= total) { finish(); return }
    const k = noteAt(events, t)
    if (k !== lit) { lit = k; onNote?.(k) }
    frame = requestAnimationFrame(follow)
  }
  const finish = () => {
    // Let the last tone fade by itself.
    sources = []
    stopSound()
  }
  playing = me
  document.addEventListener('visibilitychange', hidden)
  if (onNote || onEnd) follow()
  return () => { if (playing === me) stopSound() }
}

/** One note, struck now. */
export const playNote = (freq) => playEvents({ events: [{ k: 0, at: 0, dur: 1.1, kind: 'note', freq }], total: 1.1 }, {})
