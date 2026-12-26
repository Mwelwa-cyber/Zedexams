/**
 * PushTapListener — the Android app: a tapped push notification opens its page.
 *
 * The phone draws the notification itself and, when it is tapped, starts the
 * app or brings it forward and hands the message's data to the messaging
 * plugin (`notificationActionPerformed`; a tap that started the app is kept
 * until this listens). `data.link` is the page, checked by shared/utils/appLink.
 *
 * The page opens once sign-in has settled and the start screen has moved on to
 * Home, so Home is behind it for the phone's Back button. A tap is dropped,
 * never kept for the next person, when nobody is signed in or when the message
 * says it was for another account (`data.uid`).
 *
 * Android hands the first tap back when the app is reopened from the list of
 * recent apps, so the last message opened is remembered and opened only once.
 *
 * Headless.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { onPushTapped } from '../services/notifications/pushTap'
import { inAppLink, tapIsFor } from '../shared/utils/appLink'
import { getRoleLandingPath } from '../utils/navigation'

export default function PushTapListener() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { currentUser, userProfile, loading, authReady } = useAuth()
  const [tap, setTap] = useState(null)
  const here = useRef('')
  here.current = `${pathname}${search}`

  useEffect(() => onPushTapped(setTap), [])

  const settled = authReady && !loading
  const uid = currentUser?.uid || null
  useEffect(() => {
    if (!tap || !settled) return
    if (!uid) { setTap(null); return }
    // "/" sends a signed-in person on to their Home; wait for that.
    if (!userProfile || pathname === '/') return
    setTap(null)
    if (!tapIsFor(tap.uid, uid)) return
    const link = inAppLink(tap.link)
    const to = link === '/' ? getRoleLandingPath(userProfile) : link
    if (to && to !== here.current) navigate(to)
  }, [tap, settled, uid, userProfile, pathname, navigate])

  return null
}
