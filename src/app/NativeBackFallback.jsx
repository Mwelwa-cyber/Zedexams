/**
 * NativeBackFallback — what the Android back button does when nothing on
 * screen took the press AND the app has no history to step back through.
 *
 * Before this, that case closed the app outright: a note opened from a
 * notification exited on the first back press, and so did Home. Now
 * (rules in shared/utils/navHistoryCore.noHistoryBackAction):
 *
 *   - a page that declares where "up" is (its ‹ arrow does) goes there;
 *   - anywhere else, the first press says "Press back again to exit" and
 *     only a second press inside two seconds leaves.
 *
 * It registers a PAGE back handler at app start, so it sits at the bottom
 * of the stack: open dialogs and a quiz's "Leave?" are asked first
 * (shared/utils/backHandlerCore.js). With history behind the page it
 * declines and the shell steps back as before.
 *
 * Headless. A no-op on the web, where nothing calls the back registry.
 */
import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { App as CapacitorApp } from '@capacitor/app'
import useBackHandler from '../shared/hooks/useBackHandler'
import { useToast } from '../shared/components/Toast'
import {
  EXIT_CONFIRM_WINDOW_MS, declaredPageParent, noHistoryBackAction, readHistoryIdx,
} from '../shared/utils/navHistoryCore.js'

export default function NativeBackFallback() {
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const lastExitPressAt = useRef(null)

  useBackHandler(true, () => {
    const now = Date.now()
    const action = noHistoryBackAction({
      idx: readHistoryIdx(),
      pathname: location.pathname,
      parent: declaredPageParent(),
      now,
      lastExitPressAt: lastExitPressAt.current,
    })
    if (action.type === 'pass') return false
    if (action.type === 'replace') {
      lastExitPressAt.current = null
      navigate(action.to, { replace: true })
      return true
    }
    if (action.type === 'exit') {
      // Exit here rather than declining: the WebView can hold history from
      // an earlier document (a sign-in redirect) that the shell would step
      // back INTO instead of leaving.
      CapacitorApp.exitApp().catch(() => {})
      return true
    }
    lastExitPressAt.current = now
    toast.info('Press back again to exit', { duration: EXIT_CONFIRM_WINDOW_MS })
    return true
  })

  return null
}
