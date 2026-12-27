import { useEffect, useState } from 'react'
import { getConsent, onConsentChange } from '../../utils/analyticsConsent'

/**
 * True once the visitor has answered the cookie banner (accepted OR
 * declined), and stays true.
 *
 * The banner (components/ui/CookieConsentBanner) sits at the bottom of the
 * page until it is answered, and it paints ABOVE a page's own dialogs — on a
 * phone it covered the buttons of the new-account welcome pop-ups. A pop-up
 * that waits for this shows one thing at a time: the banner first, then the
 * welcome. On the website the banner comes on the second page somebody opens
 * (utils/cookieBoxCore), so these pop-ups come after that too.
 */
export default function useConsentAnswered() {
  const [answered, setAnswered] = useState(() => getConsent() !== null)
  useEffect(() => {
    if (answered) return undefined
    // Re-read once mounted: the answer may have landed between render and effect.
    if (getConsent() !== null) {
      setAnswered(true)
      return undefined
    }
    return onConsentChange((value) => {
      if (value !== null) setAnswered(true)
    })
  }, [answered])
  return answered
}
