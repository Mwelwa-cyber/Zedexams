/**
 * TakeQuizPage — the Z-Study "Take a quiz" screen (2026-12), built from the
 * owner's Z-Study mockup ("Quiz", "QuizQuestion" and "QuizResults" on a
 * computer, "QuizPhone…" on a phone, light and Night). Opened from Home's
 * Study tools, inside the learner shell.
 *
 * Three steps on one page:
 *   1. Pick a subject (its picture), a topic (the learner's own quiz score
 *      beside it, under 60% marked "Needs work") and 5, 10 or 20 questions.
 *   2. One question at a time. Tapping an answer locks it: the pick turns
 *      green if right or red if not, the right answer is always green, and Z
 *      pops up over the question with what was picked, the right answer, the
 *      approved explanation where the question has one, and Next. Only
 *      forward, never back. Aa sets the text size (Normal, Large, Largest)
 *      and "Report this question" is beside it.
 *   3. The score, how many to look at again, weak topics to practise, and the
 *      questions that were missed with their right answers.
 *
 * The questions are the topic quizzes' own: past-paper questions an admin
 * tagged with a topic (topicQuizIndex), read from each paper's quiz as
 * printed, marked in the browser by the paper quiz's `markPaper`. A learner
 * without premium draws only on each paper's free questions, as on /topics.
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: "{topic} went up from 45% to 70%".
 * A topic quiz writes nothing to the server, so its score does not join the
 * learner's topic scores and nothing moved to report. The score shown beside
 * each topic is from their quiz results, as My progress shows it.
 *
 * The quiz library (/quizzes) stays one tap away at the foot of step 1.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../quiz/paperQuiz.css'
import './takeQuiz.css'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import QuizReaction from '../../../shared/components/quizReaction/QuizReaction'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { capture } from '../../../utils/analytics'
import { useLearnerDashboard, subjectPictureUrl, SUBJECT_PICTURES } from '../../learnerHome'
import { ReportMistakeButton } from '../../questionReports'
import QuestionCard from '../quiz/components/QuestionCard'
import { correctIndexOf, optionLetter, optionText, questionText } from '../quiz/lib/answerKey'
import { resolveCoaching } from '../quiz/lib/coaching'
import { markPaper } from '../quiz/lib/attemptMarking'
import { getTopicCatalog, getTopicIndex, loadTopicQuestions } from '../topics/topicQuizService'
import { pickTopicQuestions } from '../topics/topicQuizCore'
import {
  subjectsForGrade, topicRows, countChoices, pickCount, startLine, scoreLabel,
  zSays, resultHeading, resultCounts, readPreselect, weakTopicLinks,
} from './takeQuizCore'

const STEP = { SETUP: 'setup', LOADING: 'loading', QUESTION: 'question', RESULTS: 'results' }

// Aa: Normal, Large, Largest. Only the question and its answers grow.
const TEXT_SIZES = [
  { label: 'Normal', scale: 1 },
  { label: 'Large', scale: 1.2 },
  { label: 'Largest', scale: 1.4 },
]

/** The subject's picture: the catalog's slug is the picture's name, or its curriculum id. */
function pictureFor(slug) {
  if (!slug) return null
  if (SUBJECT_PICTURES[slug]) return subjectPictureUrl(slug)
  const id = Object.keys(SUBJECT_PICTURES).find((k) => {
    const stem = SUBJECT_PICTURES[k]
    return stem === slug || slug.startsWith(`${stem}-`)
  })
  return id ? subjectPictureUrl(id) : null
}

function firstName(profile) {
  const name = typeof profile?.displayName === 'string' ? profile.displayName.trim() : ''
  return name ? name.split(/\s+/)[0] : ''
}

function SubjectTile({ subject, on, onPick }) {
  const pic = pictureFor(subject.slug)
  return (
    <button type="button" className={`zs-tq-subject ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={onPick}>
      {pic
        ? <img src={pic} alt="" width="48" height="48" decoding="async" />
        : <span className="zs-tq-subject-letter" aria-hidden="true">{(subject.subject || subject.slug).charAt(0)}</span>}
      <span className="zs-tq-subject-name">{subject.subject || subject.slug}</span>
    </button>
  )
}

/** Z over the question once an answer is in (the mockup's speech bubble). */
function ZBubble({ question, chosen, correctIndex, index, last, onNext }) {
  const nextRef = useRef(null)
  const coaching = resolveCoaching({ question, selectedIndex: chosen, correctIndex })
  const options = Array.isArray(question?.options) ? question.options : []
  const said = zSays({
    correct: coaching.correct,
    chosenLetter: optionLetter(chosen),
    chosenText: optionText(options[chosen]).trim(),
    answerLetter: optionLetter(correctIndex),
    answerText: optionText(options[correctIndex]).trim(),
  })
  // Next takes the focus, so a keyboard or screen-reader user lands on it.
  useEffect(() => { nextRef.current?.focus?.() }, [])
  const rightText = optionText(options[correctIndex]).trim()
  return (
    <div className={`zs-tq-z ${coaching.correct ? 'is-right' : 'is-again'}`} role="status" aria-live="polite">
      <div className="zs-tq-z-face">
        <QuizReaction character="zed" pose={coaching.correct ? 'celebrate' : 'oops'} seed={index} />
      </div>
      <div className="zs-tq-z-bubble">
        <p className="zs-tq-z-title">{said.title}</p>
        <p className="zs-tq-z-msg">{said.message}</p>
        {correctIndex != null && (
          <p className="zs-tq-z-right">
            <span className="zs-tq-z-badge">Right answer</span>
            <span>{optionLetter(correctIndex)}{rightText ? `, ${rightText}` : ''}</span>
          </p>
        )}
        {coaching.why && <p className="zs-tq-z-why">{coaching.why}</p>}
        <button ref={nextRef} type="button" className="zs-tq-next" onClick={onNext}>
          {last ? 'See my score' : 'Next'}
        </button>
      </div>
    </div>
  )
}

export default function TakeQuizPage() {
  const { currentUser, userProfile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const goUp = useGoUp('/dashboard')
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])
  const dashboard = useLearnerDashboard({ extras: true })
  const scores = dashboard.data?.progress?.topicScores || []
  const weakTopics = dashboard.data?.weakTopics || []
  const grade = userProfile?.grade ? String(userProfile.grade) : ''

  const [catalog, setCatalog] = useState(null)
  const [catalogFailed, setCatalogFailed] = useState(false)
  const [step, setStep] = useState(STEP.SETUP)
  const [slug, setSlug] = useState('')
  const [topicKey, setTopicKey] = useState('')
  const [count, setCount] = useState(10)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [marked, setMarked] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [textSize, setTextSize] = useState(0)
  const [sizeOpen, setSizeOpen] = useState(false)
  const topRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    getTopicCatalog()
      .then((c) => { if (!cancelled) setCatalog(c) })
      .catch((err) => {
        console.warn('take a quiz: catalog unreadable', err)
        if (!cancelled) setCatalogFailed(true)
      })
    return () => { cancelled = true }
  }, [])

  const subjects = useMemo(() => subjectsForGrade(catalog, grade), [catalog, grade])

  // A link from elsewhere (a weak topic's Practise) opens on its subject and topic.
  const preselect = useMemo(() => readPreselect(location.search), [location.search])
  useEffect(() => {
    if (!subjects.length) return
    const want = subjects.find((s) => s.slug === preselect.slug)
    if (want) {
      setSlug(want.slug)
      setTopicKey(want.topics.some((t) => t.key === preselect.key) ? preselect.key : '')
      setStep(STEP.SETUP)
    } else {
      setSlug((cur) => (subjects.some((s) => s.slug === cur) ? cur : subjects[0].slug))
    }
  }, [subjects, preselect])

  const subject = subjects.find((s) => s.slug === slug) || null
  const rows = useMemo(() => topicRows(subject, { unlocked, scores }), [subject, unlocked, scores])
  const topic = rows.find((r) => r.key === topicKey && !r.locked) || null
  const choices = countChoices(topic?.usable || 0)
  const chosenCount = topic ? pickCount(count, topic.usable) : 0

  const start = useCallback(async () => {
    if (!subject || !topic) return
    setStep(STEP.LOADING)
    setLoadFailed(false)
    try {
      const index = await getTopicIndex(grade, subject.slug)
      const entry = index?.topics?.find((t) => t.key === topic.key)
      const picked = pickTopicQuestions(entry?.refs || [], { count: chosenCount, unlocked })
      const loaded = await loadTopicQuestions(picked)
      if (!loaded.length) throw new Error('no questions')
      setQuestions(loaded)
      setAnswers({})
      setCurrentIndex(0)
      setMarked(null)
      setStep(STEP.QUESTION)
      capture('take_quiz_started', { grade, subject: subject.slug, topic: topic.key, count: loaded.length, unlocked })
    } catch (err) {
      console.warn('take a quiz: questions unreadable', err)
      setLoadFailed(true)
      setStep(STEP.SETUP)
    }
  }, [subject, topic, grade, chosenCount, unlocked])

  const question = questions[currentIndex] || null
  const chosen = question ? answers[question.id] : undefined
  const answered = Number.isInteger(chosen)
  const correctIndex = useMemo(() => (answered && question ? correctIndexOf(question) : null), [answered, question])
  const last = currentIndex >= questions.length - 1

  const choose = useCallback((index) => {
    if (!question || Number.isInteger(answers[question.id])) return
    setAnswers((prev) => ({ ...prev, [question.id]: index }))
  }, [question, answers])

  const next = useCallback(() => {
    if (!last) {
      setCurrentIndex((i) => i + 1)
      topRef.current?.scrollIntoView?.({ block: 'start' })
      return
    }
    const out = markPaper({ questions, answers })
    setMarked(out)
    setStep(STEP.RESULTS)
    topRef.current?.scrollIntoView?.({ block: 'start' })
    capture('take_quiz_finished', { grade, subject: slug, topic: topicKey, right: out.right, total: out.total })
  }, [last, questions, answers, grade, slug, topicKey])

  const stop = useCallback(() => {
    setStep(STEP.SETUP)
    setQuestions([])
    setAnswers({})
    setCurrentIndex(0)
  }, [])

  const again = useMemo(() => {
    if (!marked) return []
    return marked.rows
      .map((row, i) => ({ row, question: questions[i] }))
      .filter(({ row }) => !row.correct)
  }, [marked, questions])

  const practise = useMemo(
    () => weakTopicLinks(weakTopics, subjects, { exclude: { slug, key: topicKey }, unlocked }),
    [weakTopics, subjects, slug, topicKey, unlocked],
  )

  const crumbTitle = 'Take a quiz'
  const pct = questions.length ? Math.round((currentIndex / questions.length) * 100) : 0

  return (
    <div className="zs-tq" ref={topRef}>
      <SeoHelmet title="Take a quiz" path="/take-quiz" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Home" onClick={goUp} />
        <h1 className="zs-tq-h1">{crumbTitle}</h1>
      </div>

      {(step === STEP.SETUP || step === STEP.LOADING) && (
        <div className="zs-tq-setup">
          {catalogFailed && <p className="zs-tq-note" role="status">We could not load the quizzes just now. Please try again.</p>}
          {!catalogFailed && !catalog && <p className="zs-tq-note" role="status">Loading…</p>}
          {catalog && !subjects.length && (
            <p className="zs-tq-note" role="status">Quizzes by topic for your grade are coming soon.</p>
          )}

          {subjects.length > 0 && (
            <>
              <section className="zs-tq-card" aria-labelledby="zs-tq-s1">
                <div className="zs-tq-step-head">
                  <h2 id="zs-tq-s1" className="zs-tq-step">1. Pick a subject</h2>
                  {grade && <span className="zs-tq-chip">Grade {grade}</span>}
                </div>
                <div className="zs-tq-subjects">
                  {subjects.map((s) => (
                    <SubjectTile
                      key={s.slug}
                      subject={s}
                      on={s.slug === slug}
                      onPick={() => { setSlug(s.slug); setTopicKey('') }}
                    />
                  ))}
                </div>
              </section>

              <section className="zs-tq-card" aria-labelledby="zs-tq-s2">
                <h2 id="zs-tq-s2" className="zs-tq-step">2. Pick a topic</h2>
                <ul className="zs-tq-topics">
                  {rows.map((r) => (
                    <li key={r.key}>
                      <button
                        type="button"
                        className={`zs-tq-topic ${r.key === topicKey ? 'is-on' : ''} ${r.locked ? 'is-locked' : ''}`}
                        aria-pressed={r.key === topicKey}
                        disabled={r.locked}
                        onClick={() => setTopicKey(r.key)}
                      >
                        <span className="zs-tq-topic-name">{r.label}</span>
                        {r.locked ? (
                          <span className="zs-tq-topic-meta">With premium</span>
                        ) : (
                          <span className="zs-tq-topic-side">
                            {r.needsWork && <span className="zs-tq-needs">Needs work</span>}
                            <span className={`zs-tq-topic-score ${r.needsWork ? 'is-weak' : r.score >= 75 ? 'is-strong' : ''}`}>
                              {scoreLabel(r.score)}
                            </span>
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="zs-tq-card" aria-labelledby="zs-tq-s3">
                <h2 id="zs-tq-s3" className="zs-tq-step">3. How many questions?</h2>
                <div className="zs-tq-counts">
                  {choices.map((c) => (
                    <button
                      key={c.count}
                      type="button"
                      className={`zs-tq-count ${topic && c.count === chosenCount ? 'is-on' : ''}`}
                      aria-pressed={Boolean(topic) && c.count === chosenCount}
                      disabled={!topic || !c.enabled}
                      onClick={() => setCount(c.count)}
                    >
                      <span className="zs-tq-count-n">{c.count}</span>
                      <span className="zs-tq-count-m">about {c.minutes} min</span>
                    </button>
                  ))}
                </div>
                {loadFailed && <p className="zs-tq-note" role="status">We could not load this quiz just now. Please try again.</p>}
                <button
                  type="button"
                  className="zs-tq-start"
                  disabled={!topic || step === STEP.LOADING}
                  onClick={start}
                >
                  {step === STEP.LOADING ? 'Getting your questions…' : 'Start quiz'}
                </button>
                <p className="zs-tq-start-line">
                  {topic ? startLine({ count: chosenCount, topicLabel: topic.label }) : 'Pick a topic to start.'}
                </p>
              </section>
            </>
          )}

          <p className="zs-tq-more">
            <Link to="/quizzes">All quizzes ›</Link>
          </p>
        </div>
      )}

      {step === STEP.QUESTION && question && (
        <div className="zs-tq-run">
          <div className="zs-tq-run-head">
            <div className="zs-tq-run-what">
              <span className="zs-tq-run-subject">{subject?.subject}</span>
              <span className="zs-tq-run-topic">{topic?.label}</span>
            </div>
            <button type="button" className="zs-tq-stop" onClick={stop}>Stop quiz</button>
          </div>
          <div className="zs-tq-progress">
            <span>Question {currentIndex + 1} of {questions.length}</span>
            <div className="zs-tq-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
            <span>{pct}%</span>
          </div>

          <div className="zs-tq-tools">
            <div className="zs-tq-size">
              <button
                type="button"
                className={`zs-tq-aa ${sizeOpen || textSize ? 'is-on' : ''}`}
                aria-expanded={sizeOpen}
                aria-label={`Text size: ${TEXT_SIZES[textSize].label}`}
                onClick={() => setSizeOpen((o) => !o)}
              >
                A<small>a</small>
              </button>
              {sizeOpen && (
                <div className="zs-tq-size-menu" role="group" aria-label="Text size for questions">
                  {TEXT_SIZES.map((s, i) => (
                    <button
                      key={s.label}
                      type="button"
                      aria-pressed={textSize === i}
                      className={textSize === i ? 'is-on' : ''}
                      onClick={() => { setTextSize(i); setSizeOpen(false) }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {currentUser?.uid && (
              <ReportMistakeButton
                uid={currentUser.uid}
                surface="topic_quiz"
                quizId={null}
                question={question}
                questionNumber={currentIndex + 1}
                chosenIndex={answered ? chosen : null}
                context={topic?.label || ''}
                className="zs-tq-report"
              />
            )}
          </div>

          <div className="pq zs-tq-q" style={{ '--pq-fs': TEXT_SIZES[textSize].scale }}>
            <span className="zs-tq-qbadge" aria-label={`Question ${currentIndex + 1}`}>Q{currentIndex + 1}</span>
            <QuestionCard
              key={question.id}
              question={question}
              index={currentIndex}
              chosen={answered ? chosen : null}
              revealed={answered}
              correctIndex={correctIndex}
              onChoose={choose}
              shakingIndex={null}
              readAloud={null}
            />
            {!answered && <p className="zs-tq-hint">Tap an answer. You will see straight away if it is right.</p>}
            {answered && (
              <ZBubble
                key={question.id}
                question={question}
                chosen={chosen}
                correctIndex={correctIndex}
                index={currentIndex}
                last={last}
                onNext={next}
              />
            )}
          </div>
          <p className="zs-tq-rule">Quizzes show the answer straight away, so each answer locks and you only go forward.</p>
        </div>
      )}

      {step === STEP.RESULTS && marked && (
        <div className="zs-tq-results">
          <section className="zs-tq-card zs-tq-score">
            <div className="zs-tq-ring" style={{ '--zs-tq-pct': marked.percent }}>
              <span>{marked.percent}%</span>
            </div>
            <div>
              <h2 className="zs-tq-score-h">{resultHeading(marked.percent, firstName(userProfile))}</h2>
              <p className="zs-tq-score-sub">{marked.right} of {marked.total} on {topic?.label}</p>
              <div className="zs-tq-score-pills">
                <span className="zs-tq-pill is-right">{resultCounts(marked).right} right</span>
                {resultCounts(marked).again > 0 && (
                  <span className="zs-tq-pill is-again">{resultCounts(marked).again} to look at again</span>
                )}
              </div>
            </div>
          </section>

          {practise.length > 0 && (
            <section className="zs-tq-card" aria-labelledby="zs-tq-weak">
              <h2 id="zs-tq-weak" className="zs-tq-step">Practise weak topics</h2>
              <ul className="zs-tq-weak">
                {practise.map((p) => (
                  <li key={`${p.slug}/${p.key}`}>
                    <div>
                      <span className="zs-tq-weak-name">{p.label}</span>
                      <span className="zs-tq-weak-meta">{p.subject} · {p.percent}%</span>
                    </div>
                    <Link className="zs-tq-weak-go" to={p.to}>Practise ›</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {again.length > 0 && (
            <section className="zs-tq-card" aria-labelledby="zs-tq-again">
              <h2 id="zs-tq-again" className="zs-tq-step">Look at these again</h2>
              <ul className="zs-tq-againlist">
                {again.map(({ row, question: q }) => (
                  <li key={row.questionId}>
                    <span className="zs-tq-again-mark" aria-hidden="true">!</span>
                    <div>
                      <p className="zs-tq-again-q">{questionText(q)}</p>
                      {row.correctIndex != null && (
                        <p className="zs-tq-again-a">
                          <span className="zs-tq-z-badge">Right answer</span>
                          {' '}{optionLetter(row.correctIndex)}, {optionText(q?.options?.[row.correctIndex]).trim()}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="zs-tq-actions">
            <button type="button" className="zs-tq-start" onClick={stop}>Try another quiz</button>
            <button type="button" className="zs-tq-ghost" onClick={() => navigate('/dashboard')}>Back to Home</button>
          </div>
        </div>
      )}
    </div>
  )
}
