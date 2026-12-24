/**
 * /topics/:grade/:subject/:topic — up to ten past-paper questions on one topic.
 *
 * Practice mode only, run by the same QuizRunner as the paper quiz: instant
 * feedback, the approved coaching where a question has it, and each question
 * exactly as it was printed. The runner's meta line says which paper and
 * question number each one came from.
 *
 * Marking is the paper quiz's own (`markPaper`), in the browser, as practice
 * mode always is. Nothing is written to the server: a topic quiz is a quick
 * go, not an attempt on a paper. The run in progress IS kept on this device
 * (topicQuizRunCore.js), so Back, or a reload, does not throw the answers
 * away and draw a different ten.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import FinishCard from '../../../shared/components/FinishCard'
import { useBackTo, useGoUp } from '../../../shared/hooks/useGoBack'
import { capture } from '../../../utils/analytics'
import { takeVisitorWork } from '../../../shared/utils/visitorWork'
import { WIN, publishLearnerWin } from '../../../shared/utils/learnerWins'
import QuizRunner from '../quiz/components/QuizRunner'
import { QUIZ_MODE } from '../quiz/lib/quizModes'
import { correctIndexOf, optionLetter, optionText, questionText } from '../quiz/lib/answerKey'
import { markPaper } from '../quiz/lib/attemptMarking'
import { getTopicIndex, loadTopicQuestions } from './topicQuizService'
import { availableRefs, pickTopicQuestions } from './topicQuizCore'
import { packTopicRun, topicRunKey, unpackTopicRun } from './topicQuizRunCore'
import '../quiz/paperQuiz.css'
import './topicQuiz.css'

// localStorage can be missing or full (private mode, old WebViews). Saving the
// run is a convenience, so a failure is swallowed, never shown.
function readSaved(key) {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function writeSaved(key, value) {
  try {
    if (value == null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch { /* not available: the run simply is not kept */ }
}

const SCREEN = { LOADING: 'loading', RUNNER: 'runner', RESULTS: 'results', MISSING: 'missing', FAILED: 'failed' }

/** One missed question: what was asked, what was picked and the right answer. */
function ReviewRow({ number, row, question, pick }) {
  const said = (index) => `${optionLetter(index)}, ${optionText(question?.options?.[index]).trim()}`
  const source = question?.section?.replace(/^From the /, '')
  return (
    <li>
      <span className="tq-review-meta">Question {number}{source ? ` · ${source}` : ''}</span>
      <span className="tq-review-q">{questionText(question)}</span>
      <span>{Number.isInteger(pick) ? `You picked ${said(pick)}` : 'You did not answer this one'}</span>
      {row.correctIndex != null && <span className="tq-review-right">Right answer: {said(row.correctIndex)}</span>}
    </li>
  )
}

export default function TopicQuizPage() {
  const { grade, subject, topic } = useParams()
  const { currentUser, userProfile } = useAuth()
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])

  const [screen, setScreen] = useState(SCREEN.LOADING)
  const [meta, setMeta] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [revealed, setRevealed] = useState({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [marked, setMarked] = useState(null)
  // `round` goes up only for a NEW set of questions; `loadAttempt` reads the
  // same one again, so a retry on slow data never drops a half-done run.
  const [round, setRound] = useState(0)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const retryLoad = useCallback(() => setLoadAttempt((n) => n + 1), [])
  const clearedForRound = useRef(0)
  // How many questions this learner has on the topic, and how many need Premium.
  const [pool, setPool] = useState({ mine: 0, premium: 0 })
  const [resumed, setResumed] = useState(false)
  // The refs this run was drawn from, so the run can be saved and picked up.
  const pickedRef = useRef(null)
  // Read when a load runs, never a reason to load again: `runKey` has the uid.
  const userRef = useRef(currentUser)
  userRef.current = currentUser
  const runKey = topicRunKey({ uid: currentUser?.uid, grade, subject, topic })
  // A shared link opens this page with nothing behind it; leaving then goes to
  // the topics list.
  const toTopics = useGoUp('/topics')
  const back = useBackTo('/topics')
  const leave = back.go

  useEffect(() => {
    let cancelled = false
    setScreen(SCREEN.LOADING)
    setAnswers({})
    setRevealed({})
    setCurrentIndex(0)
    setMarked(null)
    setResumed(false)
    pickedRef.current = null
    ;(async () => {
      try {
        const index = await getTopicIndex(grade, subject)
        const entry = index?.topics?.find((t) => t.key === topic)
        if (!entry) {
          if (!cancelled) setScreen(SCREEN.MISSING)
          return
        }
        if (cancelled) return
        // A visitor who has just made an account brings their run with them.
        takeVisitorWork(userRef.current)
        const mine = availableRefs(entry.refs, { unlocked })
        setPool({ mine: mine.length, premium: availableRefs(entry.refs, { unlocked: true }).length - mine.length })
        // A new round asks for a fresh set, once; otherwise an unfinished run
        // on this topic is picked up where it stopped.
        if (clearedForRound.current !== round) {
          clearedForRound.current = round
          writeSaved(runKey, null)
        }
        const saved = unpackTopicRun(readSaved(runKey), { allowed: mine })
        // A run that cannot be picked up is NOT deleted here: the profile can
        // load after this first pass, and a premium learner's run only
        // becomes valid once `unlocked` is known. It is replaced as soon as
        // a new run has an answer, and cleared on finish or a new round.
        const picked = saved ? saved.picked : pickTopicQuestions(entry.refs, { unlocked })
        const loaded = await loadTopicQuestions(picked)
        if (cancelled) return
        pickedRef.current = picked
        if (saved) {
          setAnswers(saved.answers)
          setRevealed(saved.revealed)
          setCurrentIndex(Math.min(saved.currentIndex, Math.max(loaded.length - 1, 0)))
          setResumed(true)
        }
        setMeta({ subject: index.subject, grade: index.grade, label: entry.label })
        if (!loaded.length) {
          setScreen(SCREEN.MISSING)
          return
        }
        setQuestions(loaded)
        setScreen(SCREEN.RUNNER)
        capture('topic_quiz_started', { grade, subject, topic, count: loaded.length, unlocked })
      } catch (err) {
        console.warn('topic quiz: load failed', err)
        if (!cancelled) setScreen(SCREEN.FAILED)
      }
    })()
    return () => { cancelled = true }
  }, [grade, subject, topic, unlocked, round, loadAttempt, runKey])

  // Keep the run on this device while it is under way. Nothing is written
  // until there is an answer, so merely opening a topic never replaces a
  // run the learner has started.
  useEffect(() => {
    if (screen !== SCREEN.RUNNER || !pickedRef.current) return
    if (!Object.keys(answers).length) return
    writeSaved(runKey, packTopicRun({ picked: pickedRef.current, answers, revealed, currentIndex }))
  }, [screen, answers, revealed, currentIndex, runKey])

  const handleChoose = useCallback((question, index) => {
    setAnswers((prev) => ({ ...prev, [question.id]: index }))
    setRevealed((prev) => ({ ...prev, [question.id]: true }))
    return correctIndexOf(question) === index
  }, [])

  const handleSubmit = useCallback(() => {
    const out = markPaper({ questions, answers })
    writeSaved(runKey, null)
    setMarked(out)
    setScreen(SCREEN.RESULTS)
    if (Object.keys(answers).length) publishLearnerWin({ event: WIN.QUIZ })
    capture('topic_quiz_finished', { grade, subject, topic, right: out.right, total: out.total })
  }, [questions, answers, grade, subject, topic, runKey])

  const title = meta ? `Grade ${meta.grade} ${meta.subject}: ${meta.label}` : 'Topic quiz'
  const seo = (
    <SeoHelmet
      title={meta ? `${title} — topic quiz` : title}
      description="Up to ten past-paper questions on one topic, with instant feedback."
      path={`/topics/${grade}/${subject}/${topic}`}
      noIndex={screen === SCREEN.MISSING}
    />
  )

  if (screen === SCREEN.RUNNER) {
    return (
      <>
        {seo}
        <QuizRunner
          mode={QUIZ_MODE.PRACTICE}
          questions={questions}
          attempt={null}
          clockOffsetMs={0}
          answers={answers}
          flags={{}}
          revealed={revealed}
          strictForward={false}
          currentIndex={currentIndex}
          resumed={resumed}
          readAloud={null}
          submitting={false}
          freeSet={null}
          unlocked={unlocked}
          onChoose={handleChoose}
          onNavigate={setCurrentIndex}
          onToggleFlag={() => {}}
          onSubmit={handleSubmit}
          onAbandon={leave}
          onSwitchToPractice={() => {}}
          onExit={leave}
          report={currentUser?.uid ? {
            uid: currentUser.uid,
            surface: 'topic_quiz',
            quizId: null,
            context: meta?.label || meta?.title || topic || '',
          } : null}
        />
      </>
    )
  }

  return (
    <div className="pq tq pq-results">
      {seo}
      <div className="tq-wrap">
        <div className="tq-top">
          <LearnerBackButton label={back.label} onClick={back.go} />
          <HomeButton to="/" />
        </div>

        {screen === SCREEN.LOADING && (
          <LearnerLoading className="tq-wait" label="Picking your questions…" onRetry={retryLoad} />
        )}
        {(screen === SCREEN.MISSING || screen === SCREEN.FAILED) && (
          <div className="tq-gone" role="status">
            <h1>{title}</h1>
            <p>
              {screen === SCREEN.MISSING
                ? 'This topic has no questions just now.'
                : 'We could not load this quiz. Check your connection.'}
            </p>
            <div className="lhx-btn-stack">
              {screen === SCREEN.FAILED && (
                <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={retryLoad}>
                  Try again
                </button>
              )}
              <button
                type="button"
                className={`lhx-btn ${screen === SCREEN.FAILED ? 'lhx-btn-second' : 'lhx-btn-primary'} lhx-btn-block`}
                onClick={toTopics}
              >
                Choose another topic
              </button>
            </div>
          </div>
        )}

        {screen === SCREEN.RESULTS && marked && (
          <>
            <p className="pq-res-what">{title}</p>
            <FinishCard
              headingLevel={1}
              focusTitle
              percent={marked.percent}
              result={`${marked.right} of ${marked.total} right`}
              seed={marked.right}
              next={{ label: pool.mine > questions.length ? 'Try another ten' : 'Try these again', onClick: () => setRound((r) => r + 1) }}
              more={[{ label: 'Choose another topic', onClick: toTopics }]}
              home={null}
            />
            {pool.premium > 0 && (
              <p className="tq-premium">
                <Link to="/pricing">{`${pool.premium} more ${pool.premium === 1 ? 'question' : 'questions'} with Premium`}</Link>
              </p>
            )}
            {marked.rows.some((row) => !row.correct) && (
              <>
                <h2 className="tq-again">Look at these again</h2>
                <ul className="tq-review">
                  {marked.rows.map((row, i) => (row.correct ? null : (
                    <ReviewRow key={row.questionId} number={i + 1} row={row} question={questions[i]} pick={answers[row.questionId]} />
                  )))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
