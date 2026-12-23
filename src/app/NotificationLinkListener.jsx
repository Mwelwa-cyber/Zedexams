/**
 * NotificationLinkListener — opens the page a tapped push notification links
 * to when a ZedExams tab is already open.
 *
 * public/firebase-messaging-sw.js sends the link here and waits for an answer
 * before it focuses this tab. Answering is what stops it opening a second tab,
 * so a message past its deadline is ignored: the new tab is already open.
 *
 * Headless. Web only: the Android app has no service worker, and its taps go
 * through services/notifications/nativePush.js.
 */
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

export default function NotificationLinkListener() {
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
