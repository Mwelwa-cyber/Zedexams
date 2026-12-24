/**
 * One quiet line that says a page is showing the copy saved on this phone.
 *
 *   state 'updating': the fresh results are still on their way
 *   state 'kept':     they could not be fetched; the saved copy stays
 *   anything else:    nothing to say
 *
 * 'updating' waits a moment before it speaks. On a good connection the fresh
 * results land first, and a line that flashes past only makes the page jump.
 */
import { useEffect, useState } from 'react'

export const SAVED_NOTE_DELAY_MS = 1500

export default function SavedCopyNote({ state = null, updating = 'Showing your saved copy while the latest loads.' }) {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    setWaited(false)
    if (state !== 'updating') return undefined
    const timer = setTimeout(() => setWaited(true), SAVED_NOTE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [state])

  if (state === 'kept') {
    return <p className="lhx-saved-note" role="note">Showing your saved copy. It updates when your connection is back.</p>
  }
  if (state === 'updating' && waited) {
    return <p className="lhx-saved-note" role="note">{updating}</p>
  }
  return null
}
