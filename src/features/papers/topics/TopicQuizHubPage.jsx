/**
 * /topics — pick a topic, get up to ten past-paper questions on it.
 *
 * Lists what the nightly index found, one subject at a time: the subjects of
 * the grade as pictures (the same row Take a quiz has), then that subject's
 * topics in one card. It opens on the subject last picked on this phone.
 *
 * A learner without premium sees how many free questions each topic has,
 * because those are the ones their quiz will draw on. A topic with too few is
 * locked, and a tap on it always leads somewhere: the unlock sheet for a
 * learner, sign-in for a visitor.
 *
 * Public, like /papers, and drawn in the learner shell (App.jsx): the
 * questions it leads to are the papers' own public quiz questions.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { useUnlockFlow } from '../../../services/entitlements'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import { ChevronRight } from '../../../shared/components/icons'
import { useBackTo } from '../../../shared/hooks/useGoBack'
import { MIN_FREE_FOR_TOPIC_QUIZ } from '../../../shared/utils/topicQuizLinks.js'
import { subjectPictureForSlug } from '../../learnerHome'
import { LAST_PICK_KEY, readLastPick } from '../takeQuiz/takeQuizCore'
import { getTopicCatalog } from './topicQuizService'
import { topicQuizPath } from './topicQuizCore'
import './topicQuiz.css'

// Shared with Take a quiz: the subject picked there is the one opened here.
function lastPick() {
  try { return readLastPick(window.localStorage.getItem(LAST_PICK_KEY)) } catch { return readLastPick(null) }
}
function rememberSubject(slug) {
  try { window.localStorage.setItem(LAST_PICK_KEY, JSON.stringify({ ...lastPick(), slug })) } catch { /* storage off: nothing remembered */ }
}

function SubjectTile({ subject, on, onPick }) {
  const picture = subjectPictureForSlug(subject.slug)
  return (
    <button type="button" className="tq-tile" aria-pressed={on} onClick={onPick}>
      {picture
        ? <img src={picture} alt="" width="48" height="48" decoding="async" />
        : <span className="tq-tile-letter" aria-hidden="true">{subject.subject.charAt(0)}</span>}
      <span>{subject.subject}</span>
    </button>
  )
}

/** One topic: a link to its quiz, or a padlock that says what opens it. */
function TopicRow({ topic, to, usable, locked, onLocked, lockedTo }) {
  const words = (
    <span className="tq-row-main">
      <span className="tq-row-name">{topic.label}</span>
      <span className="tq-row-meta">
        {locked
          ? `🔒 Premium · ${topic.count} questions`
          : `${usable} questions · ${topic.papers} ${topic.papers === 1 ? 'paper' : 'papers'}`}
      </span>
    </span>
  )
  const arrow = <ChevronRight size={20} strokeWidth={2.6} aria-hidden="true" />
  if (locked && !lockedTo) return <button type="button" className="tq-row" onClick={onLocked}>{words}{arrow}</button>
  return <Link className="tq-row" to={locked ? lockedTo : to}>{words}{arrow}</Link>
}

export default function TopicQuizHubPage() {
  const { currentUser, userProfile, isLearner, loading } = useAuth()
  const navigate = useNavigate()
  const back = useBackTo('/papers')
  const { requestUnlock } = useUnlockFlow()
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState(null)
  const [tries, setTries] = useState(0)
  const [grade, setGrade] = useState(null)
  const [slug, setSlug] = useState(() => lastPick().slug)

  useEffect(() => {
    let cancelled = false
    setError(null)
    getTopicCatalog()
      .then((c) => { if (!cancelled) setCatalog(c) })
      .catch((err) => {
        console.warn('topic quizzes: catalog unreadable', err)
        if (!cancelled) setError(err)
      })
    return () => { cancelled = true }
  }, [tries])
  const retry = useCallback(() => setTries((n) => n + 1), [])

  const grades = catalog?.grades || []
  const profileGrade = userProfile?.grade ? String(userProfile.grade) : null
  const chosen = grade
    || (profileGrade && grades.some((g) => g.grade === profileGrade) ? profileGrade : null)
    || grades[0]?.grade
    || null
  const current = grades.find((g) => g.grade === chosen)
  const subjects = current?.subjects || []
  const subject = subjects.find((one) => one.slug === slug) || subjects[0] || null
  // Until a signed-in learner's plan is known, no topic may claim to be locked.
  const planPending = Boolean(currentUser) && !userProfile && loading

  const openLocked = () => {
    // A learner who has closed the sheet many times is not shown it again;
    // their plan page then answers the tap.
    if (!requestUnlock('FULL_ACCESS', { screen: 'topics' })) navigate('/my-subscription')
  }
  const lockedTo = !currentUser ? '/login?next=/topics' : isLearner ? null : '/pricing'

  return (
    <div className="lhx-stack tq-hub">
      <SeoHelmet
        title="Topic quizzes — past-paper questions by topic"
        description="Up to ten questions on one topic, taken from several years of ECZ past papers."
        path="/topics"
      />
      <LearnerPageTop
        back={back}
        title="Quiz by topic"
        sub="Up to ten questions on one topic, from many years of past papers."
      />

      {error ? (
        <div className="lhx-card tq-empty" role="alert">
          <p>We could not load the topics. Check your connection.</p>
          <button type="button" className="lhx-btn lhx-btn-second" onClick={retry}>Try again</button>
        </div>
      ) : !catalog || planPending ? (
        <LearnerLoading shape="list" label="Loading the topics…" onRetry={catalog ? undefined : retry} />
      ) : !subject ? (
        <div className="lhx-card tq-empty">
          <p role="status">Topic quizzes are coming soon.</p>
          <Link to="/papers" className="lhx-btn lhx-btn-second">See past papers</Link>
        </div>
      ) : (
        <>
          {grades.length > 1 && (
            <div className="tq-grades" role="group" aria-label="Grade">
              {grades.map((g) => (
                <button key={g.grade} type="button" aria-pressed={g.grade === chosen} onClick={() => setGrade(g.grade)}>
                  Grade {g.grade}
                </button>
              ))}
            </div>
          )}

          {subjects.length > 1 && (
            <div className="tq-tiles" role="group" aria-label="Subject">
              {subjects.map((one) => (
                <SubjectTile
                  key={one.slug}
                  subject={one}
                  on={one.slug === subject.slug}
                  onPick={() => { setSlug(one.slug); rememberSubject(one.slug) }}
                />
              ))}
            </div>
          )}

          <section aria-labelledby="tq-subject">
            <h2 id="tq-subject" className="tq-h2">{subject.subject}</h2>
            <ul className="lhx-card tq-rows">
              {subject.topics.map((t) => (
                <li key={t.key}>
                  <TopicRow
                    topic={t}
                    to={topicQuizPath({ grade: current.grade, slug: subject.slug, key: t.key })}
                    usable={unlocked ? t.count : t.freeCount}
                    locked={!unlocked && t.freeCount < MIN_FREE_FOR_TOPIC_QUIZ}
                    onLocked={openLocked}
                    lockedTo={lockedTo}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
