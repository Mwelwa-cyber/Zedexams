/**
 * The Focus room's three cue sounds, made in the browser with Web Audio — no
 * sound files to download. Bell is a plain tone, Soft chime rises a fifth,
 * Drum is a short low knock. `cueRepeats` decides how many times one plays.
 *
 * A browser only lets a page make sound after the learner has pressed
 * something, so the audio context is made on the first press (Start, or
 * tapping a sound to hear it) and kept. Any failure is silent: the words of
 * the cue still show on screen.
 */
import { cueRepeats } from './focusRoomCore'

const SPECS = [
  { f: 880, type: 'sine', len: 0.9, gain: 0.25 },
  { f: 660, type: 'triangle', len: 0.7, f2: 990, gain: 0.25 },
  { f: 120, type: 'square', len: 0.18, gain: 0.15 },
]

let ctx = null

function audio() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!ctx) ctx = new AC()
  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch(() => {})
  return ctx
}

/** Make the audio context now, inside a press, so later cues may sound. */
export function unlockSound() {
  try { audio() } catch { /* no sound on this device */ }
}

/** Play `cue` ('study' | 'break' | 'again' | 'test') with tone `toneIndex`. */
export function playCue(cue, toneIndex = 0) {
  try {
    const ac = audio()
    if (!ac) return
    const spec = SPECS[toneIndex] || SPECS[0]
    const reps = cueRepeats(cue)
    for (let r = 0; r < reps; r += 1) {
      const t0 = ac.currentTime + r * (spec.len + 0.12)
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = spec.type
      o.frequency.setValueAtTime(spec.f, t0)
      if (spec.f2) o.frequency.setValueAtTime(spec.f2, t0 + spec.len / 2)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(spec.gain, t0 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + spec.len)
      o.connect(g)
      g.connect(ac.destination)
      o.start(t0)
      o.stop(t0 + spec.len + 0.05)
    }
  } catch { /* no sound on this device */ }
}
