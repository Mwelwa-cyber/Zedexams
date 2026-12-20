/**
 * The learner's chosen menu colour, kept in step with Settings > Menu colour
 * (same tab, by event) and with another tab (by the storage event).
 * Rules: shared/utils/learnerMenuColour.js.
 */
import { useEffect, useState } from 'react'
import {
  MENU_COLOUR_EVENT, MENU_COLOUR_KEY, readMenuColour, writeMenuColour,
} from '../utils/learnerMenuColour.js'

export default function useLearnerMenuColour() {
  const [colour, setColour] = useState(readMenuColour)
  useEffect(() => {
    const sync = () => setColour(readMenuColour())
    const onStorage = (e) => { if (e.key === MENU_COLOUR_KEY) sync() }
    window.addEventListener(MENU_COLOUR_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(MENU_COLOUR_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return [colour, writeMenuColour]
}
