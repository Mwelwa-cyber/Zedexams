/**
 * useFocusAlarm — Android app: the phone rings when a Focus room phase ends.
 * With the screen off, or another app open, the page is paused and its own cue
 * can't sound. While the clock runs, the phone holds one alarm for its end;
 * Pause, Reset, sign-out and a cue the page sounded itself take it away.
 *
 * A phase that ends while ZedExams is not on screen is left to the phone: the
 * alarm and its message stay until the learner is back, and the page is silent
 * (`leaveCueToPhone`). No sound cues means no alarm. The website, and an older
 * app without the alarm, are not touched.
 */
import { useEffect } from 'react'
import {
  clearPhoneFocusAlarm, phoneCanRingOnce, setPhoneFocusAlarm,
} from '../../../services/notifications/phoneNotifications'
import { CUE_TEXT } from '../lib/focusRoomCore.js'
import { FOCUS_SOUND_EVENT, readSound, setPhoneRings } from '../lib/focusEffects.js'

export default function useFocusAlarm(uid, { running, endsAt, mode }) {
  useEffect(() => {
    if (!phoneCanRingOnce()) return undefined
    let live = true
    const sync = async () => {
      if (document.visibilityState === 'hidden') return
      if (!uid || !running || !readSound().on) {
        setPhoneRings(false)
        clearPhoneFocusAlarm()
        return
      }
      const text = mode === 'study' ? CUE_TEXT.break : CUE_TEXT.again
      const rings = await setPhoneFocusAlarm({ at: endsAt, text, owner: uid })
      if (live) setPhoneRings(rings)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener(FOCUS_SOUND_EVENT, sync)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener(FOCUS_SOUND_EVENT, sync)
    }
  }, [uid, running, endsAt, mode])

  // Signed out, or somebody else signed in: their timer is not running here.
  useEffect(() => () => { setPhoneRings(false); clearPhoneFocusAlarm() }, [uid])
}
