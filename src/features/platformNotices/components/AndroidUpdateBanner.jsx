/**
 * AndroidUpdateBanner — tells an old Android app that a newer one is out.
 *
 * The website updates by itself; the app changes only when Google Play installs
 * a new version. An admin sets two numbers in /admin/settings, Android app:
 *
 *   Latest build                 an older app shows a yellow strip. "Not now"
 *                                puts it away for a week.
 *   Oldest version still allowed an app older than this shows MustUpdatePage
 *                                and nothing else. Empty (0) stops nobody.
 *
 * The page never shows on the website, to an admin, with no internet, in the
 * middle of a quiz or an exam, or when the settings could not be read. Rules:
 * lib/androidUpdateCore.js.
 */
import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import useInstalledApp from '../../../utils/installedApp'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { activeContexts } from '../../../services/entitlements/activity'
import { playStoreUrl, stripAwayRecord, stripIsAway, updateNeeded } from '../lib/androidUpdateCore.js'

const MustUpdatePage = lazy(() => import('./MustUpdatePage'))
const DISMISS_KEY = 'examprep:androidUpdateDismissed'

export default function AndroidUpdateBanner() {
  const { settings, loaded, live } = usePlatformSettings()
  const app = useInstalledApp()
  const { isAdmin, authReady } = useAuth()
  const location = useLocation()
  const [blocked, setBlocked] = useState(false)
  const [away, setAway] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) || '' } catch { return '' }
  })

  const latest = Number(settings.androidLatestBuild || 0)

  const need = updateNeeded({ installed: app?.build, latest, oldestAllowed: settings.androidMinBuild })
  const must = need === 'must' && loaded && live && authReady && !isAdmin

  // Asked again on each page move, a moment after the page behind has said
  // whether a quiz or an exam is going on.
  useEffect(() => {
    if (!must) { setBlocked(false); return undefined }
    const timer = setTimeout(() => setBlocked(navigator.onLine !== false && activeContexts().length === 0), 300)
    return () => clearTimeout(timer)
  }, [must, location.key])

  if (!need) return null
  const link = playStoreUrl(settings.androidApkUrl)
  if (blocked) return <Suspense fallback={null}><MustUpdatePage link={link} /></Suspense>
  if (stripIsAway(away, latest, Date.now())) return null

  function dismiss() {
    const record = stripAwayRecord(latest, Date.now())
    try { localStorage.setItem(DISMISS_KEY, record) } catch { /* ignore */ }
    setAway(record)
  }

  return (
    <div
      className="w-full px-4 py-1 text-sm font-bold flex flex-wrap items-center justify-between gap-x-3"
      style={{ background: '#fde68a', color: '#78350f' }}
    >
      <p className="flex-1 min-w-[180px] py-1">
        <span className="font-black">Update available.</span>{' '}
        {settings.androidUpdateMessage || 'A newer ZedExams app is on Google Play.'}
      </p>
      <span className="-mx-2 flex items-center gap-1">
        <a href={link} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center px-2 underline font-black">
          Get the update
        </a>
        <button type="button" onClick={dismiss} className="min-h-[44px] px-2 underline">Not now</button>
      </span>
    </div>
  )
}
