import { useCallback, useEffect, useState } from 'react'
import { allSoundsOn, setAllSounds } from '../../../utils/allSounds'
import { subscribeMute } from '../../../utils/soundEffects'

/** [on, setOn] for the one sound switch in Settings (this device). */
export default function useAllSounds() {
  const [on, setOn] = useState(allSoundsOn)
  useEffect(() => subscribeMute(() => setOn(allSoundsOn())), [])
  const change = useCallback((next) => setOn(setAllSounds(next)), [])
  return [on, change]
}
