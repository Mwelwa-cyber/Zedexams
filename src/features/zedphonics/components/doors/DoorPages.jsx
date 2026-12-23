import { useState } from 'react'
import { Link } from 'react-router-dom'
import { STORIES } from '../../lib/stories'
import { KINDS, doorFor, wordToTry } from '../../lib/doors'
import { alphabetPath, birdsPath, checkPath, lessonPath, openAlphabetPath, picturesPath, storiesPath, wordsPath } from '../../lib/paths'
import { wideOf } from '../../lib/slideCore'
import { TRACE_LETTERS } from '../../lib/traceLetters'
import { STAGES, lessonFor, lessonSlot } from '../../lib/zedphonicsContent'
import FlyingBird from '../FlyingBird'
import { AgainIcon, LockIcon, NextIcon, PictureIcon, PlayIcon, SpeakerIcon, TickIcon } from '../Icons'
import StoryPicture from '../StoryPicture'
import TraceStep from '../steps/TraceStep'
import DoorPage from './DoorPage'
import KindPic from './KindPic'
import { SOON, Soon } from './Soon'
import Touch from './Touch'

const Start = ({ to }) => <Touch as={Link} far={90} className="zph-door-start" to={to}><span data-moves="beat"><PlayIcon /></span>Start</Touch>

/** A way on to one more thing, at the right of a door's page. */
const Way = ({ to, name, small, children }) => (
  <Touch as={Link} className="zph-way" to={to}>
    <span className="zph-way-pic" data-moves="hop" aria-hidden="true">{children}</span>
    <span><b>{name}</b>{small && <small>{small}</small>}</span>
  </Touch>
)

const titleOf = (lesson) => (lesson.family ? 'Today\u2019s words' : lesson.blend ? 'Today\u2019s blend' : lesson.grows ? 'Today\u2019s word part' : 'Today\u2019s sound')

/** Learn my sounds: today's lesson, or the quick check once a stage's lessons are all done, and a word to slide once some letters are known. */
export function LearnPage({ done, today, access, voice, onDoor }) {
  const lesson = today && lessonFor(today)
  const check = Math.min(STAGES.length, access.passed + 1)
  const text = lesson && (lesson.shown || today)
  const [turn] = useState(() => wordToTry(done, Math.random()))
  return (
    <DoorPage door={doorFor('learn')} voice={voice} back={() => onDoor(null)} backTo="Back to the front page">
      <section className={`zph-door-card zph-today-card ${turn ? 'is-narrow' : ''}`} aria-label={lesson ? titleOf(lesson) : 'Quick check'}>
        <h2>{lesson ? titleOf(lesson) : 'Quick check'}</h2>
        {lesson && !lesson.family && !lesson.plain ? (
          <Touch className="zph-today-sound" far={130} aria-label={`Hear ${titleOf(lesson).toLowerCase()}, ${text}`} onClick={() => voice.sound(lessonSlot(lesson))}>
            <span className="zph-reading" data-moves="beat" style={{ '--ems': wideOf(text) }}>{text}</span>
            <span className="zph-today-say zph-speaks"><SpeakerIcon size={20} /></span>
          </Touch>
        ) : (
          <div className="zph-today-sound" aria-hidden="true">{lesson ? <span className="zph-reading" style={{ '--ems': wideOf(text) }}>{text}</span> : <TickIcon size={96} />}</div>
        )}
        <Start to={lesson ? lessonPath(today) : checkPath(check)} />
      </section>
      <div className={`zph-ways ${turn ? '' : 'is-tall'}`}>
        <Way to={alphabetPath()} name="The alphabet"><span className="zph-abc zph-reading"><i>a</i><i>b</i><i>c</i></span></Way>
        <Touch className="zph-way" onClick={() => onDoor(KINDS.id)}>
          <span className="zph-way-pic zph-nine" data-moves="hop" aria-hidden="true">{STAGES.map((s) => <i key={s.n} className={s.n <= access.passed ? 'is-known' : s.n === check ? 'is-now' : ''} />)}</span>
          <span><b>{KINDS.name}</b></span>
        </Touch>
        {turn && <Way to={lessonPath(turn.sound, turn.word.text)} name="Sound out a word"><span className="zph-way-try"><i className="zph-go" /></span></Way>}
      </div>
    </DoorPage>
  )
}

/** A part that is not open yet: greyed out, with a lock. A touch says so. */
const Shut = ({ name, voice, pic = '', children }) => (
  <button type="button" className="zph-way zph-touch is-soon" aria-disabled="true" onClick={() => voice.words(SOON)}>
    <span className={`zph-way-pic ${pic}`} aria-hidden="true">{children}</span>
    <span><b>{name}</b><Soon /></span>
  </button>
)

/** Learn my sounds for everyone: the alphabet is open, and the rest is coming soon. */
export function SamplePage({ voice, onDoor }) {
  return (
    <DoorPage door={doorFor('learn')} voice={voice} back={() => onDoor(null)} backTo="Back to the front page">
      <section className="zph-door-card zph-today-card is-narrow" aria-label="The alphabet">
        <h2>The alphabet</h2>
        <div className="zph-today-sound" aria-hidden="true"><span className="zph-reading" style={{ '--ems': wideOf('abc') }}>abc</span></div>
        <Start to={openAlphabetPath()} />
      </section>
      <div className="zph-ways">
        <Shut name="Today’s sound" voice={voice}><span className="zph-abc zph-reading"><i>s</i></span></Shut>
        <Shut name={KINDS.name} voice={voice} pic="zph-nine">{STAGES.map((s) => <i key={s.n} />)}</Shut>
        <Shut name="Sound out a word" voice={voice}><span className="zph-way-try"><i className="zph-go" /></span></Shut>
      </div>
    </DoorPage>
  )
}

/** The ten kinds of sound, from easy to hard. A shut one is paler and says what opens it. */
export function KindsPage({ access, voice, onDoor, onStage }) {
  const now = Math.min(STAGES.length, access.passed + 1)
  return (
    <DoorPage door={KINDS} voice={voice} back={() => onDoor('learn')} backTo="Back to Learn my sounds">
      <section className="zph-kind-grid" aria-label={KINDS.name} style={{ '--cols': STAGES.length > 9 ? 4 : 3 }}>
        {STAGES.map(({ n, name, icon }) => {
          const shut = n > access.openTo
          const known = n <= access.passed
          return (
            <Touch key={n} className={`zph-kind is-kind-${n} ${shut ? 'is-shut' : known ? 'is-known' : n === now ? 'is-now' : ''}`} onClick={() => onStage(n)}>
              <span className="zph-kind-top">
                <span className="zph-reading" aria-hidden="true">{icon || '\u2022\u2022\u2022'}</span>
                {(shut || known) && <span className="zph-kind-mark">{shut ? <LockIcon size={17} /> : <TickIcon size={18} />}</span>}
                <span data-moves="hop"><KindPic stage={n} /></span>
              </span>
              <b>{name}</b>
              <small>{shut ? `Opens after ${STAGES[n - 2].name}` : known ? 'Done' : n === now ? 'You are here' : 'Open'}</small>
            </Touch>
          )
        })}
      </section>
    </DoorPage>
  )
}

/** Games: the three games, and nothing else. */
export function GamesPage({ voice, onDoor }) {
  return (
    <DoorPage door={doorFor('games')} voice={voice} back={() => onDoor(null)} backTo="Back to the front page">
      <div className="zph-ways is-tall zph-games">
        <Way to={birdsPath()} name="Birds game">
          <span className="zph-way-sky">{[0, 1, 2].map((tint) => <span key={tint} className="zph-go"><FlyingBird tint={tint} /></span>)}</span>
        </Way>
        <Way to={picturesPath()} name="Picture game"><PictureIcon /></Way>
        <Way to={wordsPath()} name="Build the word"><span className="zph-mini-boxes"><i>m</i><i /><i /></span></Way>
      </div>
    </DoorPage>
  )
}

const LETTER_GROUPS = STAGES[0].groups.map((g) => g.sounds.filter((s) => TRACE_LETTERS[s]))

/** Write it: any of the 26 letters, traced with the guide. Nothing here is kept. */
export function WritePage({ today, voice, onDoor }) {
  const [group, setGroup] = useState(() => Math.max(0, LETTER_GROUPS.findIndex((g) => g.includes(today))))
  const letters = LETTER_GROUPS[group]
  const [{ letter, turn }, setAt] = useState({ letter: letters.includes(today) ? today : letters[0], turn: 0 })
  const [wrote, setWrote] = useState([])
  const [note, setNote] = useState('')
  const write = (next) => { setNote(''); setAt({ letter: next, turn: turn + 1 }) }
  const pick = (next) => { write(next); voice.sound(lessonSlot(lessonFor(next))) }
  const more = () => { const g = (group + 1) % LETTER_GROUPS.length; setGroup(g); write(LETTER_GROUPS[g][0]) }
  const call = wrote.includes(letter) ? letters.find((l) => !wrote.includes(l)) : null
  return (
    <DoorPage door={doorFor('write')} voice={voice} note={note} back={() => onDoor(null)} backTo="Back to the front page">
      <TraceStep key={`${letter}${turn}`} letter={letter} voice={voice} pencil onNote={setNote} onDone={() => setWrote((w) => [...w, letter])}>
        {({ panel }) => <div className="zph-write">{panel}</div>}
      </TraceStep>
      <div className="zph-write-letters">
        {letters.map((l) => (
          <button key={l} type="button" className={`zph-reading ${l === letter ? 'is-now' : wrote.includes(l) ? 'is-known' : ''} ${l === call ? 'is-calling' : ''}`} aria-label={`Write ${l}`} aria-pressed={l === letter} onClick={() => pick(l)}>{l}</button>
        ))}
        <button type="button" aria-label="Write it again" onClick={() => write(letter)}><AgainIcon size={28} /></button>
        <button type="button" aria-label="More letters" onClick={more}><NextIcon size={28} /></button>
      </div>
    </DoorPage>
  )
}

const COVERS = [['#ffb199', '#f58a6b'], ['#8fdcc0', '#5cc09d'], ['#ffd98a', '#eeb02c']]

/** Stories: the books, side by side. What happens in a story is only seen once it has been read. */
export function StoriesPage({ read, voice, onDoor }) {
  const longest = Math.max(...STORIES.flatMap((s) => s.title.split(' ')).map(wideOf))
  return (
    <DoorPage door={doorFor('stories')} voice={voice} back={() => onDoor(null)} backTo="Back to the front page">
      <div className="zph-bookrow" style={{ '--many': STORIES.length, '--ems': longest }}>
        {STORIES.map(({ id, title, cover: scene }, i) => {
          const [cover, spine] = COVERS[i % COVERS.length]
          return (
            <Touch key={id} as={Link} far={90} className="zph-book" to={storiesPath(id)} aria-label={`Open the story ${title}${read.includes(id) ? ', read' : ''}`}>
              <span className="zph-book-pages" aria-hidden="true" />
              <span className="zph-book-cover" data-moves="open" style={{ '--cover': cover, '--spine': spine }}>
                <StoryPicture name={`${id}-cover`} says={scene} />
                <span className="zph-reading">{title}</span>
              </span>
              {read.includes(id) && <span className="zph-tick"><TickIcon size={18} /></span>}
            </Touch>
          )
        })}
      </div>
    </DoorPage>
  )
}
