import { useEffect, useRef, useState } from 'react'
import { deviceVoiceUsable } from '../../../utils/deviceVoice'
import { playRight, playWrong, unlockOnFirstTap } from '../../../utils/soundEffects'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { recordingFor } from '../lib/recordings'
import { cheerFor, choose, goOn, helped, optionsAt, startRound } from '../lib/roundCore'
import { wideOf } from '../lib/slideCore'
import { PICTURES, pictureUrl } from '../lib/zedphonicsContent'
import GameFrame, { Stars } from './GameFrame'
import { SpeakerIcon } from './Icons'
import Picture from './Picture'

const ASK = 'Read the word. Then tap the picture.'
// The chime, or the soft one, is over by then, and the voice can be heard.
const AFTER_CUE = 500

/**
 * A word to read and three pictures. The word is not said until the child has
 * tapped a picture, or asks by touching the word: hearing it would be the
 * answer. A miss costs nothing: that picture steps back and the child tries again.
 */
export default function PictureGame({ items, where, points, onPoint, onMatch, onDone, onLeave }) {
  const { words: say } = useVoice()
  const { later, stop } = useTimers()
  const [state, setState] = useState(() => startRound(items))
  const [note, setNote] = useState('')
  const [near, setNear] = useState(-1)
  // The live state for taps, which can come faster than a render.
  const live = useRef(state)
  const put = (next) => { live.current = next; setState(next) }
  useEffect(unlockOnFirstTap, [])
  useEffect(() => { say(ASK) }, [say])
  // Every picture of the round is there when its word comes.
  useEffect(() => { items.flatMap((w) => w.opts).forEach((p) => { new Image().src = pictureUrl(PICTURES[p].file) }) }, [items])

  const { item } = state.turns[state.at]
  const canSay = Boolean(recordingFor(item.slot)) || deviceVoiceUsable()
  const opts = optionsAt(state)
  const help = helped(state)

  const tap = (i) => {
    const before = live.current
    const next = choose(before, i)
    if (next === before) return
    stop()
    put(next)
    if (!next.right) {
      const shown = helped(next)
      playWrong()
      setNear(i)
      setNote(shown ? 'It is this one.' : 'Try again')
      later(AFTER_CUE, () => (shown ? say(item.text, item.slot) : say('Try again')))
      later(700, () => setNear(-1))
      if (!shown) later(1800, () => setNote(''))
      return
    }
    const cheer = cheerFor(next.at + points)
    playRight()
    setNear(-1)
    setNote(cheer)
    if (next.stars > before.stars) { onPoint(); onMatch(item.id) }
    // One breath: the cheer never talks over the word.
    later(AFTER_CUE, () => say(`${item.text}. ${cheer}`))
    later(2900, () => {
      const after = goOn(live.current)
      setNote('')
      if (after) put(after); else onDone()
    })
  }

  return (
    <GameFrame ask={ASK} say={() => say(ASK)} note={note} where={where} at={state.at} of={state.turns.length} points={points} onLeave={onLeave}>
      <div key={state.at} className="zph-match">
        <button
          type="button" className={`zph-card zph-match-word zph-reading ${state.right ? 'is-right' : ''}`} style={{ '--ems': wideOf(item.text) }}
          aria-label={`Hear the word ${item.text}`} disabled={!canSay} onClick={() => say(item.text, item.slot)}
        >
          {item.text}{canSay && <span className="zph-badge"><SpeakerIcon /></span>}
        </button>
        <div className="zph-match-pics">
          {opts.map((name, i) => {
            const isIt = name === item.opts[0]
            const out = state.tried.includes(i)
            const mood = state.right && isIt ? 'is-right' : near === i ? 'is-near' : out || state.right ? 'is-out' : help && isIt ? 'is-lit' : ''
            return (
              <button key={name} type="button" className={`zph-card ${mood}`} aria-label={`Picture ${i + 1}: ${PICTURES[name].say}`} disabled={out || state.right} onClick={() => tap(i)}>
                <Picture name={name} />
                {mood === 'is-right' && <Stars more={!help} />}
              </button>
            )
          })}
        </div>
      </div>
    </GameFrame>
  )
}
