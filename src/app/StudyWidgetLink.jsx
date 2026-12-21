/**
 * StudyWidgetLink — the app side of the Android home screen widget's taps.
 *
 * A tap on the widget (Continue, the streak, the exam countdown, the next
 * reminder) opens the app with the page it wants. This takes that page once
 * at start, and again whenever a tap brings the running app forward, and
 * navigates there. Only plain in-app paths are followed (safeWidgetRoute).
 *
 * It also wipes the widgets back to "Sign in" once auth has settled with
 * nobody signed in, so a signed-out phone never shows the last learner's
 * streak or plan, and never keeps their question of the day widget key.
 *
 * Headless. A no-op on the web and on an APK without the widget.
 */
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isNativePlatform } from '../utils/runtime'
import { clearStudyWidget, onWidgetOpen, takeWidgetLaunchRoute } from '../utils/studyWidgetBridge'
import { clearQuizWidget } from '../utils/quizWidgetBridge'
import { safeWidgetRoute } from '../utils/studyWidgetRoute'

export default function StudyWidgetLink() {
  const navigate = useNavigate()
  const { currentUser, loading, authReady } = useAuth()

  useEffect(() => {
    if (!isNativePlatform()) return undefined
    let alive = true
    const go = (route) => {
      if (!alive || !route) return
      navigate(safeWidgetRoute(route))
    }
    takeWidgetLaunchRoute().then(go).catch(() => {})
    const stop = onWidgetOpen(go)
    return () => {
      alive = false
      stop()
    }
  }, [navigate])

  const signedOut = authReady && !loading && !currentUser
  useEffect(() => {
    if (signedOut && isNativePlatform()) {
      clearStudyWidget()
      // The question of the day widget's key goes too.
      clearQuizWidget()
    }
  }, [signedOut])

  return null
}
