/**
 * React hook around src/utils/soundEffects.js.
 *
 * Exposes:
 *   - isMuted (reactive, stays in sync across components)
 *   - toggleMute()
 *   - playSuccess(), playClick(), playWarning()
 *   - playRight(), playWrong(), playCheer()  (quiz answer + finish cues)
 *   - playCue(name, delay), playFinish(percent, delay)  (the other quiz cues)
 *   - primeSounds()  (call inside a click handler to satisfy iOS autoplay)
 *
 * Safe-by-design: every play call is wrapped in try/catch upstream and
 * fails silently if audio is unavailable.
 */

import { useCallback, useEffect, useState } from 'react'
import {
  isMuted as readMuted,
  toggleMute as toggleMutedRaw,
  setMuted as setMutedRaw,
  subscribeMute,
  playSuccess as playSuccessRaw,
  playClick as playClickRaw,
  playWarning as playWarningRaw,
  primeSounds as primeSoundsRaw,
  playRight as playRightRaw,
  playWrong as playWrongRaw,
  playCheer as playCheerRaw,
  playCue as playCueRaw,
  playFinish as playFinishRaw,
  unlockOnFirstTap,
} from '../utils/soundEffects'

export default function useSoundEffects() {
  const [muted, setMutedState] = useState(() => {
    try { return readMuted() } catch { return false }
  })

  useEffect(() => {
    const unsub = subscribeMute(value => setMutedState(Boolean(value)))
    // Any screen that can make a sound arms the first-tap audio start, so a
    // sound that lands after an await (a server verdict) can still play on
    // iPhone. Installs once per page load; see unlockOnFirstTap.
    try { unlockOnFirstTap() } catch {}
    return () => { try { unsub() } catch {} }
  }, [])

  const toggleMute = useCallback(() => {
    try { return toggleMutedRaw() } catch { return muted }
  }, [muted])

  const setMuted = useCallback(value => {
    try { return setMutedRaw(value) } catch { return muted }
  }, [muted])

  const playSuccess = useCallback(() => { try { playSuccessRaw() } catch {} }, [])
  const playClick   = useCallback(() => { try { playClickRaw() }   catch {} }, [])
  const playWarning = useCallback(() => { try { playWarningRaw() } catch {} }, [])
  const primeSounds = useCallback(() => { try { primeSoundsRaw() } catch {} }, [])
  const playRight   = useCallback(() => { try { playRightRaw() }   catch {} }, [])
  const playWrong   = useCallback(() => { try { playWrongRaw() }   catch {} }, [])
  const playCheer   = useCallback(() => { try { playCheerRaw() }   catch {} }, [])
  const playCue     = useCallback((name, delay) => { try { playCueRaw(name, delay) } catch {} }, [])
  const playFinish  = useCallback((pct, delay) => { try { playFinishRaw(pct, delay) } catch {} }, [])

  return {
    isMuted: muted,
    toggleMute,
    setMuted,
    playSuccess,
    playClick,
    playWarning,
    primeSounds,
    playRight,
    playWrong,
    playCheer,
    playCue,
    playFinish,
  }
}
