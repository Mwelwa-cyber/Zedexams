/**
 * Can this device show push notifications, and has the person allowed them?
 *
 * Both answers arrive later (they are promises), so they are kept as state:
 * `null` until known. Read again when the person comes back to the page, for
 * example from the phone's settings; allowed there, this device is connected
 * at once.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { isPushSupported, pushPermission, refreshTokenIfGranted } from '../services/notifications/fcm'

const UNKNOWN = { supported: null, permission: null }

export default function usePushStatus(uid) {
  const [status, setStatus] = useState(UNKNOWN)
  const last = useRef(null)
  const alive = useRef(true)

  const recheck = useCallback(async () => {
    const supported = await Promise.resolve(isPushSupported()).catch(() => false)
    const permission = await Promise.resolve(pushPermission()).catch(() => null)
    const now = { supported: Boolean(supported), permission }
    if (!alive.current) return now
    if (last.current === 'denied' && permission === 'granted' && uid) refreshTokenIfGranted(uid)
    last.current = permission
    setStatus(now)
    return now
  }, [uid])

  useEffect(() => {
    alive.current = true
    recheck()
    const onVisible = () => { if (document.visibilityState === 'visible') recheck() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive.current = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [recheck])

  return { ...status, setStatus, recheck }
}
