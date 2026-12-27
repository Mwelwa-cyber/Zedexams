import { useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Desk, { PartWords } from '../components/Desk'
import { BookIcon, DownIcon, LockIcon } from '../components/Icons'
import { askTeacherToPay, mayOpenAll } from '../lib/access'
import { cardPath, lessonPath, soundsPath, storiesPath, teacherPath, toClass } from '../lib/paths'
import { storyAfter } from '../lib/stories'
import { TEACHER_STAGES, lessonOf } from '../lib/teacher/pick'
import { SOUND_CARDS, cardFor } from '../lib/teacher/soundCards'
import { STAGES } from '../lib/zedphonicsContent'

const ORDER = ['Listen', 'Say it', 'Slide slowly', 'Slide fast', 'Read']

/** A way into a lesson or a story: a link, or for a teacher who has not paid the upgrade pop-up. */
const Way = ({ open, to, className = '', children }) => (open
  ? <Link className={`zph-desk-go ${className}`} to={to}>{children}</Link>
  : <button type="button" className={`zph-desk-go ${className}`} onClick={askTeacherToPay}><LockIcon size={18} />{children}</button>)

/** How to teach one sound. Only the teacher sees it. */
function Card({ card, open }) {
  const at = SOUND_CARDS.indexOf(card), many = SOUND_CARDS.length
  const navigate = useNavigate()
  const lesson = lessonOf(card)
  const turn = (d) => navigate(cardPath(SOUND_CARDS[(at + d + many) % many].id), { replace: true })
  const [game, how] = card.game
  useEffect(() => { document.querySelector('.zph-desk')?.scrollTo?.(0, 0) }, [card])
  return (
    <Desk back="All the sounds" onBack={() => navigate(soundsPath({ stage: card.stage }))}>
      <header className="zph-card-head">
        <span className="zph-card-big" aria-hidden="true">{card.big}</span>
        <div><h1>{card.title || `How to teach ${card.big}`}</h1><p>{card.like} · Stage {card.stage}, {STAGES[card.stage - 1].name}</p></div>
      </header>
      <div className="zph-card-facts">
        <section><h2>How to say it</h2><p>{card.say}</p></section>
        <section><h2>Mouth and voice</h2><p>{card.mouth}</p></section>
        <section><h2>Words to try, easiest first</h2><PartWords words={card.words} />{card.few && <p className="zph-card-few">{card.few}</p>}</section>
        <section><h2>Watch out for</h2><p>{card.slip}</p></section>
        <section><h2>A quick game: {game}</h2><p>{how}</p></section>
        <section><h2>Teach it in this order</h2><ol>{ORDER.map((o, i) => <li key={o}><span aria-hidden="true">{i + 1}</span>{o}</li>)}</ol></section>
      </div>
      <div className="zph-card-ways">
        <button type="button" className="zph-desk-go" onClick={() => turn(-1)}>The one before</button>
        <button type="button" className="zph-desk-go" onClick={() => turn(1)}>Next sound</button>
        {lesson && <Way open={open} className="is-main" to={toClass(lessonPath(lesson))}>Show it to the class</Way>}
      </div>
    </Desk>
  )
}

/**
 * Every sound, stage by stage, whatever a learner has passed. A tap either shows
 * the lesson to the class or opens the card on how to teach it. Every teacher has
 * the cards; the lessons and the stories are for those who pay.
 */
export default function ZedphonicsSoundsPage() {
  const [params, setParams] = useSearchParams()
  const paid = mayOpenAll(useAuth())
  const card = cardFor(params.get('card'))
  if (card) return <Card card={card} open={paid} />
  const show = paid && params.get('show') === '1'
  const open = params.has('stage') ? Number(params.get('stage')) : 1
  const go = (next) => setParams({ ...(show && { show: '1' }), stage: String(open), ...next }, { replace: true })
  return (
    <Desk back="For teachers" backTo={teacherPath()} title="Pick a sound to teach" about="Every sound is here for you. Nothing here changes a learner’s level.">
      <div className="zph-pick-mode" role="group" aria-label="What a tap does">
        <button type="button" aria-pressed={show} onClick={paid ? () => go({ show: '1' }) : askTeacherToPay}>{!paid && <LockIcon size={18} />}Show it to the class</button>
        <button type="button" aria-pressed={!show} onClick={() => setParams({ stage: String(open) }, { replace: true })}>How to teach it</button>
        <p>{show ? 'Tap a sound to show it to the class.' : 'Tap a sound to read how to teach it. The class does not see this.'}</p>
      </div>
      <div className="zph-pick">
        {TEACHER_STAGES.map(({ n, name, icon, tint, about, lists }) => (
          <section key={n} className={`zph-desk-card${open === n ? ' is-open' : ''}`}>
            <button type="button" className="zph-pick-stage" aria-expanded={open === n} onClick={() => go({ stage: open === n ? '0' : String(n) })}>
              <span className={`zph-desk-chip is-${tint}`} aria-hidden="true">{icon || '•••'}</span>
              <span><b>{name}</b><small>Stage {n}. {about}</small></span>
              <DownIcon />
            </button>
            {open === n && lists.map((list, i) => {
              const tiles = show ? list.tiles.filter((t) => t.lesson) : list.tiles
              const story = storyAfter(n, i + 1)
              return (
                <div key={list.name}>
                  {list.name && <h2>{list.name}</h2>}
                  <div className="zph-pick-tiles">
                    {tiles.map((t) => (
                      <Link key={t.key} className={t.shown.length > 5 ? 'is-long' : undefined} to={show ? toClass(lessonPath(t.lesson)) : cardPath(t.card)} aria-label={`${show ? 'Show' : 'How to teach'} ${t.shown}${t.like ? ` as in ${t.like}` : ''}`}>
                        <b>{t.shown}</b>{t.like && <small>{t.like}</small>}
                      </Link>
                    ))}
                  </div>
                  {story && <Way open={paid} to={toClass(storiesPath(story.id))}><BookIcon size={22} />Short story: {story.title}</Way>}
                </div>
              )
            })}
          </section>
        ))}
      </div>
    </Desk>
  )
}
