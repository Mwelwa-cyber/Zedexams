/**
 * quizWidgetBridge — the JS half of the Android "Question of the day" widget.
 *
 * Talks to QuizWidgetPlugin (android/app/src/main/java/com/zedexams/android/
 * QuizWidgetPlugin.java), registered in MainActivity as "ZedQuizWidget".
 * Every call is a quiet no-op on the web and on an APK built before the
 * widget existed: the widget is an extra, never something a page waits on.
 */
import { nativePlugin } from './runtime'

export const QUIZ_WIDGET_PLUGIN = 'ZedQuizWidget'

const plugin = () => nativePlugin(QUIZ_WIDGET_PLUGIN)

/**
 * `{ placed, hasKey, keyAgeDays, owner }`, or null where there is no widget
 * (the web, an older APK).
 */
export async function quizWidgetStatus() {
  const p = plugin()
  if (!p || typeof p.status !== 'function') return null
  try {
    const s = await p.status()
    return s && typeof s === 'object' ? s : null
  } catch {
    return null
  }
}

/** Hand the widget its key (from issueQuizWidgetKey) and whose it is. */
export async function setQuizWidgetKey({ key, owner }) {
  const p = plugin()
  if (!p || typeof p.setKey !== 'function') return false
  try {
    await p.setKey({ key, owner })
    return true
  } catch {
    return false
  }
}

/** Wipe the widget back to "Open ZedExams" (on sign-out). */
export async function clearQuizWidget() {
  const p = plugin()
  if (!p || typeof p.clear !== 'function') return false
  try {
    await p.clear()
    return true
  } catch {
    return false
  }
}

/** Ask the widget to fetch today's questions again (an answer was given in the app). */
export async function refreshQuizWidget() {
  const p = plugin()
  if (!p || typeof p.refresh !== 'function') return false
  try {
    await p.refresh()
    return true
  } catch {
    return false
  }
}
