/**
 * NotificationLinkListener — opens the page a tapped push notification links
 * to when a ZedExams tab is already open.
 *
 * public/firebase-messaging-sw.js sends the link here and waits for an answer
 * before it focuses this tab. Answering is what stops it opening a second tab,
 * so a message past its deadline is ignored: the new tab is already open.
 *
 * The Android app has no service worker: there PushTapListener takes the tap from
 * the phone, and SiteLinkListener a tapped link to zedexams.com.
 */
import { lazy, Suspense, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { isNativePlatform } from '../utils/runtime'

// The website never downloads them.
const PushTapListener = lazy(() => import('./PushTapListener'))
const SiteLinkListener = lazy(() => import('./SiteLinkListener'))

export default function NotificationLinkListener() {
  return isNativePlatform()
    ? <Suspense fallback={null}><PushTapListener /><SiteLinkListener /></Suspense>
    : <WebPushListener />
}

function WebPushListener() {
  const navigate = useNavigate()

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
      navigate(`${url.pathname}${url.search}${url.hash}`)
    }
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [navigate])

  return null
}
