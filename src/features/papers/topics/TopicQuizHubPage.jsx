/**
 * /topics — pick a topic, get ten past-paper questions on it.
 *
 * Lists what the nightly index found: for each subject in the learner's
 * grade, the topics that have enough tagged questions to make a quiz. A
 * learner without premium sees how many free questions each topic has,
 * because those are the ones their quiz will draw on.
 *
 * Public, like /papers: the questions it leads to are the papers' own
 * public quiz questions.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { getTopicCatalog } from './topicQuizService'
import { topicQuizPath } from './topicQuizCore'
import PaperOutline from '../components/viewer/PaperOutline'
import { MIN_FREE_FOR_TOPIC_QUIZ } from '../../../shared/utils/topicQuizLinks.js'
import '../quiz/paperQuiz.css'
import './topicQuiz.css'

const MIN_FREE_FOR_QUIZ = MIN_FREE_FOR_TOPIC_QUIZ

export default function TopicQuizHubPage() {
  const { userProfile } = useAuth()
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState(null)
  const [grade, setGrade] = useState(null)

  useEffect(() => {
    let cancelled = false
    getTopicCatalog()
      .then((c) => { if (!cancelled) setCatalog(c) })
      .catch((err) => {
        console.warn('topic quizzes: catalog unreadable', err)
        if (!cancelled) setError(err)
      })
    return () => { cancelled = true }
  }, [])

  const grades = catalog?.grades || []
  const profileGrade = userProfile?.grade ? String(userProfile.grade) : null
  const chosen = grade
    || (profileGrade && grades.some((g) => g.grade === profileGrade) ? profileGrade : null)
    || grades[0]?.grade
    || null
  const current = grades.find((g) => g.grade === chosen)

  return (
    <div className="pq tq">
      <SeoHelmet
        title="Topic quizzes — past-paper questions by topic"
        description="Ten questions on one topic, taken from several years of ECZ past papers."
        path="/topics"
      />
      <div className="tq-wrap">
        <header className="tq-hero">
          <div className="tq-kicker">Topic quizzes</div>
          <h1 className="tq-title">Ten questions on one topic</h1>
          <p className="tq-lead">Each quiz mixes questions from several years of past papers.</p>
        </header>

        {error && <p className="tq-note" role="status">We could not load the topics just now. Please try again.</p>}
        {!error && !catalog && <PaperOutline kind="list" label="Loading…" />}
        {catalog && !grades.length && (
          <p className="tq-note" role="status">Topic quizzes are coming soon.</p>
        )}

        {grades.length > 1 && (
          <div className="tq-chips" role="tablist" aria-label="Grade">
            {grades.map((g) => (
              <button
                key={g.grade}
                type="button"
                role="tab"
                aria-selected={g.grade === chosen}
                className={`tq-chip ${g.grade === chosen ? 'is-on' : ''}`}
                onClick={() => setGrade(g.grade)}
              >
                Grade {g.grade}
              </button>
            ))}
          </div>
        )}

        {current?.subjects.map((s) => (
          <section key={s.slug} className="tq-subject">
            <h2 className="tq-subject-name">{s.subject}</h2>
            <ul className="tq-topics">
              {s.topics.map((t) => {
                const usable = unlocked ? t.count : t.freeCount
                const locked = !unlocked && t.freeCount < MIN_FREE_FOR_QUIZ
                return (
                  <li key={t.key}>
                    {locked ? (
                      <div className="tq-topic is-locked">
                        <span className="tq-topic-name">{t.label}</span>
                        <span className="tq-topic-meta">With premium · {t.count} questions</span>
                      </div>
                    ) : (
                      <Link
                        className="tq-topic"
                        to={topicQuizPath({ grade: current.grade, slug: s.slug, key: t.key })}
                      >
                        <span className="tq-topic-name">{t.label}</span>
                        <span className="tq-topic-meta">
                          {usable} questions · {t.papers} {t.papers === 1 ? 'paper' : 'papers'}
                        </span>
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
