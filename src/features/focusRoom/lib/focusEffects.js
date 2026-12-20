/**
 * What happens when a Focus room phase ends, wherever the learner is: the
 * cue's sound (unless sound is off, or the phase ended while the app was
 * closed), the cue's words on every open screen, and — when STUDY ended —
 * today's count on this device, the study history row and the streak and XP.
 *
 * Only the caller that settled the phase (focusTimerStore.settleStoredTimer)
 * runs this, so each finished session is counted once.
 */
import { readJson, writeJson } from '../../../shared/utils/safeStorage.js'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import { auth } from '../../../firebase/config'
import { recordLearning } from '../../../utils/learningDay'
import { historyEntry, sessionsToday, TONES } from './focusRoomCore.js'
import { announceCue } from './focusTimerStore.js'
import { playCue } from './focusSounds.js'
import { saveStudySession } from '../services/studyHistoryService.js'

export const SOUND_KEY = 'zs:focus:sound'
export const SESSIONS_KEY = 'zs:focus:sessions'
export const SESSIONS_EVENT = 'zs:focus-sessions-change'

export function readSound() {
  const saved = readJson(SOUND_KEY, null)
  return {
    on: saved?.on !== false,
    tone: Number.isInteger(saved?.tone) && saved.tone >= 0 && saved.tone < TONES.length ? saved.tone : 0,
  }
}

/** Play a cue the learner asked for just now (Start pressed). */
export function playNow(cue) {
  const sound = readSound()
  if (sound.on) playCue(cue, sound.tone)
  announceCue(cue, false)
}

export function handleSettled(out) {
  if (!out) return
  if (!out.late) {
    const sound = readSound()
    if (sound.on) playCue(out.cue, sound.tone)
  }
  announceCue(out.cue, out.late)
  if (!out.finished) return

  const endedAt = new Date(out.finished.endedAt || Date.now())
  const day = lusakaDayString(endedAt)
  const count = sessionsToday(readJson(SESSIONS_KEY, null), day) + 1
  writeJson(SESSIONS_KEY, { day, count })
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try { window.dispatchEvent(new CustomEvent(SESSIONS_EVENT, { detail: { day, count } })) } catch { /* old browser */ }
  }

  const uid = auth?.currentUser?.uid
  if (!uid) return
  saveStudySession(uid, out.finished.sessionId, historyEntry({ uid, finished: out.finished, day }))
    .catch((err) => { console.warn('focus room: study history not saved', err?.code || err) })
  recordLearning({ kind: 'focus', id: out.finished.sessionId, now: endedAt })
}
