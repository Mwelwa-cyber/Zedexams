import { useEffect } from 'react'
import { isNativePlatform } from '../utils/runtime'
import { warmPopupHelper } from '../firebase/authPopupHelper'

/**
 * Load the Google pop-up helper when a screen that may need it opens.
 *
 * A signed-in device skips that download at start-up, and a phone blocks a
 * pop-up that opens too long after the press, so a screen that asks a Google
 * account to confirm itself calls this on mount.
 *
 * @param {object|null} user The signed-in Firebase user.
 * @param {boolean} needed Whether this account confirms with a Google pop-up.
 */
export function useGooglePopupReady(user, needed) {
  useEffect(() => {
    if (needed && user && !isNativePlatform()) warmPopupHelper(user.auth)
  }, [user, needed])
}
