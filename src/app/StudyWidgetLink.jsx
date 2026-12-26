/**
 * StudyWidgetLink — the app side of the Android home screen widget's taps.
 *
 * A tap on the widget (Continue, the streak, the exam countdown, the next
 * reminder) opens the app with the page it wants. This takes that page once
 * at start, and again whenever a tap brings the running app forward, and
 * navigates there. Only pages inside the app are followed (shared/utils/appLink).
 *
 * It also empties the widgets once auth has settled with nobody signed in, so
 * a signed-out phone never shows the last learner's streak or plan, and never
 * keeps their question of the day widget key.
 *
 * Headless. A no-op on the web and on an APK without the widget.
 */
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isNativePlatform } from '../utils/runtime'
import { clearStudyWidget, onWidgetOpen, takeWidgetLaunchRoute } from '../utils/studyWidgetBridge'
import { clearQuizWidget } from '../utils/quizWidgetBridge'
import { inAppLink } from '../shared/utils/appLink'

export default function StudyWidgetLink() {
  const navigate = useNavigate()
  const { currentUser, loading, authReady } = useAuth()
  // The phone gives the page of a tap once. `navigate` changes with every page
  // change, and the start screen changes page while the answer is on its way,
  // so listening runs once and reads the newest `navigate` from here.
  const navigateRef = useRef(navigate)
  useEffect(() => { navigateRef.current = navigate })

  useEffect(() => {
    if (!isNativePlatform()) return undefined
    let alive = true
    const go = (route) => {
      if (!alive || !route) return
      navigateRef.current(inAppLink(route) || '/dashboard')
    }
    takeWidgetLaunchRoute().then(go).catch(() => {})
    const stop = onWidgetOpen(go)
    return () => {
      alive = false
      stop()
    }
  }, [])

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
