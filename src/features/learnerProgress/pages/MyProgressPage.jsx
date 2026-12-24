/**
 * MyProgressPage — the Z-Study "My progress" screen (2026-12), built from the
 * owner's Z-Study mockup ("ProgressMain" on a computer, "ProgressPhone" on a
 * phone, both in light and Night). Progress is a learner tab.
 *
 * Every number on it is one the app records:
 *   • Overall — the same done-of-total percentage Home's subject list states
 *     (`overallPercent`), so the two screens cannot disagree.
 *   • Study streak and Best — the learner's stats document.
 *   • Finished this week and the Mon–Sun strip — finished quizzes, papers,
 *     notes (a note only opened is not finished), the Daily Quiz, games and
 *     Focus room sessions. Lusaka days, ISO week.
 *   • "Studied N of 7 days" — the same count Home's greeting card shows.
 *   • My scores — each week's average quiz or past-paper score, last 6 weeks.
 *     An empty week is a gap, never 0%. The line above it names both weeks
 *     it compares.
 *   • Topics to work on / You're strong in — topic scores from quiz results.
 *     When the results could not be read (`progress.scoresFailed`) one "Try
 *     again" card stands in for these and My scores.
 *
 *   • My goals — the learner's own goals, set from Study a topic, each bar
 *     filling from their quiz score on that topic (components/MyGoalsCard).
 *
 * A learner who has finished nothing yet gets one card, "Your progress starts
 * here", in place of the scores, week and topic cards (`hasFinishedSomething`).
 *
 * The three numbers at the top open nothing, so they are drawn flat. A topic to
 * work on is one link, the whole row; the pill in it is only drawn as a button.
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: no minutes or hours: the app records
 * no time, so a time figure would be an invented number shown to a child.
 */
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import '../../../shared/styles/learnerTheme.css'
import '../progress.css'
import '../zStudyProgress.css'
import {
  useLearnerDashboard, LearnerIcon, subjectIconName,
  EmptyState, ErrorState,
  overallPercent, subjectRowParts, orderSubjectsForHome,
} from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import ShareWithParent from '../../../shared/components/ShareWithParent'
import { buildWeekMessage } from '../../../shared/utils/parentShare'
import MyGoalsCard from '../components/MyGoalsCard'
import { termLabelShort } from '../../../utils/learnerCalendar'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import {
  finishedThisWeek, hasFinishedSomething, weeklyScoreAverages, practiceDestination, scoreNote,
} from '../lib/progressCore'

/** What a weak topic is called on screen: the untagged bucket is "Mixed questions". */
function topicName(t) {
  if (t?.practice?.untagged) return 'Mixed questions'
  return t?.practice?.displayTopic || t?.topic || ''
}

const pct = (n) => `${Math.round(Number(n) || 0)}%`

function SummaryTiles({ overall, term, streak, best, finished }) {
  return (
    <section className="zs-prog-tiles" aria-label="Summary">
      <div className="zs-prog-tile is-orange">
        <div className="zs-prog-tile-k">Overall</div>
        <div className="zs-prog-tile-v">{overall == null ? '—' : `${overall}%`}</div>
        <div className="zs-prog-tile-s">
          {overall == null
            ? 'Fills in as you finish topics'
            : `of the ${term ? `${term} ` : ''}topics ready now`}
        </div>
      </div>
      <div className="zs-prog-tile is-amber">
        <div className="zs-prog-tile-k">Study streak</div>
        <div className="zs-prog-tile-v">{streak == null ? '—' : `${streak} ${streak === 1 ? 'day' : 'days'}`}</div>
        {best > 0 && <div className="zs-prog-tile-s">Best: {best} {best === 1 ? 'day' : 'days'}</div>}
      </div>
      <div className="zs-prog-tile is-green">
        <div className="zs-prog-tile-k">Finished this week</div>
        <div className="zs-prog-tile-v">{finished == null ? '—' : finished}</div>
        <div className="zs-prog-tile-s">quizzes, notes, papers, games and more</div>
      </div>
    </section>
  )
}

function SubjectsCard({ subjects, term, openTerm }) {
  const navigate = useNavigate()
  return (
    <section className="zs-prog-card zs-prog-subjects" aria-labelledby="zs-prog-subjects-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-subjects-title" className="zs-prog-title">My subjects</h2>
        <span className="zs-prog-cap">Tap a subject to see its topics</span>
      </div>
      {subjects.length === 0 ? (
        <EmptyState icon="learn">Your subjects will appear here once your grade is set.</EmptyState>
      ) : (
        <ul className="zs-prog-subject-grid">
          {orderSubjectsForHome(subjects).map((s) => {
            const { line, status } = subjectRowParts({ term, summary: s })
            const counted = !status && s.percent != null && Number(s.total) > 0
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className="zs-prog-subject lhx-press"
                  // No term when its notes are all in another one: the subject
                  // page then opens a term that has notes, as from Home.
                  onClick={() => navigate(openTerm && s.state !== 'notes-elsewhere' ? `/subjects/${s.id}?term=${openTerm}` : `/subjects/${s.id}`)}
                >
                  <span className="zs-prog-subject-ic" aria-hidden="true">
                    <LearnerIcon name={subjectIconName(s.id)} size={20} />
                  </span>
                  <span className="zs-prog-subject-txt">
                    <span className="zs-prog-subject-name">{s.label}</span>
                    <span className="zs-prog-subject-line">{status || line}</span>
                    {counted && (
                      <span className="zs-prog-bar" aria-hidden="true">
                        <i style={{ width: `${Math.max(0, Math.min(100, s.percent))}%` }} />
                      </span>
                    )}
                  </span>
                  <span className="zs-prog-subject-pct">{counted ? `${s.percent}%` : ''}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ScoresCard({ scoreMarks }) {
  const [mode, setMode] = useState('quiz')
  const quiz = mode === 'quiz'
  const bars = useMemo(() => weeklyScoreAverages(scoreMarks, mode), [scoreMarks, mode])
  const note = scoreNote(bars, mode)
  const summary = bars
    .map((b) => `${b.label}: ${b.avg == null ? 'none' : `${b.avg}%`}`)
    .join(', ')
  return (
    <section className="zs-prog-card zs-prog-scores" aria-labelledby="zs-prog-scores-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-scores-title" className="zs-prog-title">My scores</h2>
        <div className="zs-prog-toggle" role="group" aria-label="Which scores">
          <button type="button" aria-pressed={quiz} onClick={() => setMode('quiz')}>Quizzes</button>
          <button type="button" aria-pressed={!quiz} onClick={() => setMode('paper')}>Past papers</button>
        </div>
      </div>
      <p className="zs-prog-cap">Average score each week. {note}</p>
      <ol
        className={`zs-prog-chart${quiz ? '' : ' is-paper'}`}
        aria-label={`${quiz ? 'Quiz' : 'Past paper'} average score each week for the last 6 weeks. ${summary}.`}
      >
        {bars.map((b, i) => {
          const now = i === bars.length - 1
          return (
            <li key={b.start} className={`zs-prog-col${now ? ' is-now' : ''}`} aria-hidden="true">
              <span className="zs-prog-col-v">{b.avg == null ? '–' : `${b.avg}%`}</span>
              <span className="zs-prog-col-track">
                {b.avg != null && <i style={{ height: `${Math.max(4, b.avg)}%` }} />}
              </span>
              <span className="zs-prog-col-l">{now ? 'This week' : b.label}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function WeekCard({ week, studiedDays, parentMessage }) {
  return (
    <section className="zs-prog-card zs-prog-week" aria-labelledby="zs-prog-week-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-week-title" className="zs-prog-title">This week</h2>
      </div>
      <p className="zs-prog-cap">
        {studiedDays == null
          ? 'We could not load all of this week, so some things may be missing.'
          : `Studied ${studiedDays} of 7 days · number = things finished`}
      </p>
      <ol className="zs-prog-days">
        {week.map((d) => {
          const cls = d.future ? ' is-future' : d.isToday ? ' is-today' : d.count > 0 ? ' is-done' : ''
          const said = d.future
            ? `${d.label}, still to come`
            : `${d.isToday ? 'Today' : d.label}, ${d.count} finished`
          return (
            <li key={d.key} className={`zs-prog-day${cls}`} aria-label={said}>
              <span className="zs-prog-day-l" aria-hidden="true">{d.isToday ? 'Today' : d.label}</span>
              <span className="zs-prog-day-n" aria-hidden="true">{d.future ? '·' : d.count}</span>
            </li>
          )
        })}
      </ol>
      {/* No message about a week we could not read. */}
      {parentMessage && (
        <div className="zs-prog-share">
          <ShareWithParent message={parentMessage} label="Send this week to my parent" className="lhx-btn lhx-btn-second" />
        </div>
      )}
    </section>
  )
}

function TopicsCard({ weakTopics, unlocked }) {
  const rows = weakTopics.slice(0, 3)
  return (
    <section className="zs-prog-card zs-prog-weak" aria-labelledby="zs-prog-weak-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-weak-title" className="zs-prog-title">Topics to work on</h2>
      </div>
      {rows.length === 0 ? (
        <p className="zs-prog-empty">
          Nothing flagged yet. Finish a few quizzes and the topics worth revising will show up here.
        </p>
      ) : (
        <>
          <p className="zs-prog-cap">Your lowest quiz scores. A little practice here helps most.</p>
          <ul className="zs-prog-topics">
            {rows.map((t, i) => {
              const dest = practiceDestination(t, { unlocked })
              return (
                <li key={`${t.subject}|${t.topic}`}>
                  <Link
                    to={dest.path}
                    className="zs-prog-topic is-link"
                    aria-label={`${dest.action}: ${[topicName(t), t.subjectLabel, pct(t.percent)].filter(Boolean).join(', ')}`}
                  >
                    <span className="zs-prog-topic-txt">
                      <span className="zs-prog-topic-name">{topicName(t)}</span>
                      <span className="zs-prog-topic-sub">{t.subjectLabel}</span>
                    </span>
                    <span className="zs-prog-topic-pct is-low">{pct(t.percent)}</span>
                    <span className={`lhx-btn lhx-btn-sm ${i === 0 ? 'lhx-btn-primary' : 'lhx-btn-second'}`}>{dest.action}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <Link to="/study-plan" className="lhx-btn lhx-btn-sm lhx-btn-quiet">See my study plan <ChevronRight size={16} aria-hidden="true" /></Link>
        </>
      )}
    </section>
  )
}

function StrongCard({ strongTopics }) {
  return (
    <section className="zs-prog-card zs-prog-strong" aria-labelledby="zs-prog-strong-title">
      <div className="zs-prog-head">
        <h2 id="zs-prog-strong-title" className="zs-prog-title">You’re strong in</h2>
      </div>
      {strongTopics.length === 0 ? (
        <p className="zs-prog-empty">Score 80% or more on a topic and it shows here.</p>
      ) : (
        <>
          <p className="zs-prog-cap">Your best quiz scores. Practise now and then to keep them.</p>
          <ul className="zs-prog-topics">
            {strongTopics.map((t) => (
              <li key={`${t.subject}|${t.topic}`} className="zs-prog-topic">
                <span className="zs-prog-topic-txt">
                  <span className="zs-prog-topic-name">{t.topic}</span>
                  <span className="zs-prog-topic-sub">{t.subjectLabel}</span>
                </span>
                <span className="zs-prog-topic-pct is-high">{pct(t.percent)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** One card in place of four empty ones, with the two things that fill them. */
function StartCard() {
  return (
    <section className="zs-prog-card">
      <EmptyState
        pose="waving"
        title="Your progress starts here"
        action={(
          <>
            <Link to="/take-quiz" className="lhx-btn lhx-btn-primary">Take a quiz</Link>
            <Link to="/notes" className="lhx-btn lhx-btn-second">Read a note</Link>
          </>
        )}
      >
        Finish one quiz or one note and it shows up on this page.
      </EmptyState>
    </section>
  )
}

export default function MyProgressPage() {
  const { loading, error, data, grade, learner, refresh } = useLearnerDashboard({ extras: true })

  const subjects = useMemo(() => data?.subjects || [], [data?.subjects])
  const progress = data?.progress || null
  const week = useMemo(() => finishedThisWeek(progress?.finishedMarks || []), [progress?.finishedMarks])
  const scoreMarks = progress?.scoreMarks || []
  const weakTopics = data?.weakTopics || []
  const strongTopics = progress?.strongTopics || []
  const termNumber = data?.activeTerm?.term || null
  const termText = termNumber ? termLabelShort(data?.calendar, termNumber) : ''
  // My subjects and Overall count the term about to open during the holiday,
  // as Home's do (useLearnerDashboard); the rest of the page keeps the term
  // that just closed.
  const subjectsTerm = data?.subjectsTerm || termNumber
  const openTerm = subjectsTerm && subjectsTerm !== termNumber ? subjectsTerm : null
  const overall = overallPercent(subjects)
  // The page loaded, but the learner's results could not be read: say so rather
  // than "no scores yet", and count nothing that would be short of the truth.
  const scoresFailed = progress?.scoresFailed === true
  const finished = scoresFailed ? null : week.reduce((n, d) => n + d.count, 0)
  const unlocked = useMemo(() => hasPremiumAccess(learner), [learner])
  // Null when the week could not be read, never 0.
  const started = useMemo(() => hasFinishedSomething(data), [data])
  const studiedDays = scoresFailed ? null : data?.studyDaysThisWeek ?? null
  const parentMessage = studiedDays == null ? null : buildWeekMessage({ daysPlayed: studiedDays, weakTopics })
  const sub = [grade ? `Grade ${grade}` : null, termText || null].filter(Boolean).join(' · ')

  return (
    <div className="lhx-prog zs-prog">
      <SeoHelmet title="My progress" path="/progress" noIndex />
      <LearnerPageTop title="My progress" sub={sub} />

      {error ? (
        <div className="lhx-card"><ErrorState onRetry={refresh}>We couldn’t load your progress.</ErrorState></div>
      ) : loading ? (
        <LearnerLoading shape="cards" label="Loading your progress…" onRetry={refresh} />
      ) : (
        <>
          <SummaryTiles
            overall={overall}
            term={openTerm ? `Term ${openTerm}` : termText}
            streak={data?.streak == null ? null : Number(data.streak) || 0}
            best={Math.max(Number(progress?.bestStreak) || 0, Number(data?.streak) || 0)}
            finished={finished}
          />
          {!started && <StartCard />}
          <div className={`zs-prog-cols${started ? '' : ' is-new'}`}>
            <div className="zs-prog-main">
              <MyGoalsCard grade={grade} topicScores={progress?.topicScores || []} scoresFailed={scoresFailed} />
              <SubjectsCard subjects={subjects} term={subjectsTerm} openTerm={openTerm} />
              {scoresFailed ? (
                <div className="zs-prog-card"><ErrorState onRetry={refresh}>We couldn’t load your scores.</ErrorState></div>
              ) : started && <ScoresCard scoreMarks={scoreMarks} />}
            </div>
            {started && (
              <div className="zs-prog-side">
                <WeekCard week={week} studiedDays={studiedDays} parentMessage={parentMessage} />
                {!scoresFailed && <TopicsCard weakTopics={weakTopics} unlocked={unlocked} />}
                {!scoresFailed && <StrongCard strongTopics={strongTopics} />}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
