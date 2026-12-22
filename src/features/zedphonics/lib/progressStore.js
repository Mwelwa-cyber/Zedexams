/**
 * Which lessons and birds games have been finished, kept on this device only and apart for each
 * signed-in account. Nothing is written to the database in this first part.
 */
import { readArray, readJson, writeJson } from '../../../shared/utils/safeStorage.js'
import { BIRD_GROUPS } from './birds.js'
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

const birdsKey = (uid) => `zedexams:zedphonics:birds:${uid || 'guest'}`

/** How many parts of each group of the birds game are done: { 1: 2 }. */
export function readBirds(uid) {
  const saved = readJson(birdsKey(uid), {})
  return Object.fromEntries(BIRD_GROUPS.map(({ n, parts }) => [n, Math.min(parts.length, Math.max(0, Math.trunc(Number(saved?.[n])) || 0))]))
}

/** Marks part `at` (from 0) of a group done and returns them all. */
export function markBirds(uid, n, at) {
  const saved = readBirds(uid)
  if (!(at + 1 > saved[n])) return saved
  const next = { ...saved, [n]: at + 1 }
  writeJson(birdsKey(uid), next)
  return next
}
