/**
 * Blop beside "What grade are you in?" (/setup), for a learner who has just
 * joined. It walks in, says hello and answers the grade that is picked. The page
 * waits for none of it: the grades and the button work from the first moment.
 */
import { useCallback, useEffect, useRef } from 'react'
import BlopFigure from './BlopFigure'
import { Bubble, ListenKeys, useLine, useMuted } from './parts'
import { askForHello } from '../lib/helloName.js'
import { firstNameFor, gradeLine } from '../lib/welcomeCore.js'
import '../blopWelcome.css'

// While Blop walks in, before it speaks.
const HELLO = { words: 'Hello!', n: 0 }

/** @param {{grade: number, open: boolean, n: number}|null} props.tapped  the grade the child tapped, and which tap it was */
export default function BlopHello({ uid, name, tapped }) {
  const friend = useRef(null)
  const voice = useLine({ uid, name: firstNameFor(name), friend })
  const { say } = voice
  const [muted, onSound] = useMuted()

  // Recorded in the background, if names are switched on and a grown-up has said yes.
  useEffect(() => { askForHello(uid) }, [uid])

  const answered = useRef(false)
  const onHere = useCallback(() => { if (!answered.current) say('hello') }, [say])
  useEffect(() => {
    if (!tapped) return
    answered.current = true
    say(gradeLine(tapped.grade, tapped.open))
    friend.current?.act(tapped.open ? 'jump' : 'hi')
  }, [tapped, say])

  return (
    <div className="blopw blopw-hi">
      <BlopFigure friend={friend} walks onHere={onHere} />
      <div className="blopw-hi-words">
        <Bubble line={voice.line ?? HELLO} />
        <div className="blopw-keys"><ListenKeys voice={voice} muted={muted} onSound={onSound} /></div>
      </div>
    </div>
  )
}
