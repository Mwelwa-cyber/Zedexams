/**
 * The buzz when someone is about to leave a quiz: short, uneven bursts, like
 * something small cracking. Only where a page may do it (Android browsers; the
 * ZedExams app once it asks for the permission). iPhones and computers do
 * nothing. The page's sound switch and "less movement" both turn it off.
 */
import { isMuted } from '../../utils/soundEffects.js'

// On, off, on, off… in thousandths of a second.
export const CRACK = [14, 26, 12, 20, 40, 28, 16, 22, 75]

export function buzzOnLeave(muted = isMuted) {
  try {
    if (muted()) return false
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false
    return Boolean(navigator.vibrate?.(CRACK))
  } catch {
    return false
  }
}
