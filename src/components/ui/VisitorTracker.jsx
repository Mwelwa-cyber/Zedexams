/**
 * VisitorTracker — fires a first-party page-view beacon on every client-
 * side navigation, feeding the /admin/visitors dashboard.
 *
 * Render-null side-effect component (same pattern as ScrollToTop): it
 * listens for pathname changes via useLocation and calls trackPageview.
 * All the consent + best-effort logic lives in utils/visitorTracking; this
 * is just the router glue. Must be rendered inside <BrowserRouter>.
 */
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { trackPageview } from '../../utils/visitorTracking'

const NOT_LEARNERS = ['teacher', 'admin', 'superAdmin']

export default function VisitorTracker() {
  const { pathname } = useLocation()
  const { authReady, currentUser, userProfile } = useAuth()
  // Read through a ref: auth settling must not count the page a second time,
  // and the page view does not wait for it.
  const notLearner = useRef(false)
  notLearner.current = authReady === true && (!currentUser || NOT_LEARNERS.includes(userProfile?.role))
  useEffect(() => {
    trackPageview(pathname, notLearner.current ? { learner: false } : undefined)
  }, [pathname])
  return null
}
