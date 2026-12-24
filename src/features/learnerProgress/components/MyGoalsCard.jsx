/**
 * My goals — the Z-Study mockup's card on My progress (2026-12).
 *
 * Each goal is a bar that fills from the learner's quiz score on its topic,
 * with a dark line at the target, "45% → 80%" and "Mathematics · by 9 Apr".
 * Goals are set from Study a topic (`/study-topic`); a row opens its topic
 * there, and "Add a goal" opens the topic picker.
 *
 * The goals are read from `studyGoals/{uid}`; topic names come from the
 * topic-quiz catalog, never from the stored goal. A goal on a notes topic the
 * catalog does not list yet is named from its key ("Ratio and proportion")
 * and its subject from the curriculum.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { getTopicCatalog } from '../../../utils/topicQuizCatalog.js'
import { subjectSlug, subjectsForGrade, topicScore } from '../../../shared/utils/topicQuizLinks.js'
import { SUBJECTS } from '../../../config/curriculum'
import { goalRow, studyTopicPath } from '../lib/studyGoalsCore'
import { loadStudyGoals } from '../lib/studyGoalsService'

function curriculumSubjectLabel(slug) {
  const hit = SUBJECTS.find((s) => s.id === slug || subjectSlug(s.label) === slug)
  return hit ? hit.label : ''
}

export default function MyGoalsCard({ grade, topicScores, scoresFailed = false }) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [goals, setGoals] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    setFailed(false)
    loadStudyGoals(uid)
      .then((g) => { if (!cancelled) setGoals(g) })
      .catch((err) => {
        console.warn('my goals: unreadable', err)
        if (!cancelled) setFailed(true)
      })
    // Names only; a failed read falls back to the topic key.
    getTopicCatalog()
      .then((c) => { if (!cancelled) setCatalog(c) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [uid, tries])

  const rows = useMemo(() => {
    const subjects = subjectsForGrade(catalog, grade)
    return (goals || []).map((g) => {
      const subject = subjects.find((s) => s.slug === g.subject)
      const topic = subject?.topics.find((t) => t.key === g.topic)
      return {
        ...goalRow(g, {
          now: topicScore(topicScores, { slug: g.subject, key: g.topic }),
          label: topic?.label || '',
          subjectLabel: subject?.subject || curriculumSubjectLabel(g.subject),
          scoresFailed,
        }),
        to: studyTopicPath({ subject: g.subject, topic: g.topic }),
      }
    })
  }, [goals, catalog, grade, topicScores, scoresFailed])

  return (
    <section className="zs-prog-card zs-prog-goals" aria-labelledby="zs-prog-goals-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-goals-title" className="zs-prog-title">My goals</h2>
        <Link to="/study-topic" className="lhx-btn lhx-btn-sm lhx-btn-second">Add a goal</Link>
      </div>
      {failed ? (
        <>
          <p className="zs-prog-empty" role="alert">We couldn’t load your goals just now.</p>
          <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-second zs-prog-retry" onClick={() => setTries((n) => n + 1)}>Try again</button>
        </>
      ) : goals == null ? (
        <p className="zs-prog-empty">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="zs-prog-empty">
          No goals yet. Pick a topic and choose a score to aim for.
        </p>
      ) : (
        <>
          <p className="zs-prog-cap">
            The bar fills from your quiz scores. The line on it is your goal.
          </p>
          <ul className="zs-prog-goal-list">
            {rows.map((r) => (
              <li key={r.key}>
                <Link to={r.to} className="zs-prog-goal">
                  <span className="zs-prog-goal-top">
                    <span className="zs-prog-goal-name">{r.label}</span>
                    <span className={`zs-prog-goal-line${r.reached ? ' is-reached' : ''}`}>{r.line}</span>
                  </span>
                  <span
                    className="zs-prog-goal-track"
                    role="img"
                    aria-label={`${r.label}: ${r.now == null ? (scoresFailed ? 'score not loaded' : 'not tried yet') : `${r.now}%`}, aiming for ${r.target}%`}
                  >
                    <i className="zs-prog-goal-fill" style={{ width: `${r.fill}%` }} />
                    <i className="zs-prog-goal-target" style={{ left: `${r.target}%` }} />
                  </span>
                  <span className="zs-prog-goal-sub">
                    {[r.subjectLabel, r.by ? `by ${r.by}` : ''].filter(Boolean).join(' · ')}
                    {r.reached ? ' · Reached' : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
