/**
 * Crash-report page log (Android app only).
 *
 * A native crash report from the Android app named the phone and the stack but
 * not what the learner was doing, because every page of the app runs inside one
 * Android activity. On each navigation this hands the page path to the app-local
 * `ZedCrashLog` plugin (android/.../CrashLogPlugin.java), which writes it to the
 * Crashlytics log. That log leaves the phone ONLY inside a crash or ANR report,
 * so this is not analytics: nothing is sent when the app does not crash.
 *
 * WHAT IS LOGGED
 * ──────────────
 * The path with every identifier removed (`crashPagePath`): only lowercase word
 * segments and short numbers survive, anything else becomes `:id`. So
 * `/quiz/aB3xY9…/edit` → `/quiz/:id/edit`, and `/parent/<share token>` →
 * `/parent/:id`. No query string, no hash, no user id, no name.
 *
 * Never throws and never awaits on the caller's behalf: a missing plugin (the
 * web, or an APK built before this) or a native failure is simply no log line.
 */

import { nativePlugin } from './runtime.js'

const WORD_SEGMENT = /^[a-z][a-z-]{0,39}$/
const SHORT_NUMBER = /^\d{1,4}$/
const MAX_PATH_LENGTH = 200

/**
 * Reduce a pathname to its route shape, with identifiers masked.
 * Pure — exported for the node test.
 */
export function crashPagePath(pathname) {
  const raw = String(pathname || '').split(/[?#]/)[0]
  const segments = raw.split('/').filter(Boolean)
  if (segments.length === 0) return '/'
  const masked = segments.map((segment) => (
    WORD_SEGMENT.test(segment) || SHORT_NUMBER.test(segment) ? segment : ':id'
  ))
  return `/${masked.join('/')}`.slice(0, MAX_PATH_LENGTH)
}

/** Record a page visit in the crash log. A no-op outside the Android app. */
export function logPageToCrashReport(pathname) {
  const plugin = nativePlugin('ZedCrashLog')
  if (!plugin || typeof plugin.log !== 'function') return
  try {
    const pending = plugin.log({ message: `page ${crashPagePath(pathname)}` })
    if (pending && typeof pending.catch === 'function') pending.catch(() => {})
  } catch {
    // Diagnostics only — never let logging break navigation.
  }
}
