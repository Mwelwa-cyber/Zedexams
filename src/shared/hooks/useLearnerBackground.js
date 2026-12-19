/**
 * The learner's chosen background, kept in step with Settings > Background
 * (same tab, by event) and with another tab (by the storage event).
 * Rules: shared/utils/learnerBackground.js.
 */
import { useEffect, useState } from 'react'
import {
  BACKGROUND_EVENT, BACKGROUND_KEY, readBackground, writeBackground,
} from '../utils/learnerBackground.js'

export default function useLearnerBackground() {
  const [background, setBackground] = useState(readBackground)
  useEffect(() => {
    const sync = () => setBackground(readBackground())
    const onStorage = (e) => { if (e.key === BACKGROUND_KEY) sync() }
    window.addEventListener(BACKGROUND_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(BACKGROUND_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return [background, writeBackground]
}
