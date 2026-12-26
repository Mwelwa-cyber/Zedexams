/**
 * Taps on push notifications in the Android app, from the messaging plugin.
 * No Firebase here: App.jsx's start-up code reads it.
 */
import { nativePlugin } from '../../utils/runtime.js'

const LAST_KEY = 'zedexams:push-opened'

/** True the first time a message id is seen. Without an id it always is. */
function firstTime(id) {
  if (!id) return true
  try {
    if (localStorage.getItem(LAST_KEY) === id) return false
    localStorage.setItem(LAST_KEY, id)
  } catch { /* storage blocked: open it */ }
  return true
}

/**
 * Call `onTap({ link, uid })` when a push notification is tapped, also for the
 * tap that started the app. Returns a function that stops listening.
 */
export function onPushTapped(onTap) {
  const p = nativePlugin('FirebaseMessaging')
  if (!p || typeof p.addListener !== 'function') return () => {}
  let handle = null
  let stopped = false
  Promise.resolve(p.addListener('notificationActionPerformed', (event) => {
    const message = event?.notification
    if (stopped || !firstTime(message?.id)) return
    const text = (value) => (typeof value === 'string' ? value : '')
    onTap({ link: text(message?.data?.link), uid: text(message?.data?.uid) })
  })).then((h) => {
    handle = h
    if (stopped) h?.remove?.()
  }).catch(() => {})
  return () => {
    stopped = true
    handle?.remove?.()
  }
}
