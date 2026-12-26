/**
 * studyWidgetBridge — the JS half of the Android home screen widget.
 *
 * Talks to StudyWidgetPlugin (android/app/src/main/java/com/zedexams/android/
 * StudyWidgetPlugin.java), registered in MainActivity as "ZedStudyWidget".
 * Every call is a quiet no-op on the web and on an APK built before the
 * widget existed: the widget is a nice extra, never something a page waits on.
 */
import { nativePlugin } from './runtime'
import { readJson, removeKey, writeJson } from '../shared/utils/safeStorage.js'

export const STUDY_WIDGET_PLUGIN = 'ZedStudyWidget'

const plugin = () => nativePlugin(STUDY_WIDGET_PLUGIN)

// The last snapshot, with its account beside it (never inside it).
const LAST_KEY = 'zedexams:study-widget'

/** Hand the widget a fresh snapshot (studyWidgetSnapshot.buildWidgetSnapshot). */
export async function saveStudyWidget(snapshot, uid) {
  const p = plugin()
  if (!p || typeof p.save !== 'function') return false
  try {
    writeJson(LAST_KEY, { uid, snapshot })
    await p.save({ data: JSON.stringify(snapshot) })
    return true
  } catch {
    return false
  }
}

/**
 * Change part of `uid`'s last snapshot and send it again. Nothing happens when
 * this phone holds none of theirs, or when nothing changed.
 */
export async function patchStudyWidget(uid, change) {
  if (!uid || !plugin()) return false
  const last = readJson(LAST_KEY, null)
  if (last?.uid !== uid || !last.snapshot) return false
  const next = change(last.snapshot)
  if (JSON.stringify(next) === JSON.stringify(last.snapshot)) return false
  return saveStudyWidget(next, uid)
}

/** Empty the widget (on sign-out). */
export async function clearStudyWidget() {
  removeKey(LAST_KEY)
  const p = plugin()
  if (!p || typeof p.clear !== 'function') return false
  try {
    await p.clear()
    return true
  } catch {
    return false
  }
}

/** The page a widget tap asked for when it launched the app, once, or null. */
export async function takeWidgetLaunchRoute() {
  const p = plugin()
  if (!p || typeof p.takeLaunchRoute !== 'function') return null
  try {
    const result = await p.takeLaunchRoute()
    return (result && typeof result.route === 'string' && result.route) || null
  } catch {
    return null
  }
}

/**
 * Call `onRoute(route)` whenever a widget tap brings the running app forward.
 * Returns a function that stops listening.
 */
export function onWidgetOpen(onRoute) {
  const p = plugin()
  if (!p || typeof p.addListener !== 'function') return () => {}
  let handle = null
  let stopped = false
  Promise.resolve(p.addListener('widgetOpen', (event) => {
    if (event && typeof event.route === 'string') onRoute(event.route)
  })).then((h) => {
    handle = h
    if (stopped) h?.remove?.()
  }).catch(() => {})
  return () => {
    stopped = true
    handle?.remove?.()
  }
}
