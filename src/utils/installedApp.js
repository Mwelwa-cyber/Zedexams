import { useEffect, useState } from 'react'
import { isNativePlatform } from './runtime'

/**
 * The Android app's own version, as Google Play knows it: { version, build }.
 * Null on the website, while it is being read, and when it cannot be read.
 * (VITE_APP_VERSION is the website's number, not this one.)
 */
export default function useInstalledApp() {
  const [app, setApp] = useState(null)
  useEffect(() => {
    if (!isNativePlatform()) return undefined
    let cancelled = false
    import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((info) => { if (!cancelled && info) setApp({ version: info.version, build: Number(info.build) || null }) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  return app
}
