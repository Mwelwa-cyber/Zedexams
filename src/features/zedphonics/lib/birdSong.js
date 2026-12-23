import { isMuted } from '../../../utils/soundEffects.js'

/**
 * What a bird sings when it is tapped: a happy little chirp for a right one, a
 * soft low coo for another (never a buzzer at a child). Made here from a few
 * notes, so there is nothing to download, and a phone with its sound off or
 * blocked plays the same game in silence.
 */

/** Notes slide from one pitch to another: [from Hz, to Hz, start s, length s]. */
const CHIRPS = [
  [[2100, 2700, 0, 0.07], [2100, 2800, 0.09, 0.07], [2300, 3100, 0.18, 0.11]],
  [[2000, 2650, 0, 0.09], [2350, 3200, 0.13, 0.14]],
  [[2200, 2600, 0, 0.04], [2300, 2700, 0.055, 0.04], [2400, 2800, 0.11, 0.04], [2400, 3150, 0.17, 0.12]],
]
const COOS = [
  [[1240, 980, 0, 0.22]],
  [[1120, 1080, 0, 0.09], [1040, 880, 0.11, 0.15]],
  [[1080, 1180, 0, 0.07], [1160, 920, 0.08, 0.18]],
]

/** Every song is over by then, in ms. What the child must hear next, a sound or a word, waits for it. */
export const SONG = 300

/** The notes of one bird. Twelve in a row have twelve voices, a little higher or lower. */
export function songOf(bird, right) {
  const pitch = 2 ** ((((bird * 7) % 12) - 5.5) / 24)
  return { loud: right ? 0.11 : 0.09, notes: (right ? CHIRPS : COOS)[bird % 3].map(([from, to, at, long]) => [from * pitch, to * pitch, at, long]) }
}

let audio = null
let owed = null

function context() {
  const Audio = window.AudioContext || window.webkitAudioContext
  if (!audio && Audio) audio = new Audio()
  return audio
}

function play({ loud, notes }) {
  for (const [from, to, at, long] of notes) {
    const note = audio.createOscillator()
    const level = audio.createGain()
    const start = audio.currentTime + at
    note.frequency.setValueAtTime(from, start)
    note.frequency.exponentialRampToValueAtTime(to, start + long)
    level.gain.setValueAtTime(0, start)
    level.gain.linearRampToValueAtTime(loud, start + 0.012)
    level.gain.exponentialRampToValueAtTime(0.001, start + long)
    note.connect(level).connect(audio.destination)
    note.start(start)
    note.stop(start + long)
  }
}

/**
 * Starts the sound, which many phones allow only as a finger lifts. A bird is
 * caught as the finger lands, so the first one sings a moment later, or not at
 * all if that comes too late.
 */
export function wakeSong() {
  try {
    if (isMuted() || context()?.state !== 'suspended' && audio?.state !== 'interrupted') return
    audio.resume().then(() => {
      if (owed && audio.state === 'running' && Date.now() < owed.until) play(owed.song)
      if (audio.state === 'running') owed = null
    }).catch(() => {})
  } catch { /* no sound here: the game goes on */ }
}

/** Sings for the bird that was tapped. Call it only for a tap. */
export function sing(bird, right) {
  if (isMuted()) return
  try {
    const song = songOf(bird, right)
    if (!context()) return
    if (audio.state === 'running') { play(song); return }
    owed = { song, until: Date.now() + 400 }
    wakeSong()
  } catch { /* no sound here: the game goes on */ }
}
