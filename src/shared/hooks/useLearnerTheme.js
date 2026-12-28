/**
 * The learner's chosen theme colour, kept in step with Settings > Theme colour
 * (same tab, by event) and with another tab (by the storage event, which also
 * recolours this one). Rules: shared/utils/learnerThemeColour.js.
 */
import { useEffect, useState } from 'react'
import {
  LEARNER_THEME_EVENT, LEARNER_THEME_KEY, applyLearnerTheme, readLearnerTheme, writeLearnerTheme,
} from '../utils/learnerThemeColour.js'

export default function useLearnerTheme() {
  const [theme, setTheme] = useState(readLearnerTheme)
  useEffect(() => {
    const sync = () => setTheme(readLearnerTheme())
    const onStorage = (e) => {
      if (e.key !== LEARNER_THEME_KEY) return
      applyLearnerTheme()
      sync()
    }
    window.addEventListener(LEARNER_THEME_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(LEARNER_THEME_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return [theme, writeLearnerTheme]
}
