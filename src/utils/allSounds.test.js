import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
}
const { GAMES_KEY, allSoundsOn, setAllSounds } = await import('./allSounds.js')
const { isMuted } = await import('./soundEffects.js')

assert.equal(allSoundsOn(), true, 'sound is on until somebody mutes it')
assert.equal(setAllSounds(false), false)
assert.equal(isMuted(), true, 'quiz sounds are muted')
assert.equal(store.get(GAMES_KEY), '1', 'game sounds are muted')
assert.equal(setAllSounds(true), true)
assert.equal(isMuted(), false)

store.set(GAMES_KEY, '1')
assert.equal(allSoundsOn(), false, 'muted inside a game shows as off here')

const games = readFileSync(new URL('../features/games/lib/gameSounds.js', import.meta.url), 'utf8')
assert.ok(games.includes(`const STORAGE_KEY = '${GAMES_KEY}'`), 'the games still use this key')

console.log('all sounds — all passed')
