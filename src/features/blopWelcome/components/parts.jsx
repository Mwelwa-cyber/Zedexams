/** The words, the listening buttons and saying a line: the same on the grade page and on Home. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { isMuted, subscribeMute, toggleMute } from '../../../utils/soundEffects.js'
import { getVoice, hushVoice } from '../lib/blopVoice.js'
import { helloOf } from '../lib/helloName.js'
import { readingTime, wordsOf } from '../lib/welcomeCore.js'

const PATHS = {
  again: <><path d="M5 12a7 7 0 1 0 2.2-5.1" /><path d="M7.6 3v4.2h4.2" /></>,
  sound: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  quiet: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  next: <path d="M9 5l7 7-7 7" />,
}
export const Pic = ({ of }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[of]}</svg>
)

/** [muted, toggle] for the quiz sound switch, which is also Blop's. */
export function useMuted() {
  const [muted, set] = useState(isMuted)
  useEffect(() => subscribeMute((m) => set(Boolean(m))), [])
  return [muted, toggleMute]
}

/**
 * Says one line at a time. `line` is { id, words, n } for the bubble; `say(id, next)`
 * starts one, and `next` follows when it has been said; `again()` repeats it.
 * `needsTap` is true while the browser will not make a sound before a tap.
 */
export function useLine({ uid, name, friend }) {
  const [line, setLine] = useState(null)
  const [needsTap, setNeedsTap] = useState(false)
  const now = useRef(null) // { words, next }
  const turn = useRef(0)

  const utter = useCallback(async () => {
    const mine = ++turn.current
    const { words, next } = now.current ?? {}
    if (!words) return
    const asked = performance.now()
    const voice = await getVoice()
    if (mine !== turn.current) return
    const over = () => { if (mine === turn.current) next?.() }
    if (!voice) { setTimeout(over, Math.max(0, readingTime(words) - (performance.now() - asked))); return }
    setNeedsTap(false)
    voice.say(words, { uid, ended: over, needsTap: () => setNeedsTap(true) })
    friend.current?.talk()
  }, [uid, friend])

  const say = useCallback((id, next = null) => {
    const words = wordsOf(id, { spoken: helloOf(uid)?.words ?? null, name })
    now.current = { words, next }
    setLine((l) => ({ id, words, n: (l?.n ?? 0) + 1 }))
    utter()
  }, [uid, name, utter])
  const stop = useCallback(() => { turn.current += 1; now.current = null; hushVoice() }, [])
  // The phone is put away, or another tab is opened: quiet, and the line again on coming back.
  useEffect(() => {
    const onHide = () => { if (document.hidden) { turn.current += 1; hushVoice() } else if (now.current) utter() }
    document.addEventListener('visibilitychange', onHide)
    return () => { document.removeEventListener('visibilitychange', onHide); stop() }
  }, [utter, stop])
  return { line, say, again: utter, stop, needsTap }
}

export function Bubble({ line }) {
  return <p className="blopw-bubble" aria-live="polite"><span key={line?.n ?? 0}>{line?.words}</span></p>
}

export function ListenKeys({ voice, muted, onSound }) {
  const loud = voice.needsTap && !muted
  return (
    <>
      <button type="button" className={loud ? 'blopw-loud' : undefined} onClick={voice.again}>
        <Pic of={loud ? 'sound' : 'again'} /><span>{loud ? 'Tap to hear me' : 'Hear again'}</span>
      </button>
      <button type="button" aria-pressed={!muted} onClick={() => { onSound(); voice.again() }}>
        <Pic of={muted ? 'quiet' : 'sound'} /><span>{muted ? 'Sound off' : 'Sound on'}</span>
      </button>
    </>
  )
}
