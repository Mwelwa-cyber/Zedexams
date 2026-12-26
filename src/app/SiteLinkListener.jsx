/**
 * SiteLinkListener — the Android app: a tapped link to zedexams.com opens its
 * page here. Which addresses the phone hands over is the list in
 * AndroidManifest.xml; which are safe is shared/utils/appLink.
 *
 * One event does it all. Capacitor keeps the link that started the app until
 * this listens. Its other way to ask, getLaunchUrl, is not used: it goes on
 * answering with that same link after the page is loaded again. A link Android
 * hands back from the list of recent apps is dropped by MainActivity.
 *
 * The page opens once sign-in has settled and the start screen has moved on to
 * Home, so Home is behind it for the phone's Back button. With nobody signed in
 * it opens too: the guards ask for a sign-in where the page needs one and come
 * back to it. In the middle of a quiz, an exam, a game or unsaved work it asks.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { activeContexts } from '../services/entitlements/activity'
import ConfirmDialog from '../shared/components/ConfirmDialog'
import { siteLinkPath } from '../shared/utils/appLink'
import { findTopDialog, pageAsksBeforeLeaving } from '../shared/utils/backHandlerCore'
import { hasPopGuard } from '../shared/utils/navHistoryCore'
import { isCriticalWorkInFlight } from '../utils/criticalWork'
import { getRoleLandingPath } from '../utils/navigation'
import { openInBrowser } from '../utils/openInBrowser'
import { SITE_ORIGIN, nativePlugin } from '../utils/runtime'

const isJoining = (pathname) => pathname === '/register'
// An open window counts too: a quiz whose own "Leave?" is up no longer says it is one.
const busy = (pathname) => activeContexts().length > 0 || pageAsksBeforeLeaving() || hasPopGuard()
  || isCriticalWorkInFlight() || isJoining(pathname) || Boolean(findTopDialog(document, window))

/** Call `onLink(url)` for every link. Returns a function that stops listening. */
function onLinkTapped(onLink) {
  let handle = null
  let stopped = false
  Promise.resolve(nativePlugin('App')?.addListener('appUrlOpen', (event) => { if (!stopped) onLink(event?.url) }))
    .then((h) => { handle = h; if (stopped) h?.remove?.() })
    .catch(() => {})
  return () => { stopped = true; handle?.remove?.() }
}

export default function SiteLinkListener() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { currentUser, userProfile, loading, authReady } = useAuth()
  const [link, setLink] = useState(null) // waiting for sign-in to settle
  const [asking, setAsking] = useState(null) // waiting for an answer

  useEffect(() => onLinkTapped((url) => {
    const path = siteLinkPath(url)
    if (path) setLink(path)
    else if (typeof url === 'string' && url.startsWith(`${SITE_ORIGIN}/`)) openInBrowser(url.slice(SITE_ORIGIN.length))
  }), [])

  const settled = authReady && !loading
  // "/" sends a signed-in person on to their Home; wait for that.
  const ready = settled && (!currentUser || (userProfile && pathname !== '/'))
  useEffect(() => {
    if (!link) return
    // Signed in but not joined yet: no page can open before the form is done.
    if (settled && currentUser && !userProfile && isJoining(pathname)) { setLink(null); return }
    if (!ready) return
    setLink(null)
    const to = link === '/' && userProfile ? getRoleLandingPath(userProfile) : link
    if (to === `${pathname}${search}`) { setAsking(null); return }
    if (busy(pathname)) setAsking(to)
    else navigate(to)
  }, [link, ready, settled, currentUser, userProfile, pathname, search, navigate])

  if (!asking) return null
  // Last in <body>, so it lies over a question the page has open.
  return createPortal(
    <ConfirmDialog
      open
      emphasis="cancel"
      title="Open the link now?"
      message="You are in the middle of something here. What you have not finished or saved may be lost. You can tap the link again later."
      cancelLabel="Stay here"
      confirmLabel="Open the link"
      onCancel={() => setAsking(null)}
      onConfirm={() => { setAsking(null); navigate(asking) }}
    />,
    document.body,
  )
}
