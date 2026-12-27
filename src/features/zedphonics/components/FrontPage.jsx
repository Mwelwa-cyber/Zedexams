import { useState } from 'react'
import { Link } from 'react-router-dom'
import useVoice from '../hooks/useVoice'
import { checkPath, lessonPath, storiesPath } from '../lib/paths'
import { KINDS } from '../lib/doors'
import { STAGES, lessonFor, lessonName, nextSound, stageOf } from '../lib/zedphonicsContent'
import { storyAfter } from '../lib/stories'
import DoorPage from './doors/DoorPage'
import { GamesPage, KindsPage, LearnPage, StoriesPage, WritePage } from './doors/DoorPages'
import FrontDoors from './doors/FrontDoors'
import { BackIcon, BookIcon, LockIcon, NextIcon, TickIcon } from './Icons'
import Picture from './Picture'
import { useStage } from './stageContext'

const Dots = () => (
  <svg width="34" height="12" viewBox="0 0 34 12" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="6" r="4.5" /><circle cx="17" cy="6" r="4.5" /><circle cx="29" cy="6" r="4.5" />
  </svg>
)

const StageIcon = ({ stage }) => (
  <span className={`zph-chip zph-reading is-${stage.tint}`} aria-hidden="true">{stage.icon || <Dots />}</span>
)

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
      {onAllOpen && !access.allOpen && <button type="button" className="zph-soft" onClick={() => onAllOpen(true)}>Open every stage</button>}
    </div>
  )
}

/** The ways on from an open stage: its quick check, and the switch back for a teacher or an admin. */
function StageWays({ stage, access, done, onAllOpen }) {
  const finished = stage.groups.every((g) => g.sounds.every((s) => done.includes(s)))
  return (
    <>
      {stage.n > access.passed && <Link className="zph-soft" to={checkPath(stage.n)}>{finished ? 'Quick check' : 'Already know these?'}</Link>}
      {onAllOpen && access.allOpen && stage.n > access.passed + 1 && <button type="button" className="zph-soft zph-exit" onClick={() => onAllOpen(false)}>Lock again</button>}
    </>
  )
}

/** An open stage on a computer: a card beside the friend of its page. */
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
        <button type="button" className="zph-soft zph-exit" aria-label="Back to all my sounds" onClick={onBack}><BackIcon size={18} />Back</button>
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
 * The Zedphonics front page: five doors, and the page behind each one (`door`).
 * All ten stages are one page further in, and a stage opens as a page of its
 * own (`open`). A stage past `access.openTo` is shut until the quick check of
 * the one before it has been passed. Only a teacher or an admin gets `onAllOpen`,
 * the switch that opens them all.
 */
export default function FrontPage({ exits, done, access, door, open, group, read, onDoor, onOpen, onAllOpen }) {
  const { wide } = useStage()
  const voice = useVoice()
  const [from, setFrom] = useState(door)
  const today = nextSound(done, access.passed)
  const stage = STAGES.find((s) => s.n === open)
  const go = (next) => { if (!next) setFrom(door); onDoor(next) }
  const behind = { done, today, access, read, voice, onDoor: go }

  if (stage) {
    const ways = { stage, done, today, group, access, onAllOpen }
    const back = () => onOpen(null)
    if (!wide) return <StagePage key={`${stage.n}-${group}`} {...ways} onBack={back} />
    return (
      <DoorPage door={KINDS} voice={voice} back={back} backTo="Back to all my sounds">
        <div className="zph-door-stage"><StageCard key={`${stage.n}-${group}`} {...ways} /></div>
      </DoorPage>
    )
  }
  switch (door) {
    case 'learn': return <LearnPage {...behind} />
    case 'kinds': return <KindsPage {...behind} onStage={onOpen} />
    case 'games': return <GamesPage {...behind} />
    case 'write': return <WritePage {...behind} />
    case 'stories': return <StoriesPage {...behind} />
    default: return <FrontDoors from={from} voice={voice} exits={exits} onOpen={go} />
  }
}
