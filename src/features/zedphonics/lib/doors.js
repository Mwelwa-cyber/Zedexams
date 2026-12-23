import { lessonFor, wordParts } from './zedphonicsContent.js'

/**
 * The four doors of the front page. `door` in the address opens one; "kinds" is
 * the page of all nine stages, which sits behind the first door.
 */
export const DOORS = Object.freeze([
  { id: 'learn', name: 'Learn my sounds' },
  { id: 'sound', name: 'Sound it out' },
  { id: 'write', name: 'Write it' },
  { id: 'stories', name: 'Stories' },
])
export const KINDS = { id: 'kinds', name: 'All my sounds' }
export const doorFor = (id) => [...DOORS, KINDS].find((d) => d.id === id) || null

/**
 * How big a door and its picture are, in layout pixels: as wide as four doors
 * fit, and never taller than the room. A computer's pieces grow with the window
 * (`z`); a phone's and a tablet's have already been scaled by the stage.
 */
export function doorFit({ w, h, wide }) {
  const z = wide ? Math.min(h / 700, w / 1240) : 1
  const room = wide ? { w: Math.min(w - 80, 1840), h: h - 48 } : { w: w - 36, h: h - 12 }
  const gap = wide ? 20 * z : 12
  const band = wide ? 104 * z : 58
  const door = { w: (room.w - 3 * gap) / 4, h: room.h - (wide ? 72 * z : 50) }
  return { z, ...room, band, u: Math.min(door.w / 200, (door.h - band) / 226), arch: Math.round(Math.min(door.w / 2, door.h * 0.42)) }
}

// A word the child can work out on the "Sound it out" page: short enough for
// big tiles, and with a tile for every letter (magic e has a quiet one).
const wordsOf = (sound) => {
  const lesson = lessonFor(sound)
  return !lesson || lesson.magic ? [] : (lesson.words || []).filter((w) => wordParts(w).length <= 4)
}

/**
 * The word on the "Sound it out" page, from a lesson already done, with that
 * lesson's sound. `pick` is 0 to 1. Before any word has been read it is null.
 */
export function wordToTry(done, pick = 0) {
  const all = done.flatMap((sound) => wordsOf(sound).map((word) => ({ sound, word })))
  return all[Math.min(all.length - 1, Math.floor(pick * all.length))] || null
}
