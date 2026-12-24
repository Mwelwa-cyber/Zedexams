/**
 * StudyTopicPage — the Z-Study "Study a topic" screen with Set as goal
 * (2026-12), built from the owner's Z-Study mockup ("StudyTopic" on a
 * computer, "StudyTopicPhone" on a phone, light and Night). Opened from
 * Home's Study tools and from My progress's My goals card.
 *
 * Without a topic in the link it is a picker: the learner's subjects, then
 * their topics, each with their own quiz score. The topics are the grade's
 * published notes (one per note, section number dropped) merged with the
 * topic-quiz catalog, so the list works before any paper is tagged.
 * With a topic (`?subject=…&topic=…`):
 *   • the topic, its subject and the term it is taught in (left out when not
 *     known), and the learner's quiz score on it;
 *   • Read notes (that topic's own note when it has one, otherwise the
 *     subject's notes) and Take a quiz (on this topic);
 *   • Set as goal: a score to aim for (70, 80 or 90%) and a date (in two
 *     weeks, the mid-term break, the end of term), then Save goal. Once
 *     saved it says so, with Change goal and Remove goal.
 *
 * Goals are saved to `studyGoals/{uid}` (owner-only). What is stored is the
 * subject and topic as catalog slug and key, the target and the date; no
 * free text (lib/studyGoalsCore.js).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../studyTopic.css'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { capture } from '../../../utils/analytics'
import { getTopicCatalog } from '../../../utils/topicQuizCatalog.js'
import { getActiveTerm, getNextTerm } from '../../../utils/moeCalendar'
import { SUBJECTS } from '../../../config/curriculum'
import { subjectSlug, subjectsForGrade, topicScore } from '../../../shared/utils/topicQuizLinks.js'
import { mergeTopicSubjects, subjectsFromNotes } from '../../../shared/utils/notesTopics.js'
import { fetchLearnerNotes } from '../../notes'
import { useLearnerDashboard, noteTermLookup, subjectPictureForSlug } from '../../learnerHome'
import {
  GOAL_TARGETS, MAX_GOALS, dateChoices, goalSummary, goalFor, goalsFull, labelFromKey, setGoal, removeGoal, studyTopicPath, shortDay,
} from '../lib/studyGoalsCore'
import { loadStudyGoals, saveStudyGoals } from '../lib/studyGoalsService'

/** The curriculum subject id for a catalog slug ("integrated-science" → "science"). */
function subjectIdFor(slug) {
  const hit = SUBJECTS.find((s) => s.id === slug || subjectSlug(s.label) === slug)
  return hit ? hit.id : null
}

/** Read notes: the topic's own note, else the subject's notes, else all notes. */
function readNotesPath(topic, subjectId) {
  if (topic?.noteId) return `/notes/${encodeURIComponent(topic.noteId)}`
  return subjectId ? `/subjects/${subjectId}` : '/notes'
}

function takeQuizLink(slug, key) {
  const q = new URLSearchParams({ subject: slug, topic: key })
  return `/take-quiz?${q.toString()}`
}

/**
 * "Not tried yet" is said only once the scores are in: while they load the
 * space is blank, and when they could not be read it is a dash.
 */
function scoreText(score, state) {
  if (score != null) return `${score}%`
  if (state === 'loading') return ''
  return state === 'failed' ? '—' : 'Not tried yet'
}

function Picker({ subjects, scores, scoresState, slug, onSubject }) {
  const subject = subjects.find((s) => s.slug === slug) || subjects[0] || null
  return (
    <>
      <section className="zs-st-card" aria-labelledby="zs-st-subjects">
        <h2 id="zs-st-subjects" className="zs-st-title">Pick a subject</h2>
        <div className="zs-st-subjects">
          {subjects.map((s) => {
            const pic = subjectPictureForSlug(s.slug)
            const on = subject?.slug === s.slug
            return (
              <button key={s.slug} type="button" className={`zs-st-subject${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => onSubject(s.slug)}>
                {pic
                  ? <img src={pic} alt="" width="44" height="44" decoding="async" />
                  : <span className="zs-st-letter" aria-hidden="true">{(s.subject || s.slug).charAt(0)}</span>}
                <span>{s.subject || s.slug}</span>
              </button>
            )
          })}
        </div>
      </section>
      {subject && (
        <section className="zs-st-card" aria-labelledby="zs-st-topics">
          <h2 id="zs-st-topics" className="zs-st-title">Pick a topic</h2>
          <ul className="zs-st-topics">
            {subject.topics.map((t) => {
              const score = topicScore(scores, { slug: subject.slug, key: t.key })
              return (
                <li key={t.key}>
                  <Link className="zs-st-topic" to={studyTopicPath({ subject: subject.slug, topic: t.key })}>
                    <span className="zs-st-topic-name">{t.label}</span>
                    <span className="zs-st-topic-score">{scoreText(score, scoresState)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

function GoalCard({ goal, now, choices, saving, failed, onSave, onRemove }) {
  const [editing, setEditing] = useState(!goal)
  const [target, setTarget] = useState(goal?.target || 80)
  const [dayId, setDayId] = useState(() => {
    const match = choices.find((c) => c.day === goal?.by)
    return (match || choices[choices.length - 1] || {}).id || ''
  })
  // A goal saved elsewhere (or just saved here) shows as saved.
  useEffect(() => { if (goal) setEditing(false) }, [goal])
  const chosen = choices.find((c) => c.id === dayId) || null
  const summary = goalSummary({ target, day: chosen?.day, now })
  const startChange = () => {
    setTarget(goal.target)
    setDayId((choices.find((c) => c.day === goal.by) || choices[choices.length - 1] || {}).id || '')
    setEditing(true)
  }

  if (goal && !editing) {
    return (
      <section className="zs-st-card zs-st-goal is-saved" aria-labelledby="zs-st-goal">
        <h2 id="zs-st-goal" className="zs-st-title">Your goal</h2>
        <p className="zs-st-saved" role="status">Goal saved. {goalSummary({ target: goal.target, day: goal.by, now })}</p>
        <p className="zs-st-cap">You’ll see it on My progress, filling up as your quiz scores on this topic go up.</p>
        <div className="zs-st-row">
          <button type="button" className="zs-st-ghost" onClick={startChange}>Change goal</button>
          <button type="button" className="zs-st-quiet" disabled={saving} onClick={onRemove}>Remove goal</button>
        </div>
        {failed && <p className="zs-st-error" role="alert">We couldn’t save that just now. Please try again.</p>}
      </section>
    )
  }

  return (
    <section className="zs-st-card zs-st-goal" aria-labelledby="zs-st-goal">
      <h2 id="zs-st-goal" className="zs-st-title">Set as goal</h2>
      <p className="zs-st-cap">Pick a score to aim for and a date to reach it.</p>
      <h3 className="zs-st-sub">Score to aim for</h3>
      <div className="zs-st-picks">
        {GOAL_TARGETS.map((t) => (
          <button key={t.value} type="button" className={`zs-st-pick${target === t.value ? ' is-on' : ''}`} aria-pressed={target === t.value} onClick={() => setTarget(t.value)}>
            <span className="zs-st-pick-l">{t.value}%</span>
            <span className="zs-st-pick-s">{t.word}</span>
          </button>
        ))}
      </div>
      <h3 className="zs-st-sub">Reach it by</h3>
      <div className="zs-st-picks">
        {choices.map((c) => (
          <button key={c.id} type="button" className={`zs-st-pick${dayId === c.id ? ' is-on' : ''}`} aria-pressed={dayId === c.id} onClick={() => setDayId(c.id)}>
            <span className="zs-st-pick-l">{c.label}</span>
            <span className="zs-st-pick-s">{c.sub}</span>
          </button>
        ))}
      </div>
      {summary && <p className="zs-st-summary">{summary}</p>}
      {failed && <p className="zs-st-error" role="alert">We couldn’t save that just now. Please try again.</p>}
      <button
        type="button"
        className="zs-st-save"
        disabled={saving || !chosen}
        onClick={() => onSave({ target, by: chosen.day })}
      >
        {saving ? 'Saving…' : 'Save goal'}
      </button>
    </section>
  )
}

export default function StudyTopicPage() {
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const location = useLocation()
  const navigate = useNavigate()
  const goUp = useGoUp('/dashboard')
  const dashboard = useLearnerDashboard({ extras: true })
  const scores = dashboard.data?.progress?.topicScores || []
  // `scoresFailed`: the page loaded, but the learner's results could not be read.
  const scoresFailed = dashboard.data ? dashboard.data.progress?.scoresFailed === true : Boolean(dashboard.error)
  const scoresState = scoresFailed ? 'failed' : !dashboard.data && dashboard.loading ? 'loading' : 'ready'
  const grade = userProfile?.grade ? String(userProfile.grade) : ''

  const [catalog, setCatalog] = useState(null)
  const [catalogFailed, setCatalogFailed] = useState(false)
  const [notes, setNotes] = useState(null)
  // null until the saved goals are read. Saving writes the whole list, so a
  // goal is never saved on top of a list this page has not seen.
  const [goals, setGoals] = useState(null)
  const [goalsFailed, setGoalsFailed] = useState(false)
  const [goalsTry, setGoalsTry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [pickSlug, setPickSlug] = useState('')

  useEffect(() => {
    let cancelled = false
    getTopicCatalog()
      .then((c) => { if (!cancelled) setCatalog(c) })
      .catch((err) => {
        console.warn('study a topic: catalog unreadable', err)
        if (!cancelled) setCatalogFailed(true)
      })
    return () => { cancelled = true }
  }, [])

  // The grade's published notes name the topics. Never throws: [] on failure.
  useEffect(() => {
    let cancelled = false
    if (!grade) { setNotes([]); return undefined }
    fetchLearnerNotes({ grade })
      .then((list) => { if (!cancelled) setNotes(Array.isArray(list) ? list : []) })
      .catch(() => { if (!cancelled) setNotes([]) })
    return () => { cancelled = true }
  }, [grade])

  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    setGoalsFailed(false)
    loadStudyGoals(uid)
      .then((g) => { if (!cancelled) setGoals(g) })
      .catch((err) => {
        console.warn('study a topic: goals unreadable', err)
        if (!cancelled) setGoalsFailed(true)
      })
    return () => { cancelled = true }
  }, [uid, goalsTry])

  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const slug = params.get('subject') || ''
  const key = params.get('topic') || ''
  const subjects = useMemo(
    () => mergeTopicSubjects(subjectsForGrade(catalog, grade), subjectsFromNotes(notes || [])),
    [catalog, grade, notes],
  )
  const listsReady = (Boolean(catalog) || catalogFailed) && notes !== null
  const subject = subjects.find((s) => s.slug === slug) || null
  const topic = subject?.topics.find((t) => t.key === key) || null
  const now = topic ? topicScore(scores, { slug, key }) : null
  const goal = topic ? goalFor(goals, { subject: slug, topic: key }) : null

  const choices = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const term = (getActiveTerm(today) || getNextTerm(today))?.term || null
    return dateChoices(today, term)
  }, [])

  const subjectId = subjectIdFor(slug)
  // The term this topic is taught in, never the term school is in now. A topic
  // with no note, or a note no term claims, prints none.
  const termOf = useMemo(() => noteTermLookup({ grade, notes: notes || [] }), [grade, notes])
  const topicTerm = topic?.noteId ? termOf(topic.noteId) : null
  const termText = topicTerm ? `Term ${topicTerm}` : ''
  const where = [subject?.subject, [grade ? `Grade ${grade}` : '', termText].filter(Boolean).join(', ')].filter(Boolean).join(' · ')

  const persist = useCallback(async (next, event) => {
    if (!uid || !goals || !next) return
    setSaving(true)
    setSaveFailed(false)
    const before = goals
    setGoals(next)
    try {
      await saveStudyGoals(uid, next)
      capture(event, { subject: slug, topic: key })
    } catch (err) {
      console.warn('study a topic: goal not saved', err)
      setGoals(before)
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }, [uid, goals, slug, key])

  const save = useCallback(({ target, by }) => {
    const next = setGoal(goals, { subject: slug, topic: key, target, by })
    if (!next) { setSaveFailed(true); return }
    persist(next, 'study_goal_saved')
  }, [goals, slug, key, persist])

  const remove = useCallback((g) => {
    persist(removeGoal(goals, g), 'study_goal_removed')
  }, [goals, persist])

  const goalName = (g) => subjects.find((s) => s.slug === g.subject)
    ?.topics.find((t) => t.key === g.topic)?.label || labelFromKey(g.topic)

  return (
    <div className="zs-st">
      <SeoHelmet title="Study a topic" path="/study-topic" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Home" onClick={goUp} />
        <h1 className="zs-st-h1">Study a topic</h1>
      </div>

      {listsReady && catalogFailed && !subjects.length && <p className="zs-st-note" role="status">We could not load the topics just now. Please try again.</p>}
      {!listsReady && !subjects.length && <p className="zs-st-note" role="status">Loading…</p>}
      {listsReady && !catalogFailed && !subjects.length && <p className="zs-st-note" role="status">Topics for your grade are coming soon.</p>}

      {subjects.length > 0 && !topic && (
        <Picker
          subjects={subjects}
          scores={scores}
          scoresState={scoresState}
          slug={pickSlug || slug}
          onSubject={setPickSlug}
        />
      )}

      {topic && (
        <div className="zs-st-cols">
          <section className="zs-st-card zs-st-hero" aria-labelledby="zs-st-topic">
            <h2 id="zs-st-topic" className="zs-st-topic-h">{topic.label}</h2>
            {where && <p className="zs-st-where">{where}</p>}
            <div className="zs-st-score">
              <span className="zs-st-score-k">Your quiz score on this topic</span>
              <span className="zs-st-score-v">{scoreText(now, scoresState) || '…'}</span>
              {now != null && (
                <span className="zs-st-score-bar" aria-hidden="true">
                  <i style={{ width: `${now}%` }} />
                  {goal && <b style={{ left: `${goal.target}%` }} />}
                </span>
              )}
              {goal && <span className="zs-st-score-goal">Goal: {goal.target}% by {shortDay(goal.by)}</span>}
            </div>
            <div className="zs-st-row">
              <button type="button" className="zs-st-ghost" onClick={() => navigate(readNotesPath(topic, subjectId))}>
                Read notes
              </button>
              <Link className="zs-st-go" to={takeQuizLink(slug, key)}>Take a quiz</Link>
            </div>
            <Link className="zs-st-other" to="/study-topic">Pick another topic ›</Link>
          </section>

          {goals == null ? (
            <section className="zs-st-card zs-st-goal" aria-labelledby="zs-st-goal">
              <h2 id="zs-st-goal" className="zs-st-title">Set as goal</h2>
              {goalsFailed ? (
                <>
                  <p className="zs-st-error" role="alert">We couldn’t load your goals just now.</p>
                  <div className="zs-st-row">
                    <button type="button" className="zs-st-ghost" onClick={() => setGoalsTry((n) => n + 1)}>Try again</button>
                  </div>
                </>
              ) : <p className="zs-st-cap" role="status">Loading your goals…</p>}
            </section>
          ) : goalsFull(goals, { subject: slug, topic: key }) ? (
            <section className="zs-st-card zs-st-goal" aria-labelledby="zs-st-goal">
              <h2 id="zs-st-goal" className="zs-st-title">Set as goal</h2>
              <p className="zs-st-cap" role="status">You have {MAX_GOALS} goals. Remove one to add another.</p>
              <ul className="zs-st-topics">
                {goals.map((g) => (
                  <li key={`${g.subject}/${g.topic}`} className="zs-st-topic">
                    <span className="zs-st-topic-name">{goalName(g)}</span>
                    <button
                      type="button"
                      className="zs-st-quiet"
                      disabled={saving}
                      aria-label={`Remove goal: ${goalName(g)}`}
                      onClick={() => remove(g)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {saveFailed && <p className="zs-st-error" role="alert">We couldn’t save that just now. Please try again.</p>}
            </section>
          ) : (
            <GoalCard
              key={`${slug}/${key}`}
              goal={goal}
              now={now}
              choices={choices}
              saving={saving}
              failed={saveFailed}
              onSave={save}
              onRemove={() => remove({ subject: slug, topic: key })}
            />
          )}
        </div>
      )}
    </div>
  )
}
