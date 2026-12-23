import { useEffect, useRef, useState } from 'react'
import { playRight, playWrong, unlockOnFirstTap } from '../../../utils/soundEffects'
import useTimers from '../hooks/useTimers'
import useVoice from '../hooks/useVoice'
import { cheerFor, choose, goOn, helped, optionsAt, startRound } from '../lib/roundCore'
import { underStrip } from '../lib/stripFit'
import { PICTURES, pictureUrl } from '../lib/zedphonicsContent'
import GameFrame, { Stars } from './GameFrame'
import Picture from './Picture'
import { useStage } from './stageContext'
import WordMap from './WordMap'

const ASK = 'Read the word. Then tap the picture.'
// The chime, or the soft one, is over by then, and the voice can be heard.
const AFTER_CUE = 500

/**
 * A word to read and three pictures. The word stands on its sounds, and a touch
 * along them helps the child work it out. It is not said until the child has
 * found the picture, or missed twice: hearing it would be the answer. A miss costs nothing: that picture steps back and the child tries again.
 */
export default function PictureGame({ items, where, points, onPoint, onMatch, onDone, onLeave }) {
  const { words: say, sound } = useVoice()
  const { midW, midH } = underStrip(useStage())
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
        <WordMap word={item} w={midW} h={midH} right={state.right} sound={sound} />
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
