/**
 * Opening the page a tap from outside asks for: a push notification, a ringing
 * reminder, a home screen widget, a link to our website. All of them go through
 * here, so the learner is asked first in the middle of a quiz, an exam or
 * unsaved work (src/app/OutsideTapOpener.jsx).
 *
 * The caller has already checked the address (appLink.js) and whose tap it is.
 */
let opener = null
let early = null // a tap from before the opener was on the page

export function openFromTap(path) {
  if (!path) return
  if (opener) opener(path)
  else early = path
}

/** @returns {() => void} stops listening */
export function onTapToOpen(fn) {
  opener = fn
  if (early) { const path = early; early = null; fn(path) }
  return () => { if (opener === fn) opener = null }
}
