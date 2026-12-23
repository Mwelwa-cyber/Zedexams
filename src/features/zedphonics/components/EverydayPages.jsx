import { useRef, useState } from 'react'
import useTimers from '../hooks/useTimers'
import { KNOWN } from '../lib/everydayCore'
import { EARLY_WORDS, EVERYDAY_GROUPS } from '../lib/everydayWords'
import { wideOf } from '../lib/slideCore'
import { moveIn } from '../lib/stageFitCore'
import { wordSlot } from '../lib/zedphonicsContent'
import Bird from './Bird'
import { AgainIcon, BackIcon, CloseIcon, NextIcon, SpeakerIcon, StarIcon } from './Icons'
import { NextButton, SoftButton } from './LessonFrame'
import { pointsText } from './Points'
import Robot from './look/Robot'
import { useStage } from './stageContext'
import WordMarks from './WordMarks'

const Stars = ({ got = 0, size }) => (
  <span className="zph-day-stars" aria-hidden="true">
    {Array.from({ length: KNOWN }, (_, i) => <StarIcon key={i} size={size} empty={i >= got} />)}
  </span>
)

const Head = ({ title, day, voice, onLeave }) => (
  <>
    <div className="zph-rail-top">
      <button type="button" className="zph-round" aria-label="Back to my sounds" onClick={onLeave}><CloseIcon /></button>
      {voice && <button type="button" className="zph-round is-say" aria-label={`Hear: ${title}`} onClick={() => voice.words(title)}><SpeakerIcon /></button>}
      <h1 className="zph-title">{title}</h1>
    </div>
    <span className="zph-day">Day {day}</span>
  </>
)

const BirdsButton = ({ onOpen }) => (
  <button type="button" className="zph-soft zph-day-birds" onClick={() => onOpen('birds')}><Bird tint={1} />Birds game</button>
)

const SWIPE = 40

/** One word at a time, as large as it fits. A swipe turns to the next one. */
function FlashCard({ word, stars, lit, onTap, onTurn }) {
  const fit = useStage()
  const from = useRef(null)
  const turned = useRef(false)
  const up = (e) => {
    if (!from.current) return
    const { x } = moveIn(e.clientX - from.current.x, e.clientY - from.current.y, fit)
    from.current = null
    if (Math.abs(x) <= SWIPE) return
    turned.current = true
    onTurn(x < 0 ? 1 : -1)
  }
  return (
    <button
      type="button" className={`zph-card zph-flash zph-reading ${lit ? 'is-lit' : ''}`} style={{ '--ems': wideOf(word) }} aria-label={`Hear ${word}`}
      onPointerDown={(e) => { turned.current = false; from.current = { x: e.clientX, y: e.clientY } }} onPointerUp={up} onPointerCancel={() => { from.current = null }}
      onClick={() => { if (turned.current) turned.current = false; else onTap() }}
    >
      <WordMarks word={word} /><Stars got={stars} size={22} />
    </button>
  )
}

/** Today's five words, all together or one by one. A tap says the word. */
export function EverydayMeet({ words, day, saved, back, voice, onOpen, onLeave }) {
  const [one, setOne] = useState(false)
  const [card, setCard] = useState(0)
  const [lit, setLit] = useState('')
  const { later, stop } = useTimers()
  const hear = (word) => {
    stop()
    setLit(word)
    voice.words(word, wordSlot(word))
    later(900, () => setLit(''))
  }
  const turn = (by) => setCard((c) => (c + by + words.length) % words.length)
  const now = words[card]
  return (
    <>
      <div className="zph-rail">
        <Head title="Look, tap and say" day={day} voice={voice} onLeave={onLeave} />
        <div className="zph-switch" role="group" aria-label="How to show the words">
          <button type="button" aria-pressed={!one} onClick={() => setOne(false)}>All together</button>
          <button type="button" aria-pressed={one} onClick={() => setOne(true)}>One by one</button>
        </div>
        <Robot />
      </div>
      {one ? (
        <div className="zph-mid"><FlashCard word={now} stars={saved.stars[now]} lit={lit === now} onTap={() => hear(now)} onTurn={turn} /></div>
      ) : (
        <div className="zph-mid zph-day-page">
          <div className="zph-day-cards" style={{ '--ems': Math.max(...words.map(wideOf)) }}>
            {words.map((word) => (
              <button key={word} type="button" className={`zph-card zph-reading ${lit === word ? 'is-lit' : ''}`} aria-label={`Hear ${word}${back.includes(word) ? ', back from last time' : ''}`} onClick={() => hear(word)}>
                <WordMarks word={word} /><Stars got={saved.stars[word]} size={15} />
                {back.includes(word) && <span className="zph-day-back"><AgainIcon size={16} /></span>}
              </button>
            ))}
          </div>
          <p className="zph-day-line">One mark for each sound: a dot for one letter, a dash when letters share a sound. No marks: learn the word by sight. Three stars: it is known.</p>
        </div>
      )}
      <div className="zph-rail">
        {one && (
          <>
            <span className="zph-where">{card + 1} of {words.length}</span>
            <div className="zph-day-turn">
              <button type="button" className="zph-round" aria-label="Previous word" onClick={() => turn(-1)}><BackIcon /></button>
              <button type="button" className="zph-round" aria-label="Next word" onClick={() => turn(1)}><NextIcon /></button>
            </div>
          </>
        )}
        <SoftButton onClick={() => onOpen('all')}>See all the words</SoftButton>
        <NextButton icon={null} onClick={() => onOpen('tap')}>Start</NextButton>
        <BirdsButton onOpen={onOpen} />
      </div>
    </>
  )
}

const PAGE = 5
const PAGES = Math.ceil(EVERYDAY_GROUPS.length / PAGE)

/** Every word there is, in its groups, five groups a page. It opens where the child has got to. */
export function EverydayList({ day, saved, voice, onOpen, onLeave }) {
  const [page, setPage] = useState(() => {
    const at = EVERYDAY_GROUPS.findIndex((group) => group.some((w) => !(saved.stars[w] >= KNOWN)))
    return Math.max(0, Math.floor(at / PAGE))
  })
  const from = page * PAGE
  const turn = (by) => setPage((p) => (p + by + PAGES) % PAGES)
  return (
    <>
      <div className="zph-rail"><Head title="Everyday words" day={day} voice={voice} onLeave={onLeave} /></div>
      <div className="zph-mid zph-day-page zph-day-list">
        {EVERYDAY_GROUPS.slice(from, from + PAGE).map((group, i) => (
          <section key={group[0]} className="zph-day-group">
            <h2>Group {from + i + 1}</h2>
            <div>
              {group.map((word) => (
                <span key={word} className={`zph-reading ${EARLY_WORDS.includes(word) ? 'is-early' : ''} ${saved.stars[word] >= KNOWN ? 'is-known' : ''}`}><WordMarks word={word} /></span>
              ))}
            </div>
          </section>
        ))}
        <p className="zph-day-line">A green ring means the child can sound the word out early. A word with no marks is learnt by sight. Two dashes joined by a line are one sound.</p>
      </div>
      <div className="zph-rail">
        <span className="zph-where">Groups {from + 1} to {from + PAGE} of {EVERYDAY_GROUPS.length}</span>
        <div className="zph-day-turn">
          <button type="button" className="zph-round" aria-label="Groups before" onClick={() => turn(-1)}><BackIcon /></button>
          <button type="button" className="zph-round" aria-label="More groups" onClick={() => turn(1)}><NextIcon /></button>
        </div>
        <SoftButton onClick={() => onOpen('')}>Back to today</SoftButton>
      </div>
    </>
  )
}

/** The day is done: the words that were right first time, and the ones to see again tomorrow. */
export function EverydayEnd({ words, day, saved, back, onOpen, onLeave }) {
  const got = words.filter((w) => !back.includes(w))
  return (
    <>
      <div className="zph-rail"><Head title="Everyday words" day={day} onLeave={onLeave} /></div>
      <div className="zph-mid">
        <div className="zph-card zph-end-card zph-day-end" role="status">
          <div><img src="/images/zedphonics/look/robot-waving.webp" alt="Zed celebrating" /></div>
          <div>
            <h1>Done for today!</h1>
            {got.length > 0 && (
              <>
                <h2>You got these</h2>
                <div className="zph-day-words">{got.map((w) => <span key={w}><b className="zph-reading">{w}</b><Stars got={saved.stars[w]} size={14} /></span>)}</div>
              </>
            )}
            {back.length > 0 && (
              <>
                <h2>Back tomorrow</h2>
                <div className="zph-day-words is-back">{back.map((w) => <span key={w}><b className="zph-reading">{w}</b><AgainIcon size={16} /></span>)}</div>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="zph-rail">
        <SoftButton onClick={() => onOpen('')}>See the words</SoftButton>
        <BirdsButton onOpen={onOpen} />
        <NextButton icon={null} onClick={onLeave}>My sounds</NextButton>
      </div>
    </>
  )
}

/** The end of the birds game with today's words. */
export function EverydayBirdsEnd({ words, points, onAgain, onLeave }) {
  return (
    <>
      <div className="zph-rail"><SoftButton onClick={onAgain}>Play again</SoftButton></div>
      <div className="zph-mid">
        <div className="zph-card zph-end-card" role="status">
          <div><img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" /><p>{pointsText(points)}</p></div>
          <div>
            <h1>You found every word!</h1>
            <div className="zph-done-sounds is-many">{words.map((w) => <span key={w} className="zph-reading">{w}</span>)}</div>
          </div>
        </div>
      </div>
      <div className="zph-rail"><NextButton icon={null} onClick={onLeave}>Everyday words</NextButton></div>
    </>
  )
}
