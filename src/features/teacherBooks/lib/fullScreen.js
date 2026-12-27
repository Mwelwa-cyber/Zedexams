import { isNativePlatform } from '../../../utils/runtime'

// The Android app has the whole screen already, and its web view ends a request at once.
export const canFillScreen = () => typeof document !== 'undefined' && Boolean(document.fullscreenEnabled) && !isNativePlatform()

export function fillScreen(on) {
  try {
    if (on && canFillScreen() && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  } catch { /* the browser said no: the book reads well without it */ }
}

/** A phone or tablet, where the address bar takes room a page needs. */
export const isTouch = () => Boolean(globalThis.matchMedia?.('(pointer: coarse)')?.matches)
