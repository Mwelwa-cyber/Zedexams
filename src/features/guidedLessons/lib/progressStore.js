/**
 * What a learner has done in the guided lessons, kept on this device only and
 * apart for each signed-in account. Nothing is written to the database.
 */
import { readArray, readJson, readString, writeJson, writeString } from '../../../shared/utils/safeStorage.js'
import { lessonById } from './catalogue.js'

const key = (what, uid) => `zedexams:guided-lessons:${what}:${uid || 'guest'}`

export const readDone = (uid) => readArray(key('done', uid)).filter((id) => lessonById(id))

export function markDone(uid, id) {
  const done = readDone(uid)
  if (!done.includes(id)) writeJson(key('done', uid), [...done, id])
}

/**
 * Where a lesson was left: { i, first, missed }: the step, how many were right
 * the first time, and the steps missed so far ({ n, only }: only is the parts
 * of a picture still to label). Null when it was not left, or the lesson has
 * changed since.
 */
export function readPlace(uid, id, steps) {
  const p = readJson(key('places', uid), {})?.[id]
  const whole = (v) => Number.isInteger(v) && v >= 0
  if (!p || !whole(p.i) || !(p.i > 0 && p.i < steps.length) || !whole(p.first) || !Array.isArray(p.missed)) return null
  if (p.missed.some((m) => !steps[m?.n]?.hint)) return null
  return { i: p.i, first: p.first, missed: p.missed }
}

export function writePlace(uid, id, place) {
  const places = { ...readJson(key('places', uid), {}) }
  if (place) places[id] = place
  else delete places[id]
  writeJson(key('places', uid), places)
}

/** The friends say who they are once, before the first lesson. */
export const haveMet = (uid) => readString(key('met', uid)) === '1'
export const markMet = (uid) => writeString(key('met', uid), '1')
