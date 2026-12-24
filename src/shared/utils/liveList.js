import { isBlindEmpty } from './liveRead.js'

/**
 * For a LIVE list (onSnapshot with `{ includeMetadataChanges: true }`): tells
 * "nothing there" apart from "could not look".
 *
 * An empty answer from the device is not believed. It is usually replaced by
 * the server's own answer within a second, so the page keeps its loading state
 * for a moment and only then says it could not load. When the connection comes
 * back the listener delivers by itself and `onRows` runs.
 *
 * Works for a single document too: "does not exist" from the device is the
 * same guess. Pure: takes the snapshot, never the SDK.
 */
export function settleBlind(onRows, onBlind, waitMs = 6000) {
  let timer = null
  const stop = () => { clearTimeout(timer); timer = null }
  return {
    next(snap) {
      const blind = typeof snap?.exists === 'function'
        ? !snap.exists() && Boolean(snap.metadata?.fromCache)
        : isBlindEmpty(snap)
      if (blind) {
        if (timer === null) timer = setTimeout(onBlind, waitMs)
        return
      }
      stop()
      onRows(snap)
    },
    stop,
  }
}
