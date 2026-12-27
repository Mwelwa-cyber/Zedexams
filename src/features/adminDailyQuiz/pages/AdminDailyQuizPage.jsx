/**
 * AdminDailyQuizPage — `/admin/daily-quiz`.
 *
 *   Today            the five questions with the right answer marked, how many
 *                    have played, and Remove for a wrong one
 *   Tomorrow         the same view for tomorrow
 *   Questions left   how many days the questions last
 *   Details          (folded) how the five were picked, topic quizzes, history
 *
 * Not a question editor: that is the Question Bank. A question cannot be
 * swapped here, only removed, and the server refuses a change to a day anybody
 * has played. "How the questions were picked" re-runs the SELECTOR and writes
 * nothing: a view of a decision already made must not be able to change it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { useToast } from '../../../shared/components/Toast'
import {
  buildNotice, dayName, describeFixing, eventSentence, formatRelaxed, formatSkipped, playedLine,
  removeConfirmCopy, removedNotice, runStatusChip, runwayLine, skippedBankCount, stepLabel, timeOf,
} from '../lib/adminDailyQuizCore'
// A bank stem may be a plain string, legacy HTML, or a *stringified* Tiptap doc.
// These lists are flattened to text by the one extractor that knows all three
// shapes; the stored value printed the raw `{"type":"doc",...}` here.
import RichContent, { optionPlainText } from '../../../editor/RichContent'
import '../adminDailyQuiz.css'

const fns = getFunctions(app, 'us-central1')
const overviewCall = httpsCallable(fns, 'adminDailyQuizOverview')
const funnelCall = httpsCallable(fns, 'adminDailyQuizFunnel')
const runNowCall = httpsCallable(fns, 'adminRunDailyQuizNow')
const voidCall = httpsCallable(fns, 'adminVoidDailyQuizQuestion')
const topicRebuildCall = httpsCallable(fns, 'adminRebuildTopicQuizIndex', { timeout: 300_000 })

const TABS = [
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['left', 'Questions left'],
]

export default function AdminDailyQuizPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'today'
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState('')
  const [removing, setRemoving] = useState(null) // { day, grade, date, questionId, text }

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const res = await overviewCall()
      setData(res?.data || null)
    } catch (err) {
      console.error('daily quiz page load failed', err)
      setFailed(true)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // The nightly run makes a day only once it has begun, so checking tomorrow's
  // five early means making them here. The pick depends only on the grade and
  // the date, and tonight's run then leaves what is already there as it is.
  const make = async (day) => {
    setBusy('make')
    try {
      const res = await runNowCall(day === 'tomorrow' ? { date: data?.tomorrow } : {})
      const notice = buildNotice(res?.data?.results, day)
      if (notice.ok) toast.success(notice.text)
      else toast.error(notice.text)
      await load()
    } catch (err) {
      console.error('daily quiz build failed', err)
      toast.error('The quiz was not made. Check your internet and try again.')
    } finally {
      setBusy('')
    }
  }

  const remove = async ({ grade, date, questionId }) => {
    setBusy('remove')
    try {
      const res = await voidCall({ grade, date, questionId })
      const notice = removedNotice(res?.data)
      if (notice.ok) toast.success(notice.text)
      else toast.error(notice.text)
      await load()
    } catch (err) {
      console.error('daily quiz removal failed', err)
      toast.error('We could not tell if the question was removed. Check your internet, then look at it again.')
      await load()
    } finally {
      setBusy('')
      setRemoving(null)
    }
  }

  const askRemove = (day, row, question) => setRemoving({
    day, grade: row.grade, date: row.date, questionId: question.id, text: optionPlainText(question.text),
  })
  const copy = removing ? removeConfirmCopy(removing) : null

  return (
    <div className="adq">
      <SeoHelmet title="Daily quiz · Admin" noIndex />
      <h1 className="adq-h1">Daily quiz</h1>
      <p className="adq-sub">Five questions a day for each grade, made automatically just after midnight.</p>

      {failed && (
        <ContentLoadError
          className="mb-3"
          title={data ? 'This page may be out of date' : 'The daily quiz did not load'}
          message="Check your internet and try again."
          onRetry={load}
        />
      )}
      {!data && !failed && <p className="adq-prose">Loading the daily quiz…</p>}

      {data && (
        <>
          <div className="adq-tabs" role="tablist">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`adq-tab${tab === key ? ' is-on' : ''}`}
                onClick={() => setParams(key === 'today' ? {} : { tab: key }, { replace: true })}
              >
                {label}
              </button>
            ))}
          </div>

          {tab !== 'left' && (
            <DayTab
              key={tab}
              day={tab}
              rows={(tab === 'today' ? data.today : data.preview) || []}
              busy={busy}
              onMake={() => make(tab)}
              onRemove={askRemove}
              onRecredit={(row, q) => remove({ grade: row.grade, date: row.date, questionId: q.id })}
            />
          )}
          {tab === 'left' && <LeftTab rows={data.health || []} />}

          <Details data={data} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title={copy?.title || ''}
        confirmLabel="Remove the question"
        cancelLabel="Keep it"
        variant="danger"
        loading={busy === 'remove'}
        onCancel={() => setRemoving(null)}
        onConfirm={() => remove(removing)}
        message={copy && (
          <div className="space-y-2">
            <p><strong className="theme-text">{copy.question}</strong></p>
            <p>{copy.body}</p>
          </div>
        )}
      />
    </div>
  )
}

/** One day: every grade's five, with the right answer marked. */
function DayTab({ day, rows, busy, onMake, onRemove, onRecredit }) {
  const missing = rows.some((row) => !row.exists)
  return (
    <>
      {rows.map((row) => {
        const chip = runStatusChip(row)
        return (
          <section key={row.docId} className="adq-card">
            <div className="adq-head">
              <h2 className="adq-h2">Grade {row.grade} · {dayName(row.date, { weekday: true })}</h2>
              <span className={`adq-chip is-${chip.tone}`}>{chip.label}</span>
            </div>
            {!row.exists ? (
              <p className="adq-prose">
                {day === 'tomorrow'
                  ? 'It is made just after midnight. You can make it now to check the questions.'
                  : 'The first learner to open the daily quiz makes it. You can also make it now.'}
              </p>
            ) : row.status === 'thin' ? (
              <p className="adq-prose">
                There are not enough questions for this day. Learners get a practice set, which does not count for the leaderboard.
              </p>
            ) : (
              <>
                <p className="adq-prose">{playedLine(row.played)}</p>
                {(row.questions || []).map((q, i) => (
                  <Question
                    key={q.id}
                    number={i + 1}
                    question={q}
                    removed={(row.voidedQuestionIds || []).includes(q.id)}
                    busy={busy !== ''}
                    onRemove={() => onRemove(day, row, q)}
                    onRecredit={() => onRecredit(row, q)}
                  />
                ))}
                {row.questions?.length > 0 && <p className="adq-prose adq-foot">{describeFixing(day)}</p>}
              </>
            )}
          </section>
        )
      })}

      {missing && (
        <button type="button" className="adq-btn adq-btn-primary" onClick={onMake} disabled={busy !== ''}>
          {busy === 'make' ? 'Making it…' : day === 'tomorrow' ? 'Make tomorrow’s quiz now' : 'Make today’s quiz now'}
        </button>
      )}
    </>
  )
}

function Question({ number, question: q, removed, busy, onRemove, onRecredit }) {
  const options = q.options || []
  // Absent (an older server answer) is not the same as "no option is right".
  const keyKnown = 'correctIndex' in q
  return (
    <article className={`adq-q${removed ? ' is-removed' : ''}`} aria-label={`Question ${number}`}>
      {/* A stem can be stored as HTML with a table in it, so it is drawn, not
          printed. A div: rendered paragraphs and tables cannot sit in a <p>. */}
      <div className="adq-q-text">
        <b>{number}.</b> <RichContent value={q.text} />
      </div>
      <p className="adq-prose">
        {q.subject}{q.source ? ` · from the ${q.source}` : ''}
      </p>
      <ul className="adq-options">
        {options.map((option, i) => {
          const right = keyKnown && q.correctIndex === i
          return (
            <li key={i} className={right ? 'is-right' : ''}>
              <b>{String.fromCharCode(65 + i)}</b>
              <span>{optionPlainText(option)}</span>
              {right && <em>Right answer</em>}
            </li>
          )
        })}
      </ul>
      {keyKnown && q.correctIndex == null && options.length > 0 && !removed && (
        <p className="adq-warn">No right answer is saved for this question. Remove it.</p>
      )}
      {removed ? (
        <div className="adq-removed">
          <span>Removed. Everyone gets its 10 points.</span>
          {/* Safe to press again: it only pays learners who were missed. */}
          <button type="button" className="adq-btn adq-btn-ghost adq-btn-sm" disabled={busy} onClick={onRecredit}>
            Give the points again
          </button>
        </div>
      ) : (
        <button type="button" className="adq-btn adq-btn-ghost adq-btn-sm" disabled={busy} onClick={onRemove}>
          Remove this question
        </button>
      )}
    </article>
  )
}

function LeftTab({ rows }) {
  return (
    <div className="adq-card">
      {rows.map((r) => (
        <div key={r.grade} style={{ marginBottom: 14 }}>
          <h2 className="adq-h2">Grade {r.grade}</h2>
          {/* A failed count is said to be one, never shown as zero. */}
          <p className="adq-prose">{runwayLine(r)}</p>
          {r.eligible != null && (
            <div className="adq-bar">
              <i
                className={r.level === 'critical' ? 'is-critical' : r.level === 'warn' ? 'is-warn' : ''}
                style={{ width: `${Math.min(100, r.runwayDays ?? 0)}%` }}
              />
            </div>
          )}
        </div>
      ))}
      <p className="adq-prose">
        The daily quiz uses five questions a day. When less than 30 days are left, the team gets an
        email. If they run out, learners get a practice set that does not count for the leaderboard.
        Approve more questions in the Question Bank to add days.
      </p>
    </div>
  )
}

/** Everything an ordinary day does not need, folded away and loaded when opened. */
function Details({ data }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="adq-details" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Details</summary>
      {open && (
        <>
          <PickCard grades={data.grades || []} date={data.date} />
          <TopicQuizCard />
          <HistoryCard events={data.events || []} />
        </>
      )}
    </details>
  )
}

function PickCard({ grades, date }) {
  const [grade, setGrade] = useState(grades[0] || '7')
  const [funnel, setFunnel] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setFailed(false)
    // Clear first: a failed load used to leave the PREVIOUS grade's answer on
    // screen under the newly chosen grade.
    setFunnel(null)
    funnelCall({ grade, date })
      .then((res) => { if (!cancelled) setFunnel(res?.data || {}) })
      .catch((err) => { if (!cancelled) { console.error('daily quiz pick failed to load', err); setFailed(true) } })
    return () => { cancelled = true }
  }, [grade, date, attempt])

  const skipped = skippedBankCount(funnel?.sources?.bankSkipped)
  return (
    <section className="adq-card">
      <h2 className="adq-h2">How today’s questions were picked</h2>
      {grades.length > 1 && (
        <label className="adq-prose">
          Grade{' '}
          <select value={grade} onChange={(e) => setGrade(e.target.value)} className="adq-select">
            {grades.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
      )}
      {!funnel && !failed && <p className="adq-prose">Loading…</p>}
      {failed && (
        <p className="adq-prose" role="alert">
          This did not load.{' '}
          <button type="button" className="adq-btn adq-btn-ghost adq-btn-sm" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </p>
      )}
      {funnel && (
        <>
          {(funnel.steps || []).map((s) => (
            <div key={s.key} className="adq-row">
              <span>{stepLabel(s)}</span>
              <b className="adq-count">{s.key === 'mix' ? '2, 2 and 1' : s.count}</b>
            </div>
          ))}
          {funnel.sources && (
            <p className="adq-prose adq-foot">
              {funnel.sources.bank} from the Question Bank and {funnel.sources.pastPapers} from past papers.
              {funnel.sources.pastPaperError && ' Past papers could not be read just now, so only the Question Bank was used.'}
              {skipped > 0 && ` ${skipped} were left out because the quiz cannot show them (${formatSkipped(funnel.sources.bankSkipped)}).`}
            </p>
          )}
          <p className="adq-prose">{formatRelaxed(funnel.rulesRelaxed)}</p>
        </>
      )}
    </section>
  )
}

/**
 * Topic quizzes (/topics) are built from each past-paper question's Topic, re-read
 * every night. This rebuilds the list now; it changes no question.
 */
function TopicQuizCard() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState(null)
  const run = async () => {
    setBusy(true)
    try {
      const res = await topicRebuildCall({})
      setOut(res?.data || null)
      toast.success('The topic quizzes are up to date.')
    } catch (e) {
      console.error('topic quiz rebuild failed', e)
      toast.error('The topic quizzes were not updated. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }
  const noTopic = out?.skipped?.no_topic
  return (
    <section className="adq-card">
      <h2 className="adq-h2">Topic quizzes</h2>
      <p className="adq-prose">
        Made from past-paper questions that have a topic. A topic needs five questions to appear.
        The list is updated every night, or now with this button.
      </p>
      <button type="button" className="adq-btn adq-btn-ghost" onClick={run} disabled={busy}>
        {busy ? 'Updating…' : 'Update the topic quizzes now'}
      </button>
      {out && (
        <p className="adq-prose adq-foot" role="status">
          {out.topics} topics from {out.papers} papers.
          {noTopic ? ` ${noTopic} questions have no topic yet.` : ''}
        </p>
      )}
    </section>
  )
}

function HistoryCard({ events }) {
  return (
    <section className="adq-card">
      <h2 className="adq-h2">What happened lately</h2>
      {events.length === 0 && <p className="adq-prose">Nothing recorded yet.</p>}
      {events.map((e) => (
        <p key={e.id} className="adq-event">
          <time dateTime={e.at || undefined}>{timeOf(e.at) || 'No time'}</time>
          <span>{eventSentence(e)}</span>
        </p>
      ))}
    </section>
  )
}
