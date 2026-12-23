import { useState } from 'react'
import { Link } from 'react-router-dom'
import useVoice from '../hooks/useVoice'
import { ZEDPHONICS_EXITS, alphabetPath, birdsPath, checkPath, everydayPath, lessonPath, picturesPath, storiesPath, teacherPath, wordsPath } from '../lib/paths'
import { EVERYDAY_GROUPS } from '../lib/everydayWords'
import { ALPHABET, STAGES, lessonFor, lessonName, lessonSlot, nextSound, stageOf } from '../lib/zedphonicsContent'
import { storyAfter } from '../lib/stories'
import { wideOf } from '../lib/slideCore'
import Bird from './Bird'
import { BackIcon, BookIcon, LockIcon, NextIcon, PictureIcon, SpeakerIcon, TickIcon } from './Icons'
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

/** Today's lesson, or the quick check once the stage's lessons are all done. */
function Today({ sound, check, voice }) {
  if (!sound) {
    return (
      <section className="zph-card zph-today">
        <div className="zph-today-letter" aria-hidden="true"><TickIcon size={96} /></div>
        <div className="zph-today-go">
          <div className="zph-today-name"><h2>Quick check</h2></div>
          <Link className="zph-next" to={checkPath(check)}><NextIcon />Start</Link>
        </div>
      </section>
    )
  }
  const lesson = lessonFor(sound)
  return (
    <section className="zph-card zph-today">
      <div className="zph-today-letter zph-reading" style={{ '--ems': wideOf(lesson.shown || sound) }} aria-hidden="true">{lesson.shown || sound}</div>
      <div className="zph-today-go">
        <div className="zph-today-name">
          <h2>{lesson.family ? 'Today\u2019s words' : lesson.blend ? 'Today\u2019s blend' : lesson.grows ? 'Today\u2019s word part' : 'Today\u2019s sound'}</h2>
          {!lesson.family && !lesson.plain && (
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

/** The short story a letter group ends with, by its title only. */
const StoryLink = ({ story }) => (
  <Link className="zph-story-link" to={storiesPath(story.id)}>
    <BookIcon size={28} /><span><small>A short story</small><b className="zph-reading">{story.title}</b></span><NextIcon />
  </Link>
)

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

/** A stage's groups, opened at the one asked for (from 1), or the one with the next lesson in it. */
function useGroup(stage, today, group) {
  const [at, setAt] = useState(() => (stage.groups[group - 1] ? group - 1 : Math.max(0, stage.groups.findIndex((g) => g.sounds.includes(today)))))
  return [{ ...stage.groups[at], story: storyAfter(stage.n, at + 1) }, <GroupPicker key="pick" stage={stage} at={at} onPick={setAt} />]
}

function countDone(stage, done) {
  const all = stage.groups.flatMap((g) => g.sounds)
  return `${all.filter((s) => done.includes(s)).length} of ${all.length} ${{ 2: 'sets of words', 4: 'blends', 10: 'word parts' }[stage.n] || 'sounds'} done`
}

/** What a stage that is not open yet says, and the way in. */
function ShutStage({ stage, access, onAllOpen }) {
  const before = STAGES[stage.n - 2]
  return (
    <div className="zph-card zph-shut">
      <LockIcon size={44} />
      <h2>{stage.name} open{stage.n === 5 ? 's' : ''} after {before.name}</h2>
      <p>A quick check on {before.name} opens {stage.n === 5 ? 'it' : 'them'}.</p>
      <Link className="zph-next" to={checkPath(before.n)}><NextIcon />Quick check</Link>
      {!access.allOpen && <button type="button" className="zph-soft" onClick={() => onAllOpen(true)}>Admins: open every stage</button>}
    </div>
  )
}

/** The ways on from an open stage: its quick check, and the admins' switch back. */
function StageWays({ stage, access, done, onAllOpen }) {
  const finished = stage.groups.every((g) => g.sounds.every((s) => done.includes(s)))
  return (
    <>
      {stage.n > access.passed && <Link className="zph-soft" to={checkPath(stage.n)}>{finished ? 'Quick check' : 'Already know these?'}</Link>}
      {access.allOpen && stage.n > access.passed + 1 && <button type="button" className="zph-soft zph-exit" onClick={() => onAllOpen(false)}>Lock again</button>}
    </>
  )
}

/** An open stage on a computer: a card on the front page. */
function StageCard({ stage, done, today, group: wanted, access, onAllOpen }) {
  const [group, picker] = useGroup(stage, today, wanted)
  const shut = stage.n > access.openTo
  return (
    <section className="zph-card zph-stage-open" aria-label={stage.n === 2 ? 'My words' : 'My sounds'}>
      <div className="zph-stage-head">
        <StageIcon stage={stage} />
        <span className="zph-row-words"><b>{stage.name}</b><small>{countDone(stage, done)}</small></span>
        {!shut && <div className="zph-stage-ways"><StageWays stage={stage} access={access} done={done} onAllOpen={onAllOpen} /></div>}
        {!shut && picker}
      </div>
      {shut ? <ShutStage stage={stage} access={access} onAllOpen={onAllOpen} /> : <GroupTiles group={group} done={done} today={today} />}
      {!shut && group.story && <StoryLink story={group.story} />}
    </section>
  )
}

/** An open stage on a phone or tablet: a page of its own. */
function StagePage({ stage, done, today, group: wanted, access, onAllOpen, onBack }) {
  const [group, picker] = useGroup(stage, today, wanted)
  const shut = stage.n > access.openTo
  return (
    <>
      <div className="zph-rail">
        <button type="button" className="zph-soft zph-exit" aria-label="Back to the front page" onClick={onBack}><BackIcon size={18} />Back</button>
        <StageIcon stage={stage} />
        <h1 className="zph-title">{stage.name}</h1>
        <span className="zph-where">{shut ? 'Not open yet' : countDone(stage, done)}</span>
        {!shut && <StageWays stage={stage} access={access} done={done} onAllOpen={onAllOpen} />}
      </div>
      <div className="zph-mid zph-stage-page">
        {shut ? <ShutStage stage={stage} access={access} onAllOpen={onAllOpen} /> : <>{picker}<GroupTiles group={group} done={done} today={today} />{group.story && <StoryLink story={group.story} />}</>}
      </div>
    </>
  )
}

/**
 * The Zedphonics front page: today's sound, the alphabet and the ten stages.
 * On a phone a stage opens as its own page (`open`); a computer has the room to
 * show one stage opened on the page itself. A stage past `access.openTo` is shut
 * until the quick check of the one before it has been passed.
 */
export default function FrontPage({ done, access, open, group, practised, onOpen, onAllOpen }) {
  const { wide } = useStage()
  const voice = useVoice()
  const today = nextSound(done, access.passed)
  const check = Math.min(STAGES.length, access.passed + 1)
  const now = STAGES[check - 1]
  const openStage = STAGES.find((s) => s.n === open)
  const ways = { done, today, group, access, onAllOpen }
  const daily = practised ? 'Done for today' : '5 words to practise today'

  if (wide) {
    const shown = openStage || (today ? stageOf(today) : now)
    return (
      <div className="zph-front">
        <div className="zph-front-top">
          {ZEDPHONICS_EXITS.map(({ to, label }) => <Link key={to} className="zph-back" to={to}><BackIcon size={20} />{label}</Link>)}
          <Link className="zph-back" to={teacherPath()}><BookIcon size={20} />For teachers</Link>
          <h1>Zedphonics</h1>
          <Note waiting={voice.waiting} />
        </div>
        <div className="zph-front-first">
          <Today sound={today} check={check} voice={voice} />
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
        <Link className="zph-card zph-row-link" to={everydayPath()}>
          <span className="zph-chip zph-reading is-green" aria-hidden="true">and</span>
          <span className="zph-row-words"><b>Everyday words</b><small>{daily}</small></span>
          <span className="zph-row-letters zph-reading" aria-hidden="true">{EVERYDAY_GROUPS[0].map((w) => <span key={w}>{w}</span>)}</span>
          <NextIcon size={24} />
        </Link>
        <Link className="zph-card zph-row-link" to={storiesPath()}>
          <span className="zph-chip is-peach" aria-hidden="true"><BookIcon size={28} /></span>
          <span className="zph-row-words"><b>Short stories</b><small>Read a story, then see its picture</small></span>
          <NextIcon size={24} />
        </Link>
        <Link className="zph-card zph-row-link" to={birdsPath()}>
          <Bird />
          <span className="zph-row-words"><b>Birds game</b><small>Tap the right letters as they fly past, and earn points</small></span>
          <NextIcon size={24} />
        </Link>
        <Link className="zph-card zph-row-link" to={picturesPath()}>
          <span className="zph-chip is-blue" aria-hidden="true"><PictureIcon size={30} /></span>
          <span className="zph-row-words"><b>Picture game</b><small>Read a word, then tap its picture</small></span>
          <NextIcon size={24} />
        </Link>
        <Link className="zph-card zph-row-link" to={wordsPath()}>
          <span className="zph-chip zph-reading is-yellow" aria-hidden="true">b</span>
          <span className="zph-row-words"><b>Build the word</b><small>Hear a word, then find its sounds one by one</small></span>
          <NextIcon size={24} />
        </Link>
        <StageCard key={`${shown.n}-${group}`} stage={shown} {...ways} />
        <ul className="zph-later">
          {STAGES.filter((s) => s !== shown).map((s) => {
            const shut = s.n > access.openTo
            return (
              <li key={s.n}>
                <button type="button" className={shut ? '' : 'is-open'} onClick={() => onOpen(s.n)}>
                  <StageIcon stage={s} />
                  <span className="zph-row-words"><b>{s.name}</b><small>{shut ? `Opens after ${STAGES[s.n - 2].name}` : s.about}</small></span>
                  {shut ? <LockIcon size={20} /> : <NextIcon size={20} />}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  if (openStage) return <StagePage key={`${openStage.n}-${group}`} stage={openStage} {...ways} onBack={() => onOpen(null)} />
  return (
    <>
      <div className="zph-rail">
        {ZEDPHONICS_EXITS.map(({ to, label }) => <Link key={to} className="zph-soft zph-exit" to={to}>{label}</Link>)}
        <Link className="zph-soft zph-exit" to={teacherPath()}>For teachers</Link>
        <h1 className="zph-title">Zedphonics</h1>
        <img className="zph-friends" src={FRIENDS} alt="Zed and Zara reading a book" />
        <Link className="zph-soft" to={alphabetPath()}>The alphabet</Link>
        <Note waiting={voice.waiting} />
      </div>
      <div className="zph-mid zph-front-side">
        <Today sound={today} check={check} voice={voice} />
        <section className="zph-stages" aria-label="My sounds">
          <div className="zph-stages-head">
            <h2>My sounds</h2>
            <Link className="zph-stories-link" to={storiesPath()}><BookIcon size={22} />Short stories</Link>
          </div>
          <div className="zph-stage-tiles">
            {STAGES.map((s) => {
              const shut = s.n > access.openTo
              return (
                <button key={s.n} type="button" className={s === now ? 'is-today' : shut ? 'is-shut' : 'is-open'} onClick={() => onOpen(s.n)}>
                  <StageIcon stage={s} />{s.name}
                  {shut && <span className="zph-lock"><LockIcon /><span className="sr-only">, not open yet</span></span>}
                  {s.n <= access.passed && <span className="zph-tick"><TickIcon size={14} /></span>}
                </button>
              )
            })}
          </div>
        </section>
      </div>
      <div className="zph-rail">
        <Link className="zph-side-card" to={everydayPath()}>
          <span className="zph-chip zph-reading is-green" aria-hidden="true">and</span>
          <b>Everyday words</b><small>{daily}</small>
        </Link>
        <Link className="zph-side-card is-sky is-small" to={birdsPath()}><Bird /><b>Birds game</b></Link>
        <Link className="zph-side-card is-small" to={picturesPath()}><PictureIcon size={30} /><b>Picture game</b></Link>
        <Link className="zph-side-card is-small" to={wordsPath()}><span className="zph-mini-boxes" aria-hidden="true"><i>b</i><i /><i /></span><b>Build the word</b></Link>
      </div>
    </>
  )
}
