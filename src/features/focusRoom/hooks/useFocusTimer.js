/**
 * The Focus room timer for a screen: the stored timer (lib/focusTimerStore),
 * kept in step with every other screen and tab, ticking while it runs, and
 * settling a phase that has run out (once, wherever it is noticed first).
 */
import { useCallback, useEffect, useState } from 'react'
import { readTimer, settleStoredTimer, TIMER_EVENT, TIMER_KEY } from '../lib/focusTimerStore.js'
import { handleSettled } from '../lib/focusEffects.js'
import { secondsLeft } from '../lib/focusRoomCore.js'

export default function useFocusTimer({ enabled = true } = {}) {
  const [timer, setTimer] = useState(() => readTimer())
  const [now, setNow] = useState(() => Date.now())

  const sync = useCallback(() => { setTimer(readTimer()); setNow(Date.now()) }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onStorage = (e) => { if (!e || e.key == null || e.key === TIMER_KEY) sync() }
    window.addEventListener(TIMER_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(TIMER_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [sync])

  // Settle on arrival too: a phase that ended while the app was closed is
  // settled once, quietly (its cue is late, so no sound).
  useEffect(() => {
    if (!enabled) return undefined
    handleSettled(settleStoredTimer(Date.now()))
    return undefined
  }, [enabled])

  useEffect(() => {
    if (!enabled || !timer.running) return undefined
    const tick = () => {
      const t = Date.now()
      const out = settleStoredTimer(t)
      if (out) { handleSettled(out); return }
      setNow(t)
    }
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [enabled, timer.running])

  const left = timer.running ? secondsLeft(timer.endsAt, now) : timer.left
  return { ...timer, left }
}
