/**
 * LastPage — opens the last page again when Android closed the app in the
 * background (rules in lastPageCore.js).
 *
 * It acts once, on a cold start from the app icon or the recent-apps list. When
 * the start came from a widget, a study reminder, a notification or a link, that
 * page wins: the phone says so (ZedAppLaunch, AppLaunchPlugin.java). An app without
 * that plugin never reopens a page. Home is opened first, so the phone's Back
 * goes there.
 *
 * Headless, and does nothing on the website.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getRoleLandingPath } from '../utils/navigation'
import { isNativePlatform, nativePlugin } from '../utils/runtime'
import { LAST_PAGE_KEY, lastPageRecord, pageToReopen } from './lastPageCore.js'

const read = () => { try { return localStorage.getItem(LAST_PAGE_KEY) } catch { return null } }
function keep(record) {
  try {
    if (record) localStorage.setItem(LAST_PAGE_KEY, record)
    else localStorage.removeItem(LAST_PAGE_KEY)
  } catch { /* storage full or shut: the app opens on Home, as before */ }
}

/** Did the person just open the app, and not a widget, reminder, notification or link? */
async function openedByIcon() {
  try {
    const launch = await nativePlugin('ZedAppLaunch')?.takeLaunch()
    return launch?.plain === true
  } catch {
    return false
  }
}

export default function LastPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { currentUser, userProfile, authReady } = useAuth()
  const native = isNativePlatform()
  const path = `${location.pathname}${location.search}`
  // What was kept before this start, until it is used or dropped. A reload
  // inside the app starts on its own page, not on "/", and has nothing to do.
  const [kept, setKept] = useState(() => (native && location.pathname === '/' ? read() : null))
  const [asked, setAsked] = useState(false)
  // A page opened again is kept again only once the person leaves the app from
  // it, so a page that breaks the app is never opened twice by itself.
  const reopened = useRef(null)

  useEffect(() => {
    if (!kept || asked) return undefined
    let alive = true
    openedByIcon().then((yes) => {
      if (!alive) return
      setAsked(true)
      if (!yes) setKept(null)
    }).catch(() => {})
    return () => { alive = false }
  }, [kept, asked])

  const uid = currentUser?.uid
  useEffect(() => {
    if (!kept || !asked || !authReady) return
    if (uid && location.pathname === '/') return // still on the way to Home
    const home = uid && userProfile ? getRoleLandingPath(userProfile) : null
    const again = home !== '/admin' && location.pathname === home && pageToReopen({ raw: kept, uid, now: Date.now() })
    setKept(null)
    keep(null)
    if (again) {
      reopened.current = { path: again, open: false }
      navigate(again)
    }
  }, [kept, asked, authReady, uid, userProfile, location.pathname, navigate])

  // Kept on every move, and once more when the app goes to the background: the
  // half hour counts from then, and the paper studio changes its address by itself.
  useEffect(() => {
    if (!native || kept || !authReady) return undefined
    const save = () => keep(lastPageRecord({ path: `${window.location.pathname}${window.location.search}`, uid, now: Date.now() }))
    const again = reopened.current
    if (again && path === again.path) again.open = true
    else if (!again || again.open) {
      reopened.current = null
      save()
    }
    document.addEventListener('visibilitychange', save)
    return () => document.removeEventListener('visibilitychange', save)
  }, [native, kept, authReady, uid, path])

  return null
}
