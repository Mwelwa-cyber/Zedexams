import { useCallback, useEffect } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import useAppReturn from '../../../shared/hooks/useAppReturn'

// Native-only, renders nothing. Mounted from App.jsx behind isNativePlatform()
// so the web bundle never loads the billing plugin. Checks the Google account's
// payments after sign-in, on the way back to the app and when the internet
// returns; playBillingRestore.js decides how often. The first check waits 3s to
// stay off the app-boot network burst (Firestore snapshot + auth + first route
// all land in the first seconds).
export default function NativePlayBillingSync() {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null

  const check = useCallback(() => {
    import('../../../utils/playBillingRestore')
      .then((m) => m.maybeRestorePlayPurchases(uid))
      .catch(() => {})
  }, [uid])

  useEffect(() => {
    if (!uid) return undefined
    const timer = setTimeout(check, 3000)
    window.addEventListener('online', check)
    return () => { clearTimeout(timer); window.removeEventListener('online', check) }
  }, [uid, check])
  useAppReturn(Boolean(uid), check)

  return null
}
