import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronUp, RotateCcw, ListChecks, Sparkles, Check, Volume2, VolumeX, BookOpen, Target } from '../../../shared/components/icons'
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
import Skeleton from '../../../shared/components/Skeleton'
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
import '../quizTheme.css'
import { useGoBack } from '../../../shared/hooks/useGoBack'
import ErrorState from '../../../shared/components/ErrorState'

// A learner "passes" at 50% — the same threshold that plays the success
// chime — so the visual celebration and the audio stay in sync.
const PASS_THRESHOLD = 50

// Pass-state celebration: a one-shot confetti burst of festive emoji around
// the score card. Pure decoration, so it's aria-hidden + pointer-events-none,
// and skipped entirely for learners who prefer reduced motion. Each piece
// reuses the existing `animate-star-burst` keyframe with a staggered delay so
// they pop in around the ring rather than all at once.
const CELEBRATION_PIECES = [
  { emoji: '🎉', top: '5%',  left: '8%',  delay: 0,   size: 'text-2xl' },
  { emoji: '⭐', top: '1%',  left: '31%', delay: 90,  size: 'text-lg' },
  { emoji: '✨', top: '8%',  left: '53%', delay: 150, size: 'text-xl' },
  { emoji: '🎊', top: '3%',  left: '88%', delay: 60,  size: 'text-2xl' },
  { emoji: '⭐', top: '33%', left: '4%',  delay: 200, size: 'text-xl' },
  { emoji: '✨', top: '30%', left: '93%', delay: 260, size: 'text-lg' },
  { emoji: '⭐', top: '57%', left: '12%', delay: 320, size: 'text-lg' },
  { emoji: '🎉', top: '55%', left: '86%', delay: 360, size: 'text-2xl' },
]

function Celebration() {
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reducedMotion) return null
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden="true">
      {CELEBRATION_PIECES.map((piece, index) => (
        <span
          key={index}
          className={`absolute ${piece.size} animate-star-burst`}
          style={{ top: piece.top, left: piece.left, animationDelay: `${piece.delay}ms` }}
        >
          {piece.emoji}
        </span>
      ))}
    </div>
  )
}

function ScoreCircle({ percentage }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (percentage / 100) * circumference
  // The palette's own semantic INKS, not the bright solids beside them.
  // The ring is a graphical object drawn inside `var(--border)`, so WCAG
  // 1.4.11's 3:1 applies against that track — and the three hexes this
  // replaces measured 2.69, 1.56 and 3.94 against it, the amber band
  // being all but invisible. The inks clear it in both looks (4.4–5.0
  // light, 6.0–6.9 Night) and follow the theme rather than ignoring it.
  const color = percentage >= 70 ? 'var(--success-fg)'
    : percentage >= 50 ? 'var(--warning-fg)'
      : 'var(--danger-fg)'

  return (
    <div className="animate-score-draw relative mx-auto h-36 w-36">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--border)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-black" style={{ color }}>{percentage}%</span>
        <span className="theme-text-muted text-xs font-bold">SCORE</span>
      </div>
    </div>
  )
}

export default function QuizResultsV2() {
  const { resultId } = useParams()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const { getResultById, getQuestions, getQuizById } = useFirestore()
  const homePath = getRoleLandingPath(userProfile)
  const goBack = useGoBack('/quizzes')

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
  const { isMuted, toggleMute, playClick, playFinish, primeSounds } = useSoundEffects()
  // Up next: the note and the topic quiz for this result's weakest topic.
  // Null until something specific is found, and it stays null when nothing is.
  const [upNext, setUpNext] = useState(null)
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
      const [quizDoc, questionDocs] = await Promise.all([
        getQuizById(resultDoc.quizId, { preferCache: true }),
        getQuestions(resultDoc.quizId, { preferCache: true }),
      ])
      const built = buildQuizDisplaySections(questionDocs, quizDoc?.passages || [])
      setSections(built.sections)
      setQuestions(built.questions)
      setLoading(false)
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
  useEffect(() => {
    setUpNext(null)
    if (!result) return undefined
    const provisional = result.gradingStatus === 'pending' || result.scoreStatus === 'provisional'
    if (provisional || !pickWeakTopic(result.topicScores)) return undefined
    let stale = false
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
    }).catch(() => {})
    return () => { stale = true }
  }, [result, unlocked])

  function openUpNext(destination, path) {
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
      <div className="quiz-proto theme-bg min-h-screen px-4 py-10 pb-28 md:pb-10">
        <SeoHelmet title="Quiz results" path={`/results/${resultId}`} noIndex />
        <div className="mx-auto max-w-xl space-y-4">
          <div className="theme-card theme-border rounded-3xl border p-6 text-center shadow-elev-md">
            <Skeleton shape="circle" size={144} className="mx-auto" />
            <div className="mx-auto mt-4 max-w-[50%]"><Skeleton height={22} /></div>
            <div className="mx-auto mt-2 max-w-[72%]"><Skeleton height={14} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="theme-card theme-border rounded-2xl border p-3">
                <Skeleton height={16} />
                <div className="mt-2"><Skeleton height={10} width="60%" /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!result && loadError) {
    return (
      <div className="quiz-proto theme-bg flex min-h-screen items-center justify-center p-4">
        <SeoHelmet title="Quiz results" path={`/results/${resultId}`} noIndex />
        <ErrorState
          error={loadError}
          online={typeof navigator !== 'undefined' ? navigator.onLine : undefined}
          inline
          onRetry={() => window.location.reload()}
          onGoBack={() => navigate(homePath)}
        />
      </div>
    )
  }

  if (!result) {
    return (
      <div className="quiz-proto theme-bg flex min-h-screen items-center justify-center p-4">
        <SeoHelmet title="Result not found" path={`/results/${resultId}`} noIndex />
        <div className="theme-text text-center">
          <div className="mb-3 text-5xl" aria-hidden="true">😕</div>
          <p className="text-display-md text-danger">Result not found</p>
          <div className="mt-4 inline-flex">
            <Button variant="primary" size="md" onClick={() => navigate(homePath)}>Home</Button>
          </div>
        </div>
      </div>
    )
  }

  const percentage = result.percentage ?? 0
  // Gate 1: a provisional result (a text answer was still awaiting AI marking
  // at submit) shows its partial percentage with an honest "not final" caveat.
  const isProvisional = result.gradingStatus === 'pending' || result.scoreStatus === 'provisional'
  const pendingCount = Array.isArray(result.pendingQuestionIds) ? result.pendingQuestionIds.length : 0
  const message = percentage >= 80
    ? { emoji: '🏆', text: 'Excellent!', sub: 'You really know your stuff!' }
    : percentage >= 60
      ? { emoji: '👏', text: 'Good Job!', sub: 'Keep practicing to improve!' }
      : percentage >= 40
        ? { emoji: '💪', text: 'Getting There!', sub: 'Review the topics below to do better next time.' }
        : { emoji: '📖', text: 'Keep Practicing!', sub: 'Every attempt makes you stronger.' }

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
  const timeLabel = timeSpent === null
    ? '—'
    : `${Math.floor(timeSpent / 60)}m ${timeSpent % 60}s`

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
                  optionIndex === question.correctAnswer ? 'bg-green-50 font-bold text-green-700'
                    : optionIndex === userAnswer && !correct ? 'bg-red-50 text-red-600 line-through'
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
              <p className="text-green-700">Expected answer: <span className="font-bold">{answerToText(question, question.correctAnswer)}</span></p>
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
    // `quiz-proto` paints the page in the learner palette (quizTheme.css).
    // The page used to sit under the legacy Navbar and outside that scope,
    // so the score card took the old cream reading theme; since 2026-12-20
    // it is a full page of its own with a back row, like the runner.
    <div className="quiz-proto theme-bg min-h-screen">
    <div className="theme-text mx-auto max-w-4xl px-4 py-6 pb-28 lg:pb-8 animate-slide-up">
      <SeoHelmet
        title={`${result.percentage ?? 0}% on ${result.subject || 'a quiz'}`}
        path={`/results/${resultId}`}
        noIndex
      />
      <div className="quiz-results-back-row mb-3">
        <button type="button" onClick={goBack} className="quiz-results-back">
          <Icon as={ChevronLeft} size="sm" /> Quizzes
        </button>
      </div>
      <div className="theme-card theme-border relative mb-4 rounded-3xl border p-6 text-center shadow-elev-lg">
        {percentage >= PASS_THRESHOLD && <Celebration />}
        <button
          type="button"
          onClick={() => { primeSounds(); toggleMute() }}
          aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          aria-pressed={isMuted}
          title={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="theme-text-muted hover:theme-text absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full border theme-border transition-colors duration-fast"
        >
          <Icon as={isMuted ? VolumeX : Volume2} size="sm" />
        </button>
        <ScoreCircle percentage={percentage} />
        <div className="mb-1 mt-3 text-4xl animate-pop" aria-hidden="true">{message.emoji}</div>
        <h1 className="text-display-xl theme-text">{message.text}</h1>
        <p className="theme-text-muted text-body mt-1">{message.sub}</p>
      </div>

      {/* The score above was worked out on this phone. While the server has
          not confirmed it yet (a weak network), say so plainly; the result
          is kept on the phone and sent when the network allows. */}
      {syncState === 'pending' && (
        <div role="status" className="theme-card theme-border mb-4 rounded-2xl border p-3 text-center text-sm theme-text-muted">
          📶 Your score is saved on this phone. It will be sent when your network is better.
        </div>
      )}
      {syncState === 'failed' && (
        <div role="status" className="mb-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-center text-sm text-amber-900">
          We couldn’t send this result yet. It is kept on this phone, and ZedExams will try again next time you open it.
        </div>
      )}

      {/* Gate 1: a provisional attempt still has answers awaiting AI marking.
          Be honest that this percentage is not final rather than presenting an
          inflated partial mark as the settled score. */}
      {isProvisional && (
        <div className="mb-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-center text-amber-900">
          <p className="text-body font-bold">⏳ This score isn’t final yet</p>
          <p className="text-sm mt-1">
            {pendingCount > 0
              ? `${pendingCount} answer${pendingCount === 1 ? '' : 's'} couldn’t be marked just yet.`
              : 'Some answers couldn’t be marked just yet.'}{' '}
            Your percentage will update once they’re marked — it won’t go down because of this.
          </p>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 stagger">
        {[
          { label: 'Score', value: `${result.score}/${result.totalMarks}` },
          { label: 'Mode', value: result.mode === 'exam' ? '🏆 Exam' : '🌱 Practice' },
          { label: 'Time', value: timeLabel },
          { label: 'Grade', value: `Grade ${result.grade}` },
        ].map(stat => (
          <div key={stat.label} className="theme-card theme-border rounded-2xl border p-3 text-center shadow-elev-sm animate-slide-in-soft">
            <div className="text-display-md theme-text leading-tight" style={{ fontSize: 16 }}>{stat.value}</div>
            <div className="text-eyebrow mt-1">{stat.label}</div>
          </div>
        ))}
      </div>

      {topics.length > 0 && (
        <div className="theme-card theme-border mb-4 rounded-2xl border p-4 shadow-elev-md">
          <h2 className="text-display-md theme-text mb-3 flex items-center gap-2">
            <span aria-hidden="true">📊</span> Topic breakdown
          </h2>
          <div className="space-y-2.5">
            {topics.map(topic => (
              <div key={topic.topic}>
                <div className="mb-0.5 flex justify-between text-sm">
                  <span className="font-bold">{topic.topic}</span>
                  <span className={`font-black ${topic.pct >= 70 ? 'text-green-600' : topic.pct >= 50 ? 'text-yellow-600' : 'text-red-600'}`}>
                    {topic.correct}/{topic.total} ({topic.pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--border)]">
                  <div className={`h-2.5 rounded-full ${topic.pct >= 70 ? 'bg-green-500' : topic.pct >= 50 ? 'bg-yellow-400' : 'bg-red-500'}`} style={{ width: `${topic.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {questions.length > 0 && (
        <div className="mb-4">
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

      {upNext && (
        <section
          className="theme-card theme-border mb-4 rounded-2xl border p-4 shadow-elev-md"
          aria-labelledby="quiz-up-next-title"
          data-testid="quiz-up-next"
        >
          <p className="text-eyebrow">Up next</p>
          <h2 id="quiz-up-next-title" className="text-display-md theme-text mt-1">
            Work on {upNext.topic}
          </h2>
          <p className="theme-text-muted mt-1 text-sm font-bold">
            You got {upNext.correct} of {upNext.total} on this topic.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {upNext.note && (
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={() => openUpNext('note', `/notes/${upNext.note.id}`)}
                leadingIcon={<Icon as={BookOpen} size="sm" />}
              >
                Read the note
              </Button>
            )}
            {upNext.quiz && (
              <Button
                variant={upNext.note ? 'secondary' : 'primary'}
                size="md"
                fullWidth
                onClick={() => openUpNext('topic_quiz', upNext.quiz.path)}
                leadingIcon={<Icon as={Target} size="sm" />}
              >
                Practise past-paper questions
              </Button>
            )}
          </div>
        </section>
      )}

      <div className="flex gap-3">
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          onClick={() => { playClick(); navigate(`/quiz/${result.quizId}`) }}
          leadingIcon={<Icon as={RotateCcw} size="sm" />}
        >
          Try again
        </Button>
        <Button
          variant={upNext ? 'secondary' : 'primary'}
          size="lg"
          fullWidth
          onClick={() => { playClick(); navigate('/quizzes/all') }}
          leadingIcon={<Icon as={ListChecks} size="sm" />}
        >
          More quizzes
        </Button>
      </div>
      <div className="mt-3 flex flex-col items-center gap-2">
        <span className="bg-success-subtle text-success inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold">
          <Icon as={Check} size="xs" /> Result saved to your history
        </span>
        {/* One button: WhatsApp opens with the result already written and the
            learner picks their parent. Nothing is stored or sent by us. */}
        {!isProvisional && (
          <ShareWithParent
            message={parentMessage}
            onShare={() => playClick()}
          />
        )}
      </div>
    </div>
    </div>
  )
}
