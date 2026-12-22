/**
 * Which lessons have been finished, kept on this device only and apart for each
 * signed-in account. Nothing is written to the database in this first part.
 */
import { readArray, writeJson } from '../../../shared/utils/safeStorage.js'
import { lessonFor } from './zedphonicsContent.js'

const keyFor = (uid) => `zedexams:zedphonics:done:${uid || 'guest'}`

export function readDone(uid) {
  return readArray(keyFor(uid)).filter((s) => lessonFor(s))
}

/** Marks a sound finished and returns the full list. */
export function markDone(uid, sound) {
  const done = readDone(uid)
  if (!lessonFor(sound) || done.includes(sound)) return done
  const next = [...done, sound]
  writeJson(keyFor(uid), next)
  return next
}
