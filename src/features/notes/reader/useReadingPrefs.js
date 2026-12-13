import { useCallback, useState } from 'react'
import { readReadingPrefs, writeReadingPrefs, normalizeReadingPrefs } from './readingPrefsCore'

const deviceStorage = () => {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

/**
 * The learner's reading settings for notes, remembered on this device.
 * Returns [prefs, update] — `update` takes a partial ({ size: 'l' }).
 */
export function useReadingPrefs() {
  const [prefs, setPrefs] = useState(() => readReadingPrefs(deviceStorage()))
  const update = useCallback((patch) => {
    setPrefs((prev) => {
      const next = normalizeReadingPrefs({ ...prev, ...patch })
      writeReadingPrefs(deviceStorage(), next)
      return next
    })
  }, [])
  return [prefs, update]
}
