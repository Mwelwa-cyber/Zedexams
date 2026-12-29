/**
 * Blop's small sounds, made on the phone, so there is nothing to download.
 * One at a time, only ever after a tap, and never when the learner has turned
 * the quiz sounds off: it is the same switch (utils/soundEffects.js), so
 * Settings and Blop's own button turn both off and on.
 */
import { isMuted } from '../../../utils/soundEffects.js'

const LOUDNESS = 0.5
// Each bubble of the giggle is a little higher or lower than the one before.
const GIGGLE = [1, 1.14, 0.94, 1.08, 1.2, 0.98, 1.1, 0.92, 1.16, 1, 0.9]

let audio = null
let playing = null

/** A bubbly giggle: short notes that slide up, falling and fading as it goes on. */
function giggleNotes(count) {
  return Array.from({ length: count }, (_, i) => {
    const pitch = GIGGLE[i] * (1 - (0.3 * i) / count)
    return { at: i * 0.098, lasts: 0.075, slide: [360 * pitch, 860 * pitch], loud: 0.2 * (1 - (0.45 * i) / count) }
  })
}

export const BLOP_SOUNDS = {
  pop: [{ at: 0, lasts: 0.09, slide: [330, 760], loud: 0.22 }],
  hop: [{ at: 0.1, lasts: 0.24, slide: [240, 620, 500], loud: 0.2 }, { at: 0.62, lasts: 0.1, slide: [260, 170], loud: 0.2 }],
  giggle: giggleNotes(6),
  laugh: giggleNotes(11),
}

/** @param {keyof typeof BLOP_SOUNDS} name  call it from the tap itself: an iPhone starts no sound otherwise */
export function playBlopSound(name) {
  try {
    if (isMuted()) return
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    audio ??= new Audio()
    if (audio.state === 'suspended') audio.resume()?.catch?.(() => {})
    const now = audio.currentTime + 0.005
    hushBlop()
    const out = audio.createGain()
    out.gain.value = LOUDNESS
    const soft = audio.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 2600
    out.connect(soft)
    soft.connect(audio.destination)
    for (const { at, lasts, slide, loud } of BLOP_SOUNDS[name]) {
      const start = now + at
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.setValueAtTime(slide[0], start)
      slide.slice(1).forEach((pitch, i) => tone.frequency.exponentialRampToValueAtTime(pitch, start + (lasts * (i + 1)) / (slide.length - 1)))
      volume.gain.setValueAtTime(0, start)
      volume.gain.linearRampToValueAtTime(loud, start + Math.min(0.012, lasts * 0.2))
      volume.gain.exponentialRampToValueAtTime(0.001, start + lasts)
      tone.connect(volume)
      volume.connect(out)
      tone.start(start)
      tone.stop(start + lasts + 0.02)
    }
    playing = out
  } catch { /* a page without sound still has Blop */ }
}

/** Stops whatever is sounding. */
export function hushBlop() {
  if (!playing || !audio) return
  playing.gain.cancelScheduledValues(audio.currentTime)
  playing.gain.setTargetAtTime(0, audio.currentTime, 0.012)
  playing = null
}
