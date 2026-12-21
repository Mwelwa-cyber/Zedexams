/**
 * Can this device read text aloud with its own voice (speechSynthesis)?
 *
 * Read aloud uses the cloud voice first and the device voice only as a
 * fallback (signed out, offline, or the cloud voice switched off). The
 * Android app's WebView usually has no device voice at all, so that fallback
 * played nothing and the button looked broken. Callers check this first and
 * tell the learner instead.
 *
 * Pure apart from reading `window`; no React, no Firebase.
 */
import { isNativePlatform } from './runtime.js'

/** The line a learner sees when there is no voice to read with. */
export const DEVICE_VOICE_MISSING = 'Read aloud needs internet on this phone. Check your connection and try again.'

export function deviceVoiceUsable() {
  if (typeof window === 'undefined') return false
  const synth = window.speechSynthesis
  if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') return false
  // A browser may list its voices a moment late, so on the website an empty
  // list is not proof of no voice. In the app it is.
  if (!isNativePlatform()) return true
  try { return (synth.getVoices() || []).length > 0 } catch { return false }
}

// Ask once at load, so a WebView that lists voices late has listed them by
// the time a learner taps Listen.
try { if (typeof window !== 'undefined') window.speechSynthesis?.getVoices?.() } catch { /* no voice engine */ }
