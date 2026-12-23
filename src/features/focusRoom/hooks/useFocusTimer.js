/**
 * One account's Focus room timer for a screen: the stored timer (lib/focusTimerStore),
 * kept in step with every other screen and tab, ticking while it runs, and
 * settling a phase that has run out (once, wherever it is noticed first).
 */
import { useCallback, useEffect, useState } from 'react'
import { ownedKey, readTimer, TIMER_EVENT, TIMER_KEY } from '../lib/focusTimerStore.js'
import { settleFor } from '../lib/focusEffects.js'
import { secondsLeft } from '../lib/focusRoomCore.js'

export default function useFocusTimer({ uid = null, enabled = true } = {}) {
  const [timer, setTimer] = useState(() => readTimer(uid))
  const [now, setNow] = useState(() => Date.now())

  const sync = useCallback(() => { setTimer(readTimer(uid)); setNow(Date.now()) }, [uid])

  // Another account signed in: show their timer, not the last one's.
  const [shownFor, setShownFor] = useState(uid)
  if (shownFor !== uid) {
    setShownFor(uid)
    setTimer(readTimer(uid))
  }

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onStorage = (e) => { if (!e || e.key == null || e.key === ownedKey(TIMER_KEY, uid)) sync() }
    window.addEventListener(TIMER_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(TIMER_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [sync, uid])

  // Settle on arrival too: a phase that ended while the app was closed is
  // settled once, quietly (its cue is late, so no sound).
  useEffect(() => {
    if (!enabled) return undefined
    settleFor(uid)
    return undefined
  }, [enabled, uid])

  useEffect(() => {
    if (!enabled || !timer.running) return undefined
    const tick = () => {
      const t = Date.now()
      if (settleFor(uid, t)) return
      setNow(t)
    }
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [enabled, timer.running, uid])

  const left = timer.running ? secondsLeft(timer.endsAt, now) : timer.left
  return { ...timer, left }
}
