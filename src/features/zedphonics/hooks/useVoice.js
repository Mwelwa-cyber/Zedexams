import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import { recordingFor } from '../lib/recordings'

/**
 * Everything Zedphonics says.
 *
 *   sound(slot)       one letter sound. Plays its recording; without one it is
 *                     silent and `waiting` shows the "sound to come" note.
 *   words(text, slot) a whole word or an instruction: its recording, or
 *                     the device's own voice, which reads whole words well
 *                     enough. Silent on a device with no voice.
 *   hush()            stops it, and answers whether it was still talking.
 */
export default function useVoice() {
  const clip = useRef(null)
  const timer = useRef(null)
  const [waiting, setWaiting] = useState(false)

  const hush = useCallback(() => {
    const talking = Boolean((clip.current && !clip.current.ended) || (deviceVoiceUsable() && window.speechSynthesis.speaking))
    clip.current?.pause()
    clip.current = null
    if (deviceVoiceUsable()) window.speechSynthesis.cancel()
    return talking
  }, [])

  const play = useCallback((slot) => {
    const url = slot ? recordingFor(slot) : null
    if (!url || typeof Audio === 'undefined') return false
    clip.current = new Audio(url)
    // A browser may refuse a sound before the first tap; the screen carries on.
    clip.current.play()?.catch(() => {})
    return true
  }, [])

  const sound = useCallback((slot) => {
    hush()
    if (play(slot)) return
    clearTimeout(timer.current)
    setWaiting(true)
    timer.current = setTimeout(() => setWaiting(false), 2600)
  }, [hush, play])

  const words = useCallback((text, slot) => {
    hush()
    if (play(slot) || !deviceVoiceUsable()) return
    const line = new window.SpeechSynthesisUtterance(text)
    line.lang = 'en-GB'
    line.rate = 0.85
    window.speechSynthesis.speak(line)
  }, [hush, play])

  useEffect(() => () => {
    clearTimeout(timer.current)
    hush()
  }, [hush])

  return useMemo(() => ({ sound, words, hush, waiting }), [sound, words, hush, waiting])
}
