/**
 * Which lessons, birds games, word games, everyday words, stories and quick checks have been finished, kept on this device only and
 * apart for each signed-in account. Nothing is written to the database in this first part.
 */
import { readArray, readJson, readPositiveInt, writeJson } from '../../../shared/utils/safeStorage.js'
import { BIRD_GROUPS } from './birds.js'
import { A_DAY, KNOWN, NO_DAYS } from './everydayCore.js'
import { EVERYDAY_WORDS } from './everydayWords.js'
import { STORIES } from './stories.js'
import { STAGES, lessonFor } from './zedphonicsContent.js'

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

const matchedKey = (uid, game) => `zedexams:zedphonics:${game.id}:${uid || 'guest'}`

/** The words of a word game that earned a star, the longest ago first. */
export function readMatched(uid, game) {
  const ids = game.groups.flatMap((g) => g.items.map((w) => w.id))
  return [...new Set(readArray(matchedKey(uid, game)).filter((id) => ids.includes(id)))]
}

/** Gives a word its star, now the latest, and returns them all. */
export function markMatched(uid, game, id) {
  writeJson(matchedKey(uid, game), [...readMatched(uid, game).filter((x) => x !== id), id])
  return readMatched(uid, game)
}

const storiesKey = (uid) => `zedexams:zedphonics:stories:${uid || 'guest'}`

/** The short stories read to the end. */
export const readStories = (uid) => {
  const saved = readArray(storiesKey(uid))
  return STORIES.map((s) => s.id).filter((id) => saved.includes(id))
}

/** Marks a story read and returns them all. */
export function markStory(uid, id) {
  const read = readStories(uid)
  if (read.includes(id)) return read
  writeJson(storiesKey(uid), [...read, id])
  return readStories(uid)
}

const passedKey = (uid) => `zedexams:zedphonics:passed:${uid || 'guest'}`
const openKey = (uid) => `zedexams:zedphonics:all-open:${uid || 'guest'}`

/** The highest stage whose quick check was passed, 0 to 10. */
export const readPassed = (uid) => Math.min(STAGES.length, readPositiveInt(passedKey(uid)) || 0)

/** Passing a check passes every stage before it too. */
export function markPassed(uid, stage) {
  if (stage > readPassed(uid)) writeJson(passedKey(uid), stage)
}

/** A teacher's or an admin's own switch: every stage open, whatever has been passed. */
export const readAllOpen = (uid) => readJson(openKey(uid), false) === true
export const writeAllOpen = (uid, open) => writeJson(openKey(uid), Boolean(open))

/** What is open: `passed`, `allOpen`, and `openTo`, the highest open stage. */
export function readAccess(uid) {
  const passed = readPassed(uid)
  const allOpen = readAllOpen(uid)
  return { passed, allOpen, openTo: allOpen ? STAGES.length : Math.min(STAGES.length, passed + 1) }
}

const everydayKey = (uid) => `zedexams:zedphonics:everyday:${uid || 'guest'}`

/** The days of everyday words so far, in the shape everydayCore.js works with. */
export function readEveryday(uid) {
  const saved = readJson(everydayKey(uid), null)
  if (!saved || typeof saved !== 'object') return NO_DAYS
  const whole = (n) => Math.max(0, Math.trunc(Number(n)) || 0)
  const real = (list) => (Array.isArray(list) ? EVERYDAY_WORDS.filter((w) => list.includes(w)) : [])
  const words = Array.isArray(saved.words) ? saved.words.filter((w) => EVERYDAY_WORDS.includes(w)) : []
  return {
    stars: Object.fromEntries(EVERYDAY_WORDS.map((w) => [w, Math.min(KNOWN, whole(saved.stars?.[w]))])),
    missed: real(saved.missed),
    words,
    days: whole(saved.days),
    // A day with words missing is planned again.
    last: words.length === A_DAY && typeof saved.last === 'string' ? saved.last : '',
  }
}

export const writeEveryday = (uid, saved) => writeJson(everydayKey(uid), saved)
