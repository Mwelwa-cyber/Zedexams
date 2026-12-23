/**
 * One switch for every sound a learner hears.
 *
 * There are two mutes on the device: quizzes and results (utils/soundEffects)
 * and the games (features/games/lib/gameSounds, its own key). Settings showed a
 * third, saved on the account, that neither of them read. This drives both real
 * ones; the mute buttons inside a quiz or a game still move their own.
 *
 * Pure apart from localStorage: `test:all-sounds`, which also holds GAMES_KEY
 * to the key the games use.
 */
import { isMuted, setMuted } from './soundEffects.js'

export const GAMES_KEY = 'zedexams_games_muted'

function gamesMuted() {
  try { return localStorage.getItem(GAMES_KEY) === '1' } catch { return false }
}

/** On only when nothing is muted, so turning the switch on always helps. */
export function allSoundsOn() {
  return !isMuted() && !gamesMuted()
}

export function setAllSounds(on) {
  setMuted(!on)
  try { localStorage.setItem(GAMES_KEY, on ? '0' : '1') } catch { /* storage off: nothing to keep */ }
  return allSoundsOn()
}
