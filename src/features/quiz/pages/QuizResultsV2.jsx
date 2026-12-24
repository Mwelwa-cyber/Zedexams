import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, ListChecks, Sparkles, Check } from '../../../shared/components/icons'
import { useFirestore } from '../../../hooks/useFirestore'
import { optionLabel } from '../../../utils/mcqChoices'
import { useAuth } from '../../../contexts/AuthContext'
import { buildQuizDisplaySections } from '../../../utils/quizSections.js'
import { getRoleLandingPath } from '../../../utils/navigation'
import { explainQuizAnswer } from '../../../utils/aiAssistant'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import useSoundEffects from '../../../hooks/useSoundEffects'
// Format-aware renderer + plain-text extractor. Works for both legacy HTML
// quizzes and Tiptap JSON quizzes saved by the new editor.
import RichContent, { getRichPlainText } from '../../../editor/RichContent'
import { answerToText } from '../../../utils/answerText'
import { isQuestionCorrect } from '../../../utils/quizScoring'
import DiagramSvg from '../../../curriculum/diagrams/DiagramSvg'
import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import FinishCard from '../../../shared/components/FinishCard'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ShareWithParent from '../../../shared/components/ShareWithParent'
import { buildResultMessage } from '../../../shared/utils/parentShare'
import { normalizeSubject } from '../../../config/curriculum'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { capture } from '../../../utils/analytics'
import { getTopicCatalog } from '../../../utils/topicQuizCatalog.js'
import { fetchLearnerNotesForSubject } from '../../notes'
import { buildUpNext, pickWeakTopic } from '../lib/upNextCore.js'
import { peekResultHandoff } from '../lib/resultHandoff.js'
import { resultSyncState, whenResultSynced } from '../../../hooks/firestore/resultOutbox.js'
import '../../../shared/styles/learnerTheme.css'
import '../quizTheme.css'
import { useBackTo } from '../../../shared/hooks/useGoBack'
import useTapGuard from '../../../shared/hooks/useTapGuard'
import ErrorState from '../../../shared/components/ErrorState'

// How long the next step may stay "Finding…" before the page offers what it
// already has. The two reads behind it can take far longer on a weak network.
const NEXT_STEP_WAIT_MS = 4000

const HOME = '/dashboard'

/** The page around every state: the learner colours and the way back. Home is
    the round button, except where a card below already ends with it. */
function Frame({ resultId, title, back, home = false, busy = false, children }) {
  return (
    // `quiz-proto` paints the review in the learner palette (quizTheme.css);
    // `lhx` gives the page its buttons, its card and its side space.
    <div className="quiz-proto lhx lhx-bare theme-text" aria-busy={busy || undefined}>
      <SeoHelmet title={title} path={`/results/${resultId}`} noIndex />
      <main className="lhx-page quiz-results">
        <div className="quiz-results-top">
          <LearnerBackButton label={back.label} onClick={back.go} />
          {home && <HomeButton />}
        </div>
        {children}
      </main>
    </div>
  )
}

function firstName(profile) {
  const name = typeof profile?.displayName === 'string' ? profile.displayName.trim() : ''
  return name ? name.split(/\s+/)[0] : ''
}

export default function QuizResultsV2() {
  const { resultId } = useParams()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const { getResultById, getQuestions, getQuizById } = useFirestore()
  const homePath = getRoleLandingPath(userProfile)
  // Staff open results too. Home on this page is the learner's, so they get none.
  const isLearner = homePath === HOME
  const back = useBackTo('/quizzes/all')

  // A quiz finished a moment ago in this tab left its result, quiz and
  // questions here, so the score shows at once with no network reads. A
  // reload or a shared link finds nothing and reads from Firestore below.
  const [initial] = useState(() => {
    const handoff = peekResultHandoff(resultId)
    if (!handoff) return null
    const built = buildQuizDisplaySections(handoff.questionDocs || [], handoff.quiz?.passages || [])
    return { result: handoff.result, sections: built.sections, questions: built.questions }
  })
  const [result, setResult] = useState(initial?.result ?? null)
  const [sections, setSections] = useState(initial?.sections ?? [])
  const [questions, setQuestions] = useState(initial?.questions ?? [])
  const [loading, setLoading] = useState(!initial)
  // A read that failed, as opposed to a result that is not there.
  const [loadError, setLoadError] = useState(null)
  // 'pending' while this phone still holds the result for the server.
  const [syncState, setSyncState] = useState(() => resultSyncState(resultId))
  const [showReview, setShowReview] = useState(false)
  const [aiExplanations, setAiExplanations] = useState({})
  const [aiLoading, setAiLoading] = useState({})
  const { playClick, playFinish } = useSoundEffects()
  // Up next: the note and the topic quiz for this result's weakest topic.
  // Null until something specific is found, and it stays null when nothing is.
  const [upNext, setUpNext] = useState(null)
  // True while it is being looked for, so the main button does not change its
  // mind under a finger.
  const [looking, setLooking] = useState(false)
  const ready = useTapGuard(`${Boolean(result)}:${looking}:${Boolean(upNext)}`)
  const unlocked = hasPremiumAccess(userProfile)

  useEffect(() => {
    const handoff = peekResultHandoff(resultId)
    if (handoff) {
      const built = buildQuizDisplaySections(handoff.questionDocs || [], handoff.quiz?.passages || [])
      setResult(handoff.result)
      setSections(built.sections)
      setQuestions(built.questions)
      setLoading(false)
      return
    }
    async function load() {
      // preferCache: a slow server does not hold the page when this phone
      // already has the result and quiz (src/hooks/firestore/fastRead.js).
      let resultDoc = null
      try {
        resultDoc = await getResultById(resultId, { preferCache: true, strict: true })
      } catch (err) {
        // The rules refuse a result that does not exist, so that one is "not found".
        if (err?.code !== 'permission-denied') setLoadError(err)
      }
      if (!resultDoc) {
        setLoading(false)
        return
      }
      setResult(resultDoc)
      // The score is all the page needs. The questions, for the review, follow;
      // a topic quiz has no quiz of its own, so there are none to read.
      setLoading(false)
      if (!resultDoc.quizId) return
      try {
        const [quizDoc, questionDocs] = await Promise.all([
          getQuizById(resultDoc.quizId, { preferCache: true }),
          getQuestions(resultDoc.quizId, { preferCache: true }),
        ])
        const built = buildQuizDisplaySections(questionDocs || [], quizDoc?.passages || [])
        setSections(built.sections)
        setQuestions(built.questions)
      } catch (err) {
        console.warn('quiz result: questions unreadable', err?.code || err)
      }
    }
    load()
  }, [resultId, getResultById, getQuizById, getQuestions])

  // Follow the server acknowledgement of a result this tab just wrote.
  useEffect(() => {
    setSyncState(resultSyncState(resultId))
    const pending = whenResultSynced(resultId)
    if (!pending) return undefined
    let stale = false
    pending
      .then((ok) => { if (!stale) setSyncState(ok ? 'synced' : 'failed') })
      .catch(() => {})
    return () => { stale = true }
  }, [resultId])

  // The finish cheer once the result is on screen — for every score, because
  // finishing a quiz is worth cheering and a low score already has its own
  // kind words below. (It used to be a warning tone under 50%.) Wrapped in
  // try/catch upstream — autoplay blocks fail silently.
  // A full score leads the cheer with Level up.
  useEffect(() => {
    if (!result) return
    playFinish(result.percentage ?? 0)
  }, [result, playFinish])

  // Two reads, made only when this result has a weak topic and is final: one
  // subject's published notes and the public topic-quiz catalog. Either may
  // fail on its own; a failure just means that half is not offered.
  // A mouse's double click on "Finish quiz" lands here and would mark the whole
  // page blue.
  useEffect(() => { if (result) window.getSelection?.()?.removeAllRanges?.() }, [result])

  useEffect(() => {
    setUpNext(null)
    setLooking(false)
    if (!result) return undefined
    const provisional = result.gradingStatus === 'pending' || result.scoreStatus === 'provisional'
    if (provisional || !pickWeakTopic(result.topicScores)) return undefined
    let stale = false
    setLooking(true)
    const giveUp = setTimeout(() => setLooking(false), NEXT_STEP_WAIT_MS)
    const subjectLabel = normalizeSubject(result.subject)
    Promise.allSettled([
      fetchLearnerNotesForSubject({ grade: result.grade, subject: result.subject }),
      getTopicCatalog(),
    ]).then(([notes, catalog]) => {
      if (stale) return
      if (catalog.status === 'rejected') {
        console.warn('quiz result: topic catalog unreadable', catalog.reason?.code || catalog.reason)
      }
      setUpNext(buildUpNext({
        topicScores: result.topicScores,
        notes: notes.status === 'fulfilled' ? notes.value : [],
        catalog: catalog.status === 'fulfilled' ? catalog.value : null,
        grade: result.grade,
        subjects: [result.subject, subjectLabel],
        unlocked,
      }))
      setLooking(false)
    }).catch(() => { if (!stale) setLooking(false) })
    return () => { stale = true; clearTimeout(giveUp) }
  }, [result, unlocked])

  function go(path) {
    if (!ready()) return
    playClick()
    navigate(path)
  }

  function openUpNext(destination, path) {
    if (!ready()) return
    playClick()
    capture('quiz_result_up_next', { destination, topic: upNext?.topic, subject: result?.subject })
    navigate(path)
  }

  async function handleExplainAnswer(question, userAnswer) {
    setAiLoading(current => ({ ...current, [question.id]: true }))
    try {
      const explanation = await explainQuizAnswer({
        question: [getRichPlainText(question.sharedInstruction), getRichPlainText(question.text), question.diagramText]
          .filter(Boolean)
          .join('\n'),
        learnerAnswer: answerToText(question, userAnswer),
        correctAnswer: answerToText(question, question.correctAnswer),
        subject: result.subject,
        grade: result.grade,
        topic: question.topic || '',
      })
      setAiExplanations(current => ({ ...current, [question.id]: explanation }))
    } catch (error) {
      // Never drop a raw technical string into the learner-facing explanation
      // panel — map it to calm copy first.
      setAiExplanations(current => ({
        ...current,
        [question.id]: friendlyMessage(error, 'The explanation could not be generated. Please try again.'),
      }))
    } finally {
      setAiLoading(current => ({ ...current, [question.id]: false }))
    }
  }

  if (loading) {
    return (
      <Frame resultId={resultId} title="Quiz results" back={back} home={isLearner} busy>
        <LearnerLoading label="Loading your result…" onRetry={() => window.location.reload()} />
      </Frame>
    )
  }

  if (!result && loadError) {
    return (
      <Frame resultId={resultId} title="Quiz results" back={back} home={isLearner}>
        <ErrorState
          error={loadError}
          online={typeof navigator !== 'undefined' ? navigator.onLine : undefined}
          inline
          onRetry={() => window.location.reload()}
          onGoBack={back.go}
        />
      </Frame>
    )
  }

  if (!result) {
    return (
      <Frame resultId={resultId} title="Result not found" back={back}>
        <section className="quiz-cover-card quiz-notfound">
          <img src="/images/characters/poses/zed-thinking.webp" alt="" width="96" height="126" />
          <h1>We could not find this result</h1>
          <p>{isLearner ? 'Your other results are in My progress.' : 'It may belong to another account.'}</p>
          <div className="lhx-btn-stack">
            {isLearner && <Link to="/progress" className="lhx-btn lhx-btn-primary lhx-btn-block">My progress</Link>}
            <Link to={homePath} className={`lhx-btn ${isLearner ? 'lhx-btn-second' : 'lhx-btn-primary'} lhx-btn-block`}>Home</Link>
          </div>
        </section>
      </Frame>
    )
  }

  const percentage = result.percentage ?? 0
  // Gate 1: a provisional result (a text answer was still awaiting AI marking
  // at submit) shows its partial percentage with an honest "not final" caveat.
  const isProvisional = result.gradingStatus === 'pending' || result.scoreStatus === 'provisional'
  const pendingCount = Array.isArray(result.pendingQuestionIds) ? result.pendingQuestionIds.length : 0
  const topics = result.topicScores
    ? Object.entries(result.topicScores).map(([topic, data]) => ({
        topic,
        correct: data.correct,
        total: data.total,
        pct: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0,
      })).sort((left, right) => left.pct - right.pct)
    : []

  // The lowest-scoring topic below the pass mark, named in the parent message.
  const weakest = topics.find((t) => t.pct < 70)
  const parentMessage = buildResultMessage({
    subject: result.subject,
    percentage,
    weakTopic: weakest?.topic,
  })

  // An attempt whose start was never recorded has NO duration, and saying so is
  // the whole point of writing null for it (the Assessment Engine's approved
  // deviation — src/engines/assessment-engine/persist/resultDocument.js). This
  // read was `result.timeSpent ? … : 0`, which turned that honest absence into
  // a confident "0m 0s" — the exact failure the deviation exists to avoid, just
  // rendered instead of averaged.
  //
  // Only null/undefined is unknown. A stored `0` stays "0m 0s": every result
  // written before this reads 0 for "unknown", and re-interpreting those would
  // change what is displayed for records already in Firestore, which is a
  // separate decision from what the engine writes next.
  const timeSpent = result.timeSpent ?? null
  const timeLabel = timeSpent === null ? null : `${Math.floor(timeSpent / 60)}m ${timeSpent % 60}s`

  const marks = `${result.score} of ${result.totalMarks} marks`
  // One clear next step: the note or the questions for the weakest topic, else
  // this quiz again after a low score, else another quiz.
  const again = result.quizId ? { label: 'Try this quiz again', onClick: () => go(`/quiz/${result.quizId}`) } : null
  const another = { label: 'Take another quiz', onClick: () => go('/take-quiz') }
  const steps = [
    upNext?.note && { label: 'Read the note', onClick: () => openUpNext('note', `/notes/${upNext.note.id}`) },
    upNext?.quiz && { label: `Practise ${upNext.topic}`, onClick: () => openUpNext('topic_quiz', upNext.quiz.path) },
    ...(percentage < 70 || isProvisional ? [again, another] : [another, again]),
  ].filter(Boolean)
  if (looking) steps[0] = { label: 'Finding your next step…', disabled: true, 'aria-busy': true }
  const line = isProvisional
    ? `${pendingCount > 0
      ? `${pendingCount} answer${pendingCount === 1 ? '' : 's'} couldn’t be marked just yet.`
      : 'Some answers couldn’t be marked just yet.'} Your score will update once they’re marked. It won’t go down because of this.`
    : upNext
      ? `Work on ${upNext.topic} next. You got ${upNext.correct} of ${upNext.total} on it.`
      : undefined

  function renderQuestion(question) {
    const userAnswer = result.answers?.[question.id]
    // Grade the review badge with the same authority that computed the score
    // ring (computeQuizScore → isQuestionCorrect). The old ad-hoc equality
    // check only handled MCQ + AI-verdict answers, so fill_blanks / matching /
    // sequence / hotspot / diagram-label answers (bare arrays or {x,y}) never
    // matched and were always painted red ✗ — even at 100%.
    const correct = isQuestionCorrect(question, userAnswer)

    return (
      <div key={question.id} className={`theme-card theme-text rounded-2xl border-2 p-4 shadow-sm ${
        correct ? 'border-green-200' : userAnswer === undefined ? 'border-gray-200' : 'border-red-200'
      }`}>
        <div className="mb-2 flex items-start gap-2">
          <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-black ${
            correct ? 'bg-green-500 text-white'
              : userAnswer === undefined ? 'bg-gray-400 text-white'
              : 'bg-red-500 text-white'
          }`} aria-label={correct ? 'Correct' : userAnswer === undefined ? 'Not answered' : 'Incorrect'}>
            {correct ? '✓' : userAnswer === undefined ? '–' : '✗'}
          </span>
          <div className="min-w-0 flex-1">
            {question.sharedInstruction && (
              <div className="theme-accent-bg theme-border theme-accent-text mb-2 rounded-2xl border px-3 py-2 text-sm font-bold leading-relaxed">
                <RichContent value={question.sharedInstruction} className="theme-accent-text text-sm font-bold leading-relaxed" />
              </div>
            )}
            <div className="text-sm font-bold leading-snug">
              <p>Q{question.questionNumber}.</p>
              <RichContent value={question.text} className="mt-1" />
            </div>
            {question.topic && <p className="theme-text-muted mt-1 text-xs font-bold">{question.topic}</p>}
          </div>
        </div>
        <div className="ml-9 space-y-1">
          {(question.options || []).length ? (
            question.options.map((option, optionIndex) => {
              const media = Array.isArray(question.optionMedia) ? question.optionMedia[optionIndex] : null
              return (
                <div key={`${question.id}-${optionIndex}`} className={`rounded-lg px-2 py-1 text-sm ${
                  optionIndex === question.correctAnswer ? 'quiz-ans is-right'
                    : optionIndex === userAnswer && !correct ? 'quiz-ans is-wrong'
                    : 'theme-text-muted'
                }`}>
                  <div className="flex items-baseline gap-1">
                    <span className="font-bold">{optionLabel(optionIndex)}.</span>
                    {/* RichContent transparently handles strings + Tiptap
                        JSON. Avoids losing fractions / math when teachers
                        wrote rich options. */}
                    <RichContent value={option} className="rich-option" fallback={<span />} />
                  </div>
                  {media?.diagram ? (
                    <DiagramSvg
                      libraryKey={media.diagram.libraryKey}
                      params={media.diagram.params}
                      alt={media.alt || ''}
                      className="quiz-option-image"
                    />
                  ) : media?.imageUrl && (
                    <img
                      src={media.imageUrl}
                      alt={media.alt || ''}
                      className="quiz-option-image"
                    />
                  )}
                  {optionIndex === question.correctAnswer && ' ✅'}
                  {optionIndex === userAnswer && !correct && ' (your answer)'}
                </div>
              )
            })
          ) : (
            <div className="space-y-1 text-sm">
              <p className="theme-text-muted">Your answer: <span className="font-bold">{answerToText(question, userAnswer)}</span></p>
              <p className="quiz-ans-text">Expected answer: <span className="font-bold">{answerToText(question, question.correctAnswer)}</span></p>
            </div>
          )}

          <div className="mt-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExplainAnswer(question, userAnswer)}
              loading={aiLoading[question.id]}
              leadingIcon={<Icon as={Sparkles} size="sm" />}
            >
              {aiLoading[question.id] ? 'Explaining…' : 'Explain this answer'}
            </Button>
          </div>
          {aiExplanations[question.id] && (
            <div className="theme-accent-bg theme-border theme-text mt-2 rounded-xl border px-3 py-2 text-sm leading-relaxed">
              <p className="theme-accent-text mb-1 text-xs font-black">Zed explains</p>
              {aiExplanations[question.id]}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <Frame
      resultId={resultId}
      title={`${isProvisional ? 'Your result' : `${percentage}%`} on ${result.subject || 'a quiz'}`}
      back={back}
    >
      <FinishCard
        focusTitle
        headingLevel={1}
        className="quiz-finish"
        name={firstName(userProfile)}
        percent={isProvisional ? undefined : percentage}
        title={isProvisional ? 'Your score isn’t final yet' : undefined}
        result={isProvisional ? `${marks} so far` : marks}
        line={line}
        facts={[result.subject, result.mode === 'exam' ? 'Exam' : 'Practice', timeLabel]}
        next={steps[0]}
        more={steps.slice(1, 3)}
        home={isLearner ? undefined : { label: 'Home', to: homePath }}
      >
        {/* One button: WhatsApp opens with the result already written and the
            learner picks their parent. Nothing is stored or sent by us. */}
        {!isProvisional && (
          <ShareWithParent
            label="Send to my parent"
            message={parentMessage}
            onShare={() => playClick()}
            className="lhx-btn lhx-btn-second lhx-btn-block quiz-share"
          />
        )}
        {syncState !== 'pending' && syncState !== 'failed' && (
          <p className="quiz-saved"><Icon as={Check} size="xs" /> Result saved to your history</p>
        )}
      </FinishCard>

      {/* The score above was worked out on this phone. While the server has
          not confirmed it yet (a weak network), say so plainly; the result
          is kept on the phone and sent when the network allows. */}
      {syncState === 'pending' && (
        <div role="status" className="quiz-note">
          📶 Your score is saved on this phone. It will be sent when your network is better.
        </div>
      )}
      {syncState === 'failed' && (
        <div role="status" className="quiz-note is-warn">
          We couldn’t send this result yet. It is kept on this phone, and ZedExams will try again next time you open it.
        </div>
      )}

      {topics.length > 0 && (
        <section className="quiz-cover-card quiz-topics">
          <h2>Your topics</h2>
          <ul>
            {topics.map(topic => (
              <li key={topic.topic}>
                <span>{topic.topic}</span>
                <b>{topic.correct} of {topic.total}</b>
                <i aria-hidden="true"><i className={topic.pct >= 70 ? 'is-good' : ''} style={{ width: `${topic.pct}%` }} /></i>
              </li>
            ))}
          </ul>
        </section>
      )}

      {questions.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowReview(current => !current)}
            aria-expanded={showReview}
            className="theme-card theme-border flex w-full items-center justify-between rounded-2xl border p-4 text-left font-black shadow-elev-sm hover:shadow-elev-md transition-all duration-fast ease-out"
          >
            <span className="flex items-center gap-2 text-display-md theme-text" style={{ fontSize: 16 }}>
              <Icon as={ListChecks} size="md" /> Review answers <span className="theme-text-muted text-sm font-bold">({questions.length})</span>
            </span>
            <Icon as={showReview ? ChevronUp : ChevronDown} size="md" className="theme-text-muted" />
          </button>
          {showReview && (
            <div className="mt-2 space-y-4 animate-slide-up">
              {sections.map(section => (
                section.kind === 'passage' ? (
                  <div key={section.id} className="theme-accent-bg theme-border space-y-3 rounded-[28px] border p-4">
                    <div className="theme-card theme-border rounded-2xl border p-4">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="theme-accent-bg theme-accent-text rounded-full px-3 py-1 text-xs font-black">
                          {section.passage.passageKind === 'map' ? 'Map Questions' : 'Comprehension Passage'}
                        </span>
                        <span className="theme-bg-subtle theme-text-muted rounded-full px-2.5 py-1 text-xs font-bold">{section.questions.length} question{section.questions.length === 1 ? '' : 's'}</span>
                      </div>
                      {section.passage.title && <p className="text-lg font-black">{section.passage.title}</p>}
                      {section.passage.instructions && (
                        <RichContent value={section.passage.instructions} className="theme-accent-text mt-1 text-sm font-bold" />
                      )}
                      {section.passage.imageUrl
                        ? <img src={section.passage.imageUrl} alt={section.passage.imageAlt || 'Passage illustration'} className="mt-3 max-h-72 w-full rounded-2xl object-contain" />
                        : section.passage.imageDiagram?.libraryKey
                          ? <div className="mt-3"><DiagramSvg libraryKey={section.passage.imageDiagram.libraryKey} params={section.passage.imageDiagram.params || {}} alt="Passage diagram" /></div>
                          : null}
                      <RichContent value={section.passage.passageText} className="mt-3 text-sm leading-7" />
                    </div>
                    {section.questions.map(renderQuestion)}
                  </div>
                ) : renderQuestion(section.question)
              ))}
            </div>
          )}
        </div>
      )}
    </Frame>
  )
}
