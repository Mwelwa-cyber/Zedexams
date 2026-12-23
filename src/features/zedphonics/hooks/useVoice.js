import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import { recordingFor } from '../lib/recordings'

/**
 * Everything Zedphonics says.
 *
 *   sound(slot)       one letter sound. Plays its recording; without one it is
 *                     silent and `waiting` shows the "sound to come" note. A part
 *                     that is a whole word, as jump in jumping, is said as one.
 *   words(text, slot) a whole word or an instruction: its recording, or
 *                     the device's own voice, which reads whole words well
 *                     enough. Silent on a device with no voice.
 *   tell(text, slot)  the device's own voice says the text, then the recording plays:
 *                     "Tap on", and the sound.
 *   hush()            stops it, and answers whether it was still talking.
 *
 * While it talks the page wears `data-zph-talking`, and the waves of the speaker
 * buttons move. It is not state: the screens do not draw again for it.
 */
const talk = (on) => document.body.toggleAttribute('data-zph-talking', on)

export default function useVoice() {
  const clip = useRef(null)
  const timer = useRef(null)
  const lead = useRef({})
  const [waiting, setWaiting] = useState(false)

  const hush = useCallback(() => {
    const talking = Boolean((clip.current && !clip.current.ended) || (deviceVoiceUsable() && window.speechSynthesis.speaking))
    clearTimeout(lead.current.timer)
    lead.current = {}
    clip.current?.pause()
    clip.current = null
    talk(false)
    if (deviceVoiceUsable()) window.speechSynthesis.cancel()
    return talking
  }, [])

  const play = useCallback((slot) => {
    const url = slot ? recordingFor(slot) : null
    if (!url || typeof Audio === 'undefined') return false
    const playing = new Audio(url)
    clip.current = playing
    playing.onplaying = () => { if (clip.current === playing) talk(true) }
    playing.onended = () => { if (clip.current === playing) talk(false) }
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

  const speak = useCallback((text) => {
    const line = new window.SpeechSynthesisUtterance(text)
    line.lang = 'en-GB'
    line.rate = 0.85
    line.onstart = () => talk(true)
    line.onend = () => talk(false)
    window.speechSynthesis.speak(line)
    return line
  }, [])

  const words = useCallback((text, slot) => {
    hush()
    if (!play(slot) && deviceVoiceUsable()) speak(text)
  }, [hush, play, speak])

  const part = useCallback((slot) => (slot?.startsWith('word:') ? words(slot.slice(5), slot) : sound(slot)), [sound, words])

  const tell = useCallback((text, slot) => {
    hush()
    if (!deviceVoiceUsable()) { play(slot); return }
    // Some phones never say that they have finished.
    let gone = false
    const go = () => { talk(false); clearTimeout(lead.current.timer); if (gone || lead.current.go !== go) return; gone = true; play(slot) }
    lead.current = { go, timer: setTimeout(go, 1600) }
    speak(text).onend = go
  }, [hush, play, speak])

  useEffect(() => () => {
    clearTimeout(timer.current)
    hush()
  }, [hush])

  return useMemo(() => ({ sound: part, words, tell, hush, waiting }), [part, words, tell, hush, waiting])
}
