/**
 * CrashPageLogger — writes each page the user opens to the Crashlytics log, so
 * an Android crash report shows the pages visited before the crash.
 *
 * Headless. A no-op on the web; see src/utils/crashPageLog.js for what is
 * logged (the route with identifiers masked) and why it is not analytics.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { logPageToCrashReport } from '../utils/crashPageLog.js'

export default function CrashPageLogger() {
  const { pathname } = useLocation()
  useEffect(() => {
    logPageToCrashReport(pathname)
  }, [pathname])
  return null
}
