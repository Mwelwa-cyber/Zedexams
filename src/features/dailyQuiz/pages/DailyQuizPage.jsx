/**
 * DailyQuizPage — the five-a-day runner at `/daily`.
 *
 * One page, three states (intro → question/feedback → result), because the
 * whole thing is five questions long and a route change between each would
 * cost a chunk load in the middle of a child's turn.
 *
 * ── Two things here are decisions, not styling ───────────────────────
 *
 * 1. FEEDBACK IS IMMEDIATE, AND IT IS THE SERVER'S. Tapping an option marks
 *    that one question — `answerDailyQuizQuestion` returns whether it was
 *    right and one line of why. The client never holds the answer key and so
 *    never marks anything itself; the key for a question comes back only
 *    once the learner has committed to an answer for it, which leaks
 *    nothing. Answers are final: a repeat call returns the recorded verdict
 *    rather than re-marking, so nobody can walk the options.
 *
 *    Yes, answers will circulate between friends. That is fine — the daily
 *    quiz is a social habit, not an assessment, and nothing here feeds a
 *    report card.
 *
 * 2. THERE IS NO COUNTDOWN. Elapsed time is measured and sent, but only as
 *    the leaderboard's tie-break between learners on equal points. The child
 *    never sees a clock — the games rule.
 *
 * 3. LEAVING PART-WAY IS NOT FINISHING. The server files the attempt on the
 *    first answer, so a learner who leaves after two questions already has an
 *    attempt on record. That is a quiz to RESUME (`resumePoint`), never a
 *    result to show — and the Android back button asks before it leaves.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getTodaysQuiz, answerDailyQuizQuestion, warmDailyQuizMarker } from '../services/dailyQuizService'
import { buildPips, buildResultSummary, canPlay, resumePoint } from '../lib/dailyQuizCore'
import { optionLabel } from '../../../utils/mcqChoices'
// The bank stores a question's stem, its options and its explanation in
// whatever shape the editor that authored it produced: a plain string, legacy
// HTML, or a *stringified* Tiptap doc. RichContent renders all three (and
// hydrates KaTeX); getRichPlainText reads the same three as text. Rendering the
// stored value directly is how `{"type":"doc",...}` reached a learner's screen.
//
// Which of the two a surface gets is decided by whether it is TAPPED — see the
// option list below.
import RichContent, { getRichPlainText, optionPlainText } from '../../../editor/RichContent'
import { capture } from '../../../utils/analytics'
import { recordLearning } from '../../../utils/learningDay'
import { refreshQuizWidget } from '../../../utils/quizWidgetBridge'
import ShareWithParent from '../../../shared/components/ShareWithParent'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import QuizReaction from '../../../shared/components/quizReaction/QuizReaction'
import SoundToggle from '../../../shared/components/SoundToggle'
import useSoundEffects from '../../../hooks/useSoundEffects'
import { streakCue } from '../../../utils/soundEffects'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { normalizeSubject } from '../../../config/curriculum'
import { isTopicNote } from '../../../shared/utils/notesTopics.js'
import { bareTopic, practiceQuizPath } from '../../../shared/utils/topicQuizLinks'
import { buildResultMessage } from '../../../shared/utils/parentShare'
import { useAuth } from '../../../contexts/AuthContext'
import { ReportMistakeButton } from '../../questionReports'
import '../../../shared/styles/learnerTheme.css'
import '../dailyQuiz.css'

// How old a copy of today's quiz (from Home's card) may be and still open
// this page without asking the server again. Any answer clears the copy.
const TODAYS_QUIZ_REUSE_MS = 2 * 60 * 1000

/**
 * The page around every state: the learner colours (light and Night), the
 * learner page's side space and a way back. The route sits outside the learner
 * shell on purpose, so there is no bottom menu under a question.
 */
function Frame({ onBack, children }) {
  return (
    <div className="lhx lhx-bare">
      <SeoHelmet title="Today’s Quiz" path="/daily" noIndex />
      <main className="lhx-page dq-page">
        <div className="dq">
          <div className="lhx-back-row dq-back">
            <LearnerBackButton label="Back to Home" onClick={onBack} />
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

export default function DailyQuizPage() {
  const { currentUser } = useAuth()
  const navigate = useNavigate()
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  // The quiz on screen closed at midnight and a new one took its place.
  const [newDay, setNewDay] = useState(false)

  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  // marks[i] is 1 / 0 once question i has been answered, undefined before —
  // the distinction the pips depend on.
  const [marks, setMarks] = useState([])
  const [feedback, setFeedback] = useState(null)
  const [chosen, setChosen] = useState({})
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const startedAt = useRef(null)
  // Right / wrong as the verdict lands, and the finish cheer when the quiz is
  // done. A result reopened from the server (already played today) is not a
  // finish, so it makes no sound.
  const { playRight, playWrong, playCue, playFinish, primeSounds } = useSoundEffects()
  // The finish waits for the answer's own sound rather than playing over it
  // (Web Audio schedules it, so there is no timer to clear). A full score
  // leads the cheer with Level up.
  const finishSoon = (res) => {
    const total = Number(res?.total) || 0
    const pct = total > 0 ? (Number(res?.correct) / total) * 100 : 0
    playFinish(pct, 0.7)
  }

  const show = useCallback((data) => {
    setPayload(data)
    // A ranked quiz still to play is marked on the server one tap at a
    // time. Wake the marker now, while the intro is being read, so the
    // first "Marking…" is not also a cold start.
    if (data?.ranked && (!data.alreadyPlayed || resumePoint(data))) warmDailyQuizMarker()
    // A learner who already played lands straight on their result rather
    // than on an intro offering a run that would be refused.
    // A half-finished attempt is not a result: it resumes instead.
    if (data?.alreadyPlayed && data.result && !resumePoint(data)) setResult(data.result)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      // Home's card has usually just loaded these same five questions; the
      // page opens on that copy rather than waiting for the server again.
      show(await getTodaysQuiz({ maxAgeMs: TODAYS_QUIZ_REUSE_MS }))
    } catch (err) {
      console.error('daily quiz load failed', err)
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [show])

  useEffect(() => { load() }, [load])
  useEffect(() => { capture('daily_quiz_opened') }, [])

  const questions = useMemo(() => payload?.questions || [], [payload])
  const summary = useMemo(() => buildResultSummary(result), [result])
  const resume = useMemo(() => resumePoint(payload), [payload])

  // Android back in the middle of the five asks first. Nothing is lost by
  // leaving a ranked quiz — the answers given are already on the server —
  // so the question is only whether the learner meant to go.
  const [showLeave, setShowLeave] = useState(false)
  const goHome = useGoUp('/dashboard')
  useBackHandler(started && !result, () => { setShowLeave(true) })

  const begin = () => {
    startedAt.current = Date.now()
    setStarted(true)
    // Pick up where the learner left off: the answers already given are
    // final on the server, so they are restored rather than asked again.
    setIndex(resume ? resume.index : 0)
    setMarks(resume ? resume.marks : [])
    setChosen(resume ? resume.chosen : {})
    setFeedback(null)
    capture('daily_quiz_started', { ranked: Boolean(payload?.ranked), resumed: Boolean(resume) })
  }

  /** After a refused answer: if the day has changed, show the new day's quiz. */
  const openNewDaysQuiz = async (err) => {
    if (!/invalid-argument|failed-precondition/.test(String(err?.code || ''))) return false
    try {
      const fresh = await getTodaysQuiz()
      if (!fresh?.date || fresh.date === payload?.date) return false
      setStarted(false)
      setNewDay(true)
      show(fresh)
      return true
    } catch {
      return false
    }
  }

  const choose = async (question, optionIndex) => {
    // One answer per question, and it is final — the same contract the
    // server enforces. Re-answering would let a learner walk the options.
    if (feedback || busy) return
    // Start the audio inside this tap: the verdict arrives after an await,
    // which on iPhone is too late to start it.
    primeSounds()
    setError(null)
    setChosen((prev) => ({ ...prev, [question.id]: optionIndex }))

    // A practice set is never scored server-side (the server refuses), so
    // it advances with no verdict rather than surfacing an error to a child
    // who did nothing wrong.
    if (!payload?.ranked) {
      setFeedback({ practice: true })
      // Not marked, so only a tap to say the answer was taken.
      playCue('tap')
      return
    }

    setBusy(true)
    try {
      const res = await answerDailyQuizQuestion({
        questionId: question.id,
        chosen: optionIndex,
        elapsedMs: startedAt.current ? Date.now() - startedAt.current : 0,
      })
      setFeedback(res)
      // The home screen "Question of the day" widget shows the same quiz:
      // let it catch up with this answer (a no-op without the widget).
      refreshQuizWidget()
      // An answer sent again after a lost reply comes back with the one on
      // record, which may not be the option tapped this time.
      if (Number.isInteger(res?.chosen)) setChosen((prev) => ({ ...prev, [question.id]: res.chosen }))
      if (!res?.voided) {
        if (res?.correct) {
          playRight()
          // Sparkle on 3 right in a row, counted back from this answer.
          let run = 1
          for (let i = index - 1; i >= 0 && marks[i] === 1; i -= 1) run += 1
          const sparkle = streakCue(run)
          if (sparkle) playCue(sparkle, 0.45)
        } else {
          playWrong()
        }
      }
      setMarks((prev) => {
        const next = [...prev]
        next[index] = res?.correct ? 1 : 0
        return next
      })
      if (res?.result) {
        // The last answer finalises the attempt, so the result arrives with
        // it — there is no separate submit to lose. It also comes with an
        // answer sent again after the first reply was lost.
        setResult(res.result)
        finishSoon(res.result)
        // Finishing today's quiz counts today towards the streak and earns XP.
        recordLearning({
          kind: 'daily_quiz',
          percentage: Number(res.result.total) > 0
            ? (Number(res.result.correct) / Number(res.result.total)) * 100
            : null,
        })
        capture('daily_quiz_submitted', {
          points: res.result.points ?? 0,
          ranked: Boolean(res.result.ranked),
        })
      }
    } catch (err) {
      console.error('daily quiz answer failed', err)
      // Let the learner retry this one question rather than losing the run.
      setChosen((prev) => {
        const next = { ...prev }
        delete next[question.id]
        return next
      })
      // Refused rather than lost: past midnight this question belongs to a
      // quiz that has closed, and tapping again would be refused for ever.
      if (await openNewDaysQuiz(err)) return
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const advance = () => {
    playCue('ding')
    setFeedback(null)
    if (index < questions.length - 1) setIndex((i) => i + 1)
  }

  if (loading) {
    return <Frame onBack={goHome}><div className="dq-card" role="status">Loading today’s quiz…</div></Frame>
  }

  if (result && summary) {
    return <ResultView summary={summary} result={result} questions={questions} goHome={goHome} navigate={navigate} />
  }

  // An honest failure, with a way out. Never "no quiz today".
  if (error && !started) {
    return (
      <Frame onBack={goHome}>
        <div className="dq-card">
          <h1 className="dq-kicker">Today’s Quiz</h1>
          <p style={{ margin: '0 0 4px', fontWeight: 800 }}>We couldn’t load it just now.</p>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--lhx-muted)' }}>
            Check your connection and try again.
          </p>
          <button type="button" className="dq-btn dq-btn-indigo" onClick={load}>Try again</button>
        </div>
      </Frame>
    )
  }

  if (!started) return <IntroView payload={payload} resume={resume} newDay={newDay} onStart={begin} goHome={goHome} navigate={navigate} />

  const q = questions[index]
  const picked = chosen[q.id]
  const answered = picked !== undefined
  const isLast = index === questions.length - 1

  return (
    <Frame onBack={() => setShowLeave(true)}>
      <h1 className="sr-only">Today’s Quiz</h1>
      <div className="dq-pips" aria-hidden="true">
        {buildPips(questions.length, marks, index).map((state, i) => (
          <span key={i} className={`dq-pip is-${state}`} />
        ))}
      </div>

      <div className="dq-card">
        <div className="dq-qhead">
          <span className="dq-subject">{q.subject}</span>
          <span className="dq-qnum">Question {index + 1} of {questions.length}</span>
          <SoundToggle className="dq-sound" />
          {/* A past-paper question's id is `pp~{quizId}~{questionId}`; any
              other id is a question-bank question. */}
          <ReportMistakeButton
            uid={currentUser?.uid}
            surface="daily_quiz"
            question={q}
            questionNumber={index + 1}
            chosenIndex={Number.isInteger(picked) ? picked : null}
            context="Today's quiz"
            bank={!String(q.id || '').startsWith('pp~')}
          />
        </div>
        {/* Where a past-paper question came from — "From the 2019 past paper".
            A bank question has no source and shows nothing here. */}
        {q.source && <div className="dq-source">From the {q.source}</div>}
        <div className="dq-stem">
          <RichContent value={q.text} fallback={<span />} />
        </div>

        <div className="dq-opts" role="group" aria-label={`Question ${index + 1} options`}>
          {q.options.map((opt, i) => (
            <button
              key={i}
              type="button"
              className={`dq-opt${optionClass(feedback, picked, i)}`}
              disabled={answered || busy}
              onClick={() => choose(q, i)}
            >
              <span className="dq-opt-letter">{optionLabel(i)}</span>
              {/* An option is FLATTENED rather than rendered, and that is about
                  the tap and not about the text. RichContent paints plain text
                  first and replaces its own element once the renderer has
                  loaded — a swap that is invisible on a page but not under a
                  finger, because the node being tapped is gone by the time the
                  tap lands. A stem can afford that; a button cannot. What is
                  given up is a stacked fraction inside a four-option list; the
                  extractor still reads maths leaves as "1/32". optionPlainText
                  also reads an option stored as HTML, which getRichPlainText
                  would print with its tags on. */}
              <span className="dq-opt-text">{optionPlainText(opt)}</span>
            </button>
          ))}
        </div>

        {error && started && !feedback && (
          <div className="dq-fb is-wrong" role="alert">
            <div className="dq-fb-title">That answer didn’t send</div>
            Check your connection, then tap your answer again.
          </div>
        )}
        {feedback && !feedback.practice && (
          <div className={`dq-fb ${feedback.correct ? 'is-correct' : 'is-wrong'}`} role="status">
            {!feedback.voided && (
              <div className="dq-fb-char">
                <QuizReaction pose={feedback.correct ? 'celebrate' : 'oops'} seed={index} />
              </div>
            )}
            <div className="dq-fb-title">
              {feedback.voided
                ? 'This question was removed'
                : feedback.correct ? 'Correct · +10 points' : 'Not this time'}
            </div>
            {feedback.voided
              ? 'Everyone gets the points for it.'
              : hasRichText(feedback.explanation)
                ? <RichContent value={feedback.explanation} fallback={<span />} />
                : feedback.correct ? 'Nicely done.' : 'Have another look at this one later.'}
          </div>
        )}
        {feedback?.practice && (
          <div className="dq-fb is-correct" role="status">
            <div className="dq-fb-title">Answer saved</div>
            Practice questions aren’t marked — they don’t count towards the board.
          </div>
        )}
      </div>

      {feedback && !isLast && (
        <button type="button" className="dq-btn dq-btn-primary" onClick={advance}>
          Next question
        </button>
      )}
      {feedback && isLast && !result && (
        <button
          type="button"
          className="dq-btn dq-btn-primary"
          onClick={() => {
            recordLearning({ kind: 'daily_quiz' })
            // A ranked quiz was marked on the server: its result is read back,
            // never made up here as a practice one.
            if (payload?.ranked) { setStarted(false); load(); return }
            setResult(localPracticeResult(questions, chosen))
            // A practice set is not marked, so it is never a "full score".
            playFinish(0)
          }}
        >
          See your result
        </button>
      )}
      {busy && <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--lhx-muted)' }}>Marking…</p>}

      <ConfirmDialog
        open={showLeave}
        variant="primary"
        title="Leave today’s quiz?"
        message={payload?.ranked
          ? 'Your answers so far are kept. You can finish the other questions any time today.'
          : 'Practice answers are not saved, so you would start again.'}
        confirmLabel="Leave"
        cancelLabel="Keep going"
        onConfirm={() => { setShowLeave(false); goHome() }}
        onCancel={() => setShowLeave(false)}
      />
    </Frame>
  )
}

/**
 * Does this stored value carry anything a learner would actually read?
 *
 * `Boolean(explanation)` is not that question. A bank row can hold an EMPTY
 * Tiptap doc — `{"type":"doc","content":[]}` — which is a truthy forty-character
 * string that renders to nothing, so using truthiness as the test puts a blank
 * where the encouraging line meant to stand in for it should be.
 */
function hasRichText(value) {
  return getRichPlainText(value).trim().length > 0
}

/**
 * Which options light up once the answer lands. The correct one is always
 * shown — a wrong answer with no right answer beside it teaches nothing.
 */
function optionClass(feedback, picked, i) {
  if (!feedback || feedback.practice) return picked === i ? ' is-correct' : ''
  if (feedback.correctAnswer != null && Number(feedback.correctAnswer) === i) return ' is-correct'
  if (picked === i) return ' is-wrong'
  return ''
}

/** The intro card — the mockup's hero. */
function IntroView({ payload, resume, newDay, onStart, goHome, navigate }) {
  const total = payload?.questions?.length || 0
  const playable = canPlay(payload)

  return (
    <Frame onBack={goHome}>
      {newDay && (
        <div className="dq-practice-note" role="status">
          It’s past midnight, so yesterday’s quiz has closed. Here is today’s.
        </div>
      )}
      {!payload?.ranked && total > 0 && (
        <div className="dq-practice-note">
          No ranked quiz today — we don’t have enough new questions for your grade to make a fair
          one. Here are {total} for practice instead. They don’t count towards the leaderboard.
        </div>
      )}

      <div className="dq-hero">
        <div className="dq-hero-kicker">{payload?.ranked ? 'Today’s Quiz' : 'Practice'}</div>
        <h1>{total} questions. Once a day.</h1>
        <p>
          {payload?.ranked
            ? `Every Grade ${payload.grade} learner gets these same ${total} today.`
            : 'These are just for practice — take as long as you like.'}
        </p>
        {resume && (
          <p>
            You have answered {resume.answered} of {resume.total}. Carry on from
            question {resume.index + 1}.
          </p>
        )}
      </div>

      {playable ? (
        <button type="button" className="dq-btn dq-btn-primary" onClick={onStart}>
          {resume
            ? 'Continue today’s quiz'
            : payload?.ranked ? 'Start today’s quiz' : `Practise ${total} anyway`}
        </button>
      ) : (
        // The bank has nothing at all for this grade. Say so plainly and
        // still offer somewhere real to go — never a card with no action.
        <div className="dq-card">
          <p style={{ margin: '0 0 4px', fontWeight: 800 }}>Nothing to practise yet</p>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--lhx-muted)' }}>
            We’re still writing questions for your grade. Try a quiz from the library in the
            meantime.
          </p>
          <button type="button" className="dq-btn dq-btn-indigo" onClick={() => navigate('/quizzes')}>
            Browse quizzes
          </button>
        </div>
      )}

      {payload?.ranked && (
        <button
          type="button"
          className="dq-btn dq-btn-ghost"
          onClick={() => navigate('/daily/leaderboard')}
        >
          This week’s leaderboard
        </button>
      )}
    </Frame>
  )
}

/** The result + review screen. Every number comes from the server. */
function ResultView({ summary, result, questions, goHome, navigate }) {
  const byId = new Map(questions.map((q) => [q.id, q]))

  return (
    <Frame onBack={goHome}>
      <div className="dq-card">
        <div className="dq-result">
          <div className="dq-result-emoji" aria-hidden="true">{summary.emoji}</div>
          <h1>{summary.headline}</h1>
          <p>{summary.pointsLine}</p>
          {summary.bonus && <div className="dq-badge">✨ All five · +10 bonus</div>}
          {result.rankHidden && (
            // The /child-safety promise, said warmly rather than as a refusal.
            <p style={{ marginTop: 10, fontSize: 12.5 }}>
              Your score is saved. You’ll appear on the leaderboard once your parent or guardian
              says it’s OK.
            </p>
          )}
        </div>
      </div>

      <div className="dq-card">
        <div className="dq-kicker">Your answers</div>
        {(result.perQuestion || []).map((row, i) => {
          const q = byId.get(row.questionId)
          // A bare index with no question left to resolve it against is not an
          // answer — `hasRichText` reads a number as nothing, so the line is
          // dropped rather than printed as "Answer: 1".
          const correctText = q && Number.isInteger(row.correctAnswer)
            ? q.options?.[row.correctAnswer]
            : row.correctAnswer
          return (
            <div key={row.questionId || i} className="dq-review-row">
              {/* Practice is never marked: a ❌ on every row would tell a
                  child they got everything wrong. Show what they chose. */}
              <span aria-hidden="true">{!result.ranked ? '📝' : row.voided ? '➖' : row.correct ? '✅' : '❌'}</span>
              <div>
                <b>{row.subject || q?.subject}</b>
                {row.voided ? (
                  // A voided question was removed after the fact and everyone
                  // was credited. Say that, rather than showing it as correct.
                  <div style={{ fontSize: 12.5, color: 'var(--lhx-muted)' }}>
                    This question was removed — everyone got the points.
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 13 }}>
                      <RichContent value={q?.text} fallback={<span />} />
                    </div>
                    {!result.ranked && q && Number.isInteger(row.chosen) && hasRichText(q.options?.[row.chosen]) && (
                      <div style={{ fontSize: 12.8, marginTop: 2 }}>
                        You chose: <RichContent value={q.options[row.chosen]} className="dq-answer" fallback={<span />} />
                      </div>
                    )}
                    {result.ranked && !row.correct && hasRichText(correctText) && (
                      <div style={{ fontSize: 12.8, marginTop: 2 }}>
                        {/* The bold sits on RichContent's own element rather than
                            wrapping it: a rendered rich value is a <div>, and a
                            block inside <b> is invalid nesting that breaks the
                            line onto two. */}
                        Answer: <RichContent value={correctText} className="dq-answer" fallback={<span />} />
                      </div>
                    )}
                    {hasRichText(row.explanation) && (
                      <div style={{ fontSize: 12.5, color: 'var(--lhx-muted)', marginTop: 2 }}>
                        <RichContent value={row.explanation} fallback={<span />} />
                      </div>
                    )}
                    {/* The topic is an admin's tag, so many questions have none. */}
                    {result.ranked && !row.correct && isTopicNote({ title: q?.topic }) && (
                      <Link className="dq-practise" to={practiceQuizPath({ subject: normalizeSubject(row.subject || q.subject), topic: q.topic })}>
                        Practise {bareTopic(q.topic)}
                      </Link>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Only a scored set has a result worth sending; practice has none. */}
      {summary.ranked && (
        <ShareWithParent
          message={buildResultMessage({ correct: result.credited, total: result.total })}
          className="dq-btn"
          style={{ background: '#15803d', color: '#fff', textDecoration: 'none' }}
        />
      )}

      {summary.ranked && (
        <button
          type="button"
          className="dq-btn dq-btn-indigo"
          onClick={() => navigate('/daily/leaderboard')}
        >
          See the leaderboard
        </button>
      )}
      <button type="button" className="dq-btn dq-btn-ghost" onClick={goHome}>
        Back to Home
      </button>
      <p style={{ textAlign: 'center', margin: '14px 0 0', fontSize: 13, color: 'var(--lhx-muted)', fontWeight: 800 }}>
        Next quiz unlocks at midnight 🌙
      </p>
    </Frame>
  )
}

/**
 * The end-of-run summary for a PRACTICE set.
 *
 * Practice is not scored anywhere — the server refuses to mark it, so there
 * are no verdicts to show and no points to claim. This exists so finishing a
 * practice set still lands somewhere rather than dead-ending on the last
 * question, and it says plainly that nothing counted.
 */
function localPracticeResult(questions, chosen) {
  return {
    ranked: false,
    correct: 0,
    credited: 0,
    total: questions.length,
    points: 0,
    allCorrect: false,
    perQuestion: questions.map((q) => ({
      questionId: q.id,
      subject: q.subject,
      chosen: chosen[q.id] ?? null,
      correct: false,
      correctAnswer: null,
      explanation: '',
      voided: false,
    })),
  }
}
