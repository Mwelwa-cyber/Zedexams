import { useState } from 'react'
import { Link } from 'react-router-dom'
import useVoice from '../hooks/useVoice'
import { ZEDPHONICS_EXITS, alphabetPath, birdsPath, lessonPath } from '../lib/paths'
import { ALPHABET, STAGES, lessonFor, lessonName, lessonSlot, nextSound, stageOf } from '../lib/zedphonicsContent'
import { wideOf } from '../lib/slideCore'
import Bird from './Bird'
import { BackIcon, LockIcon, NextIcon, SpeakerIcon, TickIcon } from './Icons'
import { Note } from './LessonFrame'
import LetterPair from './LetterPair'
import Picture from './Picture'
import { useStage } from './stageContext'

const FRIENDS = '/images/characters/zed-zara-reading.webp'

const Dots = () => (
  <svg width="34" height="12" viewBox="0 0 34 12" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="6" r="4.5" /><circle cx="17" cy="6" r="4.5" /><circle cx="29" cy="6" r="4.5" />
  </svg>
)

const StageIcon = ({ stage }) => (
  <span className={`zph-chip zph-reading is-${stage.tint}`} aria-hidden="true">{stage.icon || <Dots />}</span>
)

function Today({ sound, voice }) {
  const lesson = lessonFor(sound)
  return (
    <section className="zph-card zph-today">
      <div className="zph-today-letter zph-reading" style={{ '--ems': wideOf(lesson.shown || sound) }} aria-hidden="true">{lesson.shown || sound}</div>
      <div className="zph-today-go">
        <div className="zph-today-name">
          <h2>{lesson.family ? 'Today\u2019s words' : lesson.blend ? 'Today\u2019s blend' : 'Today\u2019s sound'}</h2>
          {!lesson.family && (
            <button type="button" className="zph-round is-say" aria-label={`Hear today's ${lesson.blend ? 'blend' : 'sound'}, ${lesson.shown || sound}`} onClick={() => voice.sound(lessonSlot(lesson))}>
              <SpeakerIcon />
            </button>
          )}
        </div>
        <Link className="zph-next" to={lessonPath(sound)}><NextIcon />Start</Link>
      </div>
    </section>
  )
}

/**
 * One group's lessons. A letter wears its picture from the start; words get
 * theirs once they have been read, because a picture gives the word away.
 */
function GroupTiles({ group, done, today }) {
  return (
    <div className={`zph-sounds ${group.sounds.length > 4 ? '' : 'is-few'} ${stageOf(group.sounds[0]).n > 3 ? 'is-tall' : ''}`} style={{ '--many': group.sounds.length }}>
      {group.sounds.map((sound) => {
        const lesson = lessonFor(sound)
        if (!lesson) {
          return (
            <div key={sound} className="zph-sound is-shut">
              <span className="zph-reading">{sound}</span>
              <span className="zph-lock"><LockIcon /><span className="sr-only">Not open yet</span></span>
            </div>
          )
        }
        const known = done.includes(sound)
        return (
          <Link
            key={sound} to={lessonPath(sound)} className={`zph-sound ${(lesson.shown || sound).length > 3 ? 'is-long' : ''} ${known ? 'is-known' : sound === today ? 'is-today' : ''}`}
            aria-label={`${lessonName(lesson)}${known ? ', done' : sound === today ? ', next' : ''}`}
          >
            <span className="zph-reading">{lesson.shown || sound}</span>
            {lesson.tile && (known || !lesson.family) && <Picture name={lesson.tile} />}
            {lesson.like && !lesson.tile && <small>as in {lesson.like}</small>}
            {known && <span className="zph-tick"><TickIcon size={16} /></span>}
          </Link>
        )
      })}
    </div>
  )
}

/** Turns through a stage's groups, with one bar for each. */
function GroupPicker({ stage, at, onPick }) {
  const last = stage.groups.length - 1
  return (
    <div className="zph-groups">
      <button type="button" className="zph-round" aria-label="The group before" disabled={at === 0} onClick={() => onPick(at - 1)}><BackIcon /></button>
      <h2>{stage.groups[at].name}</h2>
      <button type="button" className="zph-round" aria-label="The next group" disabled={at === last} onClick={() => onPick(at + 1)}><NextIcon /></button>
    </div>
  )
}

/** A stage's groups, opened at the one with the next lesson in it. */
function useGroup(stage, today) {
  const [at, setAt] = useState(() => Math.max(0, stage.groups.findIndex((g) => g.sounds.includes(today))))
  return [stage.groups[at], <GroupPicker key="pick" stage={stage} at={at} onPick={setAt} />]
}

function countDone(stage, done) {
  const all = stage.groups.flatMap((g) => g.sounds)
  return `${all.filter((s) => done.includes(s)).length} of ${all.length} ${{ 2: 'sets of words', 4: 'blends' }[stage.n] || 'sounds'} done`
}

/** An open stage on a computer: a card on the front page. */
function StageCard({ stage, done, today }) {
  const [group, picker] = useGroup(stage, today)
  return (
    <section className="zph-card zph-stage-open" aria-label={stage.n === 2 ? 'My words' : 'My sounds'}>
      <div className="zph-stage-head">
        <StageIcon stage={stage} />
        <span className="zph-row-words"><b>{stage.name}</b><small>{countDone(stage, done)}</small></span>
        {picker}
      </div>
      <GroupTiles group={group} done={done} today={today} />
    </section>
  )
}

/** An open stage on a phone or tablet: a page of its own. */
function StagePage({ stage, done, today, onBack }) {
  const [group, picker] = useGroup(stage, today)
  return (
    <>
      <div className="zph-rail">
        <button type="button" className="zph-soft zph-exit" aria-label="Back to the front page" onClick={onBack}><BackIcon size={18} />Back</button>
        <StageIcon stage={stage} />
        <h1 className="zph-title">{stage.name}</h1>
        <span className="zph-where">{countDone(stage, done)}</span>
      </div>
      <div className="zph-mid zph-stage-page">
        {picker}
        <GroupTiles group={group} done={done} today={today} />
      </div>
    </>
  )
}

/**
 * The Zedphonics front page: today's sound, the alphabet and the nine stages.
 * On a phone a stage opens as its own page (`open`); a computer has the room to
 * show one stage opened on the page itself.
 */
export default function FrontPage({ done, open, onOpen }) {
  const { wide } = useStage()
  const voice = useVoice()
  const today = nextSound(done)
  const openStage = STAGES.find((s) => s.n === open && s.groups)

  if (wide) {
    const shown = openStage || stageOf(today)
    return (
      <div className="zph-front">
        <div className="zph-front-top">
          {ZEDPHONICS_EXITS.map(({ to, label }) => <Link key={to} className="zph-back" to={to}><BackIcon size={20} />{label}</Link>)}
          <h1>Zedphonics</h1>
          <Note waiting={voice.waiting} />
        </div>
        <div className="zph-front-first">
          <Today sound={today} voice={voice} />
          <img className="zph-friends" src={FRIENDS} alt="Zed and Zara reading a book" />
        </div>
        <Link className="zph-card zph-row-link" to={alphabetPath()}>
          <span className="zph-chip zph-reading is-yellow" aria-hidden="true">Aa</span>
          <span className="zph-row-words"><b>The alphabet</b><small>Every letter and its sounds, A to Z</small></span>
          <span className="zph-row-letters zph-reading" aria-hidden="true">
            {ALPHABET.slice(0, 5).map(({ letter }) => <span key={letter}><LetterPair letter={letter} /></span>)}
          </span>
          <NextIcon size={24} />
        </Link>
        <Link className="zph-card zph-row-link" to={birdsPath()}>
          <Bird />
          <span className="zph-row-words"><b>Birds game</b><small>Tap the right letters as they fly past, and earn points</small></span>
          <NextIcon size={24} />
        </Link>
        <StageCard key={shown.n} stage={shown} done={done} today={today} />
        <ul className="zph-later">
          {STAGES.filter((s) => s !== shown).map((s) => {
            const words = <><StageIcon stage={s} /><span className="zph-row-words"><b>{s.name}</b><small>{s.opens || s.about}</small></span></>
            return (
              <li key={s.n}>
                {s.groups
                  ? <button type="button" className="is-open" onClick={() => onOpen(s.n)}>{words}<NextIcon size={20} /></button>
                  : <div>{words}<LockIcon size={20} /></div>}
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  if (openStage) return <StagePage key={openStage.n} stage={openStage} done={done} today={today} onBack={() => onOpen(null)} />
  return (
    <>
      <div className="zph-rail">
        {ZEDPHONICS_EXITS.map(({ to, label }) => <Link key={to} className="zph-soft zph-exit" to={to}>{label}</Link>)}
        <h1 className="zph-title">Zedphonics</h1>
        <img className="zph-friends" src={FRIENDS} alt="Zed and Zara reading a book" />
        <Link className="zph-soft" to={alphabetPath()}>The alphabet</Link>
        <Note waiting={voice.waiting} />
      </div>
      <div className="zph-mid zph-front-side">
        <Today sound={today} voice={voice} />
        <section className="zph-stages" aria-label="My sounds">
          <div className="zph-stages-head">
            <h2>My sounds</h2>
            <Link className="zph-play" to={birdsPath()}><Bird />Birds game</Link>
          </div>
          <div className="zph-stage-tiles">
            {STAGES.map((s) => (s.groups ? (
              <button key={s.n} type="button" className={s === stageOf(today) ? 'is-today' : 'is-open'} onClick={() => onOpen(s.n)}><StageIcon stage={s} />{s.name}</button>
            ) : (
              <div key={s.n}><StageIcon stage={s} />{s.name}<span className="zph-lock"><LockIcon /><span className="sr-only">{s.opens}</span></span></div>
            )))}
          </div>
        </section>
      </div>
    </>
  )
}
