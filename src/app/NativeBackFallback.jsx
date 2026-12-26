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
 * It also keeps the log of which page is behind which, on the web too: every
 * back button reads it, and ScrollToTop writes it without the query.
 *
 * The app's other start-up helpers sit here too: the last page kept across a
 * restart (LastPage.jsx) and the "Saved to Downloads" message (SavedFileNote.jsx).
 *
 * On the web the press above never reaches it.
 */
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import useBackHandler from '../shared/hooks/useBackHandler'
import { useToast } from '../shared/components/Toast'
import { leaveApp } from '../utils/leaveApp'
import {
  EXIT_CONFIRM_WINDOW_MS, declaredPageParent, noHistoryBackAction, readHistoryIdx, recordHistoryEntry,
} from '../shared/utils/navHistoryCore.js'
import LastPage from './LastPage'
import SavedFileNote from './SavedFileNote'

export default function NativeBackFallback() {
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const lastExitPressAt = useRef(null)
  const path = `${location.pathname}${location.search}`

  useEffect(() => { recordHistoryEntry(readHistoryIdx(), path) }, [location.key, path])

  useBackHandler(true, () => {
    const now = Date.now()
    const action = noHistoryBackAction({
      // "/" is the welcome screen for somebody not signed in: Back leaves from
      // there, also after signing out, never to a page that is closed now.
      idx: location.pathname === '/' ? 0 : readHistoryIdx(),
      pathname: path,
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
      // Leave here rather than declining: the WebView can hold history from
      // an earlier document (a sign-in redirect) that the shell would step
      // back INTO instead of leaving.
      lastExitPressAt.current = null
      leaveApp()
      return true
    }
    lastExitPressAt.current = now
    toast.info('Press back again to exit', { duration: EXIT_CONFIRM_WINDOW_MS })
    return true
  })

  return (
    <>
      <LastPage />
      <SavedFileNote />
    </>
  )
}
