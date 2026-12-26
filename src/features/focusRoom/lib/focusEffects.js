/**
 * What happens when a Focus room phase ends, wherever the learner is: the
 * cue's sound (unless sound is off, or the phase ended while the app was
 * closed, or the phone rings it: see hooks/useFocusAlarm), the cue's words on every open screen, and — when STUDY ended —
 * today's count on this device, the study history row and the streak and XP.
 *
 * Only the caller that settled the phase (focusTimerStore.settleStoredTimer)
 * runs this, so each finished session is counted once, for the account whose
 * timer it was.
 */
import { readJson, writeJson } from '../../../shared/utils/safeStorage.js'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { auth } from '../../../firebase/config'
import { recordLearning } from '../../../utils/learningDay'
import { historyEntry, sessionsToday, TONES } from './focusRoomCore.js'
import { announceCue, ownedKey, readOwned, settleStoredTimer } from './focusTimerStore.js'
import { playCue } from './focusSounds.js'
import { saveStudySession } from '../services/studyHistoryService.js'

export const SOUND_KEY = 'zs:focus:sound'
export const SESSIONS_KEY = 'zs:focus:sessions'
export const SESSIONS_EVENT = 'zs:focus-sessions-change'
// The sound switch changed, or the phone was just allowed to ring.
export const FOCUS_SOUND_EVENT = 'zs:focus-sound-change'

// Android app: the phone holds an alarm for the end of this phase.
let phoneRings = false
export function setPhoneRings(rings) { phoneRings = rings }

export function readSound() {
  const saved = readJson(SOUND_KEY, null)
  return {
    on: saved?.on !== false,
    tone: Number.isInteger(saved?.tone) && saved.tone >= 0 && saved.tone < TONES.length ? saved.tone : 0,
  }
}

export function saveSound(sound) {
  writeJson(SOUND_KEY, sound)
  window.dispatchEvent(new Event(FOCUS_SOUND_EVENT))
}

/** Play a cue the learner asked for just now (Start pressed). */
export function playNow(cue) {
  const sound = readSound()
  if (sound.on) playCue(cue, sound.tone)
  announceCue(cue, false)
}

/** This account's finished study sessions for a Lusaka day, on this device. */
export function readSessions(uid, day = lusakaDayString()) {
  return sessionsToday(readOwned(SESSIONS_KEY, uid), day)
}

/**
 * Settle this account's timer if its phase has run out. Does nothing while the
 * signed-in account is not `uid` (one learner signing out as another signs
 * in): the phase waits for its owner. Returns the settle event, or null.
 */
export function settleFor(uid, now = Date.now()) {
  if ((auth?.currentUser?.uid || null) !== (uid || null)) return null
  const out = settleStoredTimer(now, uid)
  handleSettled(out, uid)
  return out
}

function handleSettled(out, uid) {
  if (!out) return
  // Not on screen and the phone rings: one sound, not two.
  const leaveCueToPhone = phoneRings && document.visibilityState === 'hidden'
  if (!out.late && !leaveCueToPhone) {
    const sound = readSound()
    if (sound.on) playCue(out.cue, sound.tone)
  }
  announceCue(out.cue, out.late)
  if (!out.finished) return

  const endedAt = new Date(out.finished.endedAt || Date.now())
  const day = lusakaDayString(endedAt)
  const count = readSessions(uid, day) + 1
  writeJson(ownedKey(SESSIONS_KEY, uid), { day, count })
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(SESSIONS_EVENT, { detail: { day, count } })) } catch { /* old browser */ }
  }

  if (!uid) return
  saveStudySession(uid, out.finished.sessionId, historyEntry({ uid, finished: out.finished, day }))
    .catch((err) => { console.warn('focus room: study history not saved', err?.code || err) })
  recordLearning({ kind: 'focus', id: out.finished.sessionId, now: endedAt })
}
