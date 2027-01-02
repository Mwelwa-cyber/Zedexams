import { useEffect, useRef } from 'react'
import { interruptionBudget } from '../../../services/entitlements'

/**
 * Has anything been typed or chosen here since the page opened, or since the AI
 * last finished? A ref, for the pop-ups that must never open over work.
 */
export function useTyped() {
  const typed = useRef(false)
  useEffect(() => {
    const note = () => { typed.current = true }
    document.addEventListener('input', note, true)
    let writing = false
    const stop = interruptionBudget.subscribe(({ activeContexts }) => {
      const now = activeContexts.includes('ai_generating')
      if (writing && !now) typed.current = false
      writing = now
    })
    return () => {
      document.removeEventListener('input', note, true)
      stop()
    }
  }, [])
  return typed
}
