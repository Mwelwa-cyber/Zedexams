import { useEffect, useRef } from 'react'
import { nativePlugin } from '../../utils/runtime'

/**
 * Run `fn` each time the person comes back to ZedExams: from another app on
 * the phone, or from another tab on the website. For "did it happen while you
 * were away?" checks (a parent's approval in the browser, a Google Play
 * payment). `active` false listens to nothing.
 */
export default function useAppReturn(active, fn) {
  const latest = useRef(fn)
  latest.current = fn

  useEffect(() => {
    if (!active) return undefined
    const app = nativePlugin('App')
    if (app?.addListener) {
      let handle = null
      let gone = false
      Promise.resolve(app.addListener('appStateChange', (state) => { if (state?.isActive) latest.current() }))
        .then((h) => { if (gone) h?.remove?.(); else handle = h })
        .catch(() => {})
      return () => { gone = true; handle?.remove?.() }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') latest.current() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active])
}
