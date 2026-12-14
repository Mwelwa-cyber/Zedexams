/**
 * /topics/:grade/:subject/:topic — ten past-paper questions on one topic.
 *
 * Practice mode only, run by the same QuizRunner as the paper quiz: instant
 * feedback, the approved coaching where a question has it, and each question
 * exactly as it was printed. The runner's meta line says which paper and
 * question number each one came from.
 *
 * Marking is the paper quiz's own (`markPaper`), in the browser, as practice
 * mode always is. Nothing is written: a topic quiz is a quick go, not an
 * attempt on a paper.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { capture } from '../../../utils/analytics'
import QuizRunner from '../quiz/components/QuizRunner'
import { QUIZ_MODE } from '../quiz/lib/quizModes'
import { correctIndexOf } from '../quiz/lib/answerKey'
import { markPaper } from '../quiz/lib/attemptMarking'
import { getTopicIndex, loadTopicQuestions } from './topicQuizService'
import { pickTopicQuestions, scoreLine } from './topicQuizCore'
import '../quiz/paperQuiz.css'
import './topicQuiz.css'

const SCREEN = { LOADING: 'loading', RUNNER: 'runner', RESULTS: 'results', MISSING: 'missing', FAILED: 'failed' }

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
  const [round, setRound] = useState(0)

  useEffect(() => {
    let cancelled = false
    setScreen(SCREEN.LOADING)
    setAnswers({})
    setRevealed({})
    setCurrentIndex(0)
    setMarked(null)
    ;(async () => {
      try {
        const index = await getTopicIndex(grade, subject)
        const entry = index?.topics?.find((t) => t.key === topic)
        if (!entry) {
          if (!cancelled) setScreen(SCREEN.MISSING)
          return
        }
        const picked = pickTopicQuestions(entry.refs, { unlocked })
        const loaded = await loadTopicQuestions(picked)
        if (cancelled) return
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
  }, [grade, subject, topic, unlocked, round])

  const handleChoose = useCallback((question, index) => {
    setAnswers((prev) => ({ ...prev, [question.id]: index }))
    setRevealed((prev) => ({ ...prev, [question.id]: true }))
    return correctIndexOf(question) === index
  }, [])

  const handleSubmit = useCallback(() => {
    const out = markPaper({ questions, answers })
    setMarked(out)
    setScreen(SCREEN.RESULTS)
    capture('topic_quiz_finished', { grade, subject, topic, right: out.right, total: out.total })
  }, [questions, answers, grade, subject, topic])

  const title = meta ? `Grade ${meta.grade} ${meta.subject}: ${meta.label}` : 'Topic quiz'
  const seo = (
    <SeoHelmet
      title={`${title} — topic quiz`}
      description="Ten past-paper questions on one topic, with instant feedback."
      path={`/topics/${grade}/${subject}/${topic}`}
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
          resumed={false}
          readAloud={null}
          submitting={false}
          freeSet={null}
          unlocked={unlocked}
          onChoose={handleChoose}
          onNavigate={setCurrentIndex}
          onToggleFlag={() => {}}
          onSubmit={handleSubmit}
          onAbandon={() => window.history.back()}
          onSwitchToPractice={() => {}}
          onExit={() => window.history.back()}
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
    <div className="pq tq">
      {seo}
      <div className="tq-wrap">
        <div className="tq-kicker">Topic quiz</div>
        <h1 className="tq-title">{title}</h1>

        {screen === SCREEN.LOADING && <p className="tq-note" role="status">Picking ten questions…</p>}
        {screen === SCREEN.MISSING && (
          <p className="tq-note" role="status">This topic has no questions just now.</p>
        )}
        {screen === SCREEN.FAILED && (
          <p className="tq-note" role="status">We could not load this quiz just now. Please try again.</p>
        )}

        {screen === SCREEN.RESULTS && marked && (
          <>
            <div className="tq-score">
              <div className="tq-score-big">{scoreLine(marked)}</div>
              <div className="tq-score-sub">{marked.percent}% on {meta?.label}</div>
            </div>
            <ul className="tq-review">
              {marked.rows.map((row, i) => (
                <li key={row.questionId} className={row.correct ? 'is-right' : 'is-wrong'}>
                  <span aria-hidden="true">{row.correct ? '✅' : '❌'}</span>
                  <span>Question {i + 1} · {questions[i]?.section?.replace(/^From the /, '') || ''}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {(screen === SCREEN.RESULTS || screen === SCREEN.FAILED) && (
          <button type="button" className="pq-cta" onClick={() => setRound((r) => r + 1)}>
            {screen === SCREEN.RESULTS ? 'Try another ten' : 'Try again'}
          </button>
        )}
        {screen !== SCREEN.LOADING && (
          <Link className="tq-back" to="/topics">Back to topics</Link>
        )}
      </div>
    </div>
  )
}
