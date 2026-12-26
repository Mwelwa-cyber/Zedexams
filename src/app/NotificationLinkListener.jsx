/**
 * NotificationLinkListener — opens the page a tapped push notification links
 * to when a ZedExams tab is already open.
 *
 * public/firebase-messaging-sw.js sends the link here and waits for an answer
 * before it focuses this tab. Answering is what stops it opening a second tab,
 * so a message past its deadline is ignored: the new tab is already open.
 *
 * The Android app has no service worker: there PushTapListener takes the tap from
 * the phone and SiteLinkListener a tapped link to zedexams.com.
 *
 * On both, OutsideTapOpener opens the page and asks first in the middle of a quiz.
 */
import { lazy, Suspense, useEffect, useState } from 'react'
import { openFromTap } from '../shared/utils/outsideTap'
import { isNativePlatform } from '../utils/runtime'

// The website never downloads the first two, and the third only on a tap.
const PushTapListener = lazy(() => import('./PushTapListener'))
const SiteLinkListener = lazy(() => import('./SiteLinkListener'))
const OutsideTapOpener = lazy(() => import('./OutsideTapOpener'))

export default function NotificationLinkListener() {
  return isNativePlatform()
    ? <Suspense fallback={null}><PushTapListener /><SiteLinkListener /><OutsideTapOpener /></Suspense>
    : <WebPushListener />
}

function WebPushListener() {
  const [tapped, setTapped] = useState(false)

  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return undefined
    const onMessage = (event) => {
      const { type, link, expiresAt } = event.data || {}
      if (type !== 'OPEN_NOTIFICATION_LINK' || Date.now() > expiresAt) return
      let url
      try { url = new URL(link, window.location.origin) } catch { return }
      if (url.origin !== window.location.origin) return
      event.ports?.[0]?.postMessage('opened')
      openFromTap(`${url.pathname}${url.search}${url.hash}`)
      setTapped(true)
    }
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [])

  return tapped ? <Suspense fallback={null}><OutsideTapOpener /></Suspense> : null
}
