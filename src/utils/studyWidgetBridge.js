/**
 * studyWidgetBridge — the JS half of the Android home screen widget.
 *
 * Talks to StudyWidgetPlugin (android/app/src/main/java/com/zedexams/android/
 * StudyWidgetPlugin.java), registered in MainActivity as "ZedStudyWidget".
 * Every call is a quiet no-op on the web and on an APK built before the
 * widget existed: the widget is a nice extra, never something a page waits on.
 */
import { nativePlugin } from './runtime'

export const STUDY_WIDGET_PLUGIN = 'ZedStudyWidget'

const plugin = () => nativePlugin(STUDY_WIDGET_PLUGIN)

/** Hand the widget a fresh snapshot (studyWidgetSnapshot.buildWidgetSnapshot). */
export async function saveStudyWidget(snapshot) {
  const p = plugin()
  if (!p || typeof p.save !== 'function') return false
  try {
    await p.save({ data: JSON.stringify(snapshot) })
    return true
  } catch {
    return false
  }
}

/** Wipe the widget back to "Sign in" (on sign-out). */
export async function clearStudyWidget() {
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
