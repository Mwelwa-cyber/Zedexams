/**
 * TakeQuizPage — the Z-Study "Take a quiz" screen (2026-12), built from the
 * owner's Z-Study mockup ("Quiz", "QuizQuestion" and "QuizResults" on a
 * computer, "QuizPhone…" on a phone, light and Night). Opened from Home's
 * Study tools, inside the learner shell.
 *
 * Three steps on one page:
 *   1. Pick a subject (its picture) and a topic (the learner's own quiz score
 *      beside it, under 60% marked "Needs work"). "Mix of everything" is the
 *      first row and already picked, unless a link named a topic. Step 3,
 *      under the topics, holds 5, 10 or 20 and Start (in the page, not
 *      floating over the list); the subject and number are remembered on
 *      this phone.
 *   2. One question at a time, with the menu put away. Tapping an answer locks
 *      it: the pick turns green if right or red if not, the right answer is
 *      always green, and Z comes in under the answers with what was picked, the
 *      right answer, the explanation where the question has one, and Next. Only
 *      forward, never back. The way out is the cross at the top left; it asks
 *      once something is answered. Aa sets the text size.
 *   3. FinishCard: the score and the next step (`resultChoices`), then the
 *      questions that were missed with their right answers.
 *
 * A double tap never answers, skips or restarts anything (useTapGuard).
 *
 * The topic list is the grade's published NOTES (one topic per note, the
 * section number dropped) merged with the topic catalog. A topic with
 * past-paper questions an admin tagged (topicQuizIndex) draws those, read
 * from each paper's quiz as printed. A topic nobody has tagged yet draws the
 * multiple-choice questions of its own practice quiz (the one its note links
 * to) when this learner may open that quiz. Only when there is none does it
 * draw MIXED questions from that subject's past papers, and the screen says so
 * (`mixedLine`). Either way a learner without premium draws only on each
 * paper's free questions, and `markPaper` marks in the browser.
 *
 * A finished run is saved through `saveResult`, so it counts for the streak,
 * XP and week. A topic run files its marks under the topic, which is how My
 * progress reads a topic's score; a mixed run files none.
 *
 * WHAT THE MOCKUP HAS AND THIS DOES NOT: "{topic} went up from 45% to 70%".
 *
 * It is also the Quizzes destination (/quizzes, the old Navbar's Quizzes
 * tab and every "more quizzes" link). The authored quiz library moved to
 * /quizzes/all and stays one tap away at the foot of step 1.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../quiz/paperQuiz.css'
import './takeQuiz.css'
import { useAuth } from '../../../contexts/AuthContext'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import QuizTopBar from '../../../shared/components/QuizTopBar'
import FinishCard from '../../../shared/components/FinishCard'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ShareWithParent from '../../../shared/components/ShareWithParent'
import QuizReaction from '../../../shared/components/quizReaction/QuizReaction'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import useBackHandler, { useBackClosesPopup } from '../../../shared/hooks/useBackHandler.js'
import useTapGuard from '../../../shared/hooks/useTapGuard.js'
import { buildResultMessage } from '../../../shared/utils/parentShare.js'
import { useUnlockFlow } from '../../../services/entitlements'
import { useActivity } from '../../../services/entitlements/activity'
import { capture } from '../../../utils/analytics'
import { useLearnerDashboard, subjectPictureForSlug } from '../../learnerHome'
import { ReportMistakeButton } from '../../questionReports'
import QuestionCard from '../quiz/components/QuestionCard'
import { correctIndexOf, optionLetter, optionText, questionText } from '../quiz/lib/answerKey'
import { resolveCoaching } from '../quiz/lib/coaching'
import { markPaper } from '../quiz/lib/attemptMarking'
import { getTopicCatalog, getTopicIndex, loadTopicQuestions } from '../topics/topicQuizService'
import { pickTopicQuestions } from '../topics/topicQuizCore'
import { fetchLearnerNotes } from '../../notes'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { mergeTopicSubjects, subjectsFromNotes } from '../../../shared/utils/notesTopics.js'
import { loadMixedQuestions, loadMixedSubjects, loadPracticeQuestions, paperSubjectSlug } from './mixedQuestionsService'
import PaperOutline from '../components/viewer/PaperOutline'
import {
  subjectsForGrade, topicRows, countChoices, pickCount, startLine, scoreLabel,
  zSays, resultCounts, readPreselect, weakTopicLinks,
  mixedLine, resultPayload, practiceQuizzesByTopic, splitTopicRows, resultLine, mixedResultNote,
  mixRow, resultChoices, readLastPick, LAST_PICK_KEY, MIX_KEY, MIN_PRACTICE_QUESTIONS,
} from './takeQuizCore'

const STEP = { SETUP: 'setup', LOADING: 'loading', QUESTION: 'question', RESULTS: 'results' }

// Aa: Normal, Large, Largest. Only the question and its answers grow.
const TEXT_SIZES = [
  { label: 'Normal', scale: 1 },
  { label: 'Large', scale: 1.2 },
  { label: 'Largest', scale: 1.4 },
]

/** On <body> while a question is up: takeQuiz.css puts the learner menu away. */
const RUNNING_CLASS = 'zs-tq-running'

function lastPick() {
  try { return readLastPick(window.localStorage.getItem(LAST_PICK_KEY)) } catch { return readLastPick(null) }
}
function rememberPick(slug, count) {
  try { window.localStorage.setItem(LAST_PICK_KEY, JSON.stringify({ slug, count })) } catch { /* storage off: nothing remembered */ }
}

function firstName(profile) {
  const name = typeof profile?.displayName === 'string' ? profile.displayName.trim() : ''
  return name ? name.split(/\s+/)[0] : ''
}

function SubjectTile({ subject, on, onPick }) {
  const pic = subjectPictureForSlug(subject.slug)
  return (
    <button type="button" className={`zs-tq-subject ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={onPick}>
      {pic
        ? <img src={pic} alt="" width="48" height="48" decoding="async" />
        : <span className="zs-tq-subject-letter" aria-hidden="true">{(subject.subject || subject.slug).charAt(0)}</span>}
      <span className="zs-tq-subject-name">{subject.subject || subject.slug}</span>
    </button>
  )
}

/** Z under the answers once one is in (the mockup's speech bubble). */
function ZBubble({ question, chosen, correctIndex, index, last, onNext }) {
  const nextRef = useRef(null)
  const coaching = resolveCoaching({ question, selectedIndex: chosen, correctIndex })
  const options = Array.isArray(question?.options) ? question.options : []
  const said = zSays({
    correct: coaching.correct,
    chosenLetter: optionLetter(chosen),
    chosenText: optionText(options[chosen]).trim(),
  })
  const boxRef = useRef(null)
  // Next takes the focus, so a keyboard or screen-reader user lands on it, and
  // the page moves only as far as it takes to show the whole bubble.
  useEffect(() => {
    nextRef.current?.focus?.({ preventScroll: true })
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    boxRef.current?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }, [])
  const rightText = optionText(options[correctIndex]).trim()
  const why = coaching.why || question?.practiceWhy
  return (
    <div ref={boxRef} className={`zs-tq-z ${coaching.correct ? 'is-right' : 'is-again'}`} role="status" aria-live="polite">
      <div className="zs-tq-z-face">
        <QuizReaction character="zing" pose={coaching.correct ? 'celebrate' : 'oops'} seed={index} />
      </div>
      <div className="zs-tq-z-bubble">
        <p className="zs-tq-z-title">{said.title}</p>
        <p className="zs-tq-z-msg">{said.message}</p>
        {correctIndex != null && !coaching.correct && (
          <p className="zs-tq-z-right">
            <span className="zs-tq-z-badge">Right answer</span>
            <span>{optionLetter(correctIndex)}{rightText ? `, ${rightText}` : ''}</span>
          </p>
        )}
        {why && <p className="zs-tq-z-why">{why}</p>}
        <button ref={nextRef} type="button" className="lhx-btn lhx-btn-primary lhx-btn-block zs-tq-next" onClick={onNext}>
          {last ? 'See my score' : 'Next'}
        </button>
      </div>
    </div>
  )
}

function TopicButton({ row, on, scoresState, onPick }) {
  return (
    <li>
      <button
        type="button"
        className={`zs-tq-topic ${on ? 'is-on' : ''} ${row.locked ? 'is-locked' : ''}`}
        aria-pressed={row.locked ? undefined : on}
        onClick={onPick}
      >
        <span className="zs-tq-topic-name">{row.label}</span>
        {row.locked ? (
          <span className="zs-tq-topic-meta">🔒 Premium</span>
        ) : row.everything ? (
          <span className="zs-tq-topic-meta">All topics</span>
        ) : (
          <span className="zs-tq-topic-side">
            {row.needsWork && <span className="zs-tq-needs">Needs work</span>}
            <span className={`zs-tq-topic-score ${row.needsWork ? 'is-weak' : row.score >= 75 ? 'is-strong' : ''}`}>
              {scoreLabel(row.score, scoresState)}
            </span>
          </span>
        )}
      </button>
    </li>
  )
}

export default function TakeQuizPage() {
  const { currentUser, userProfile } = useAuth()
  const location = useLocation()
  const back = useBackTo('/dashboard')
  const { requestUnlock } = useUnlockFlow()
  const unlocked = useMemo(() => hasPremiumAccess(userProfile), [userProfile])
  const dashboard = useLearnerDashboard({ extras: true })
  // Runs finished on this visit, so the list shows the new score at once.
  const [mine, setMine] = useState([])
  const loadedScores = dashboard.data?.progress?.topicScores
  useEffect(() => { setMine([]) }, [loadedScores])
  const scores = useMemo(() => [...(loadedScores || []), ...mine], [loadedScores, mine])
  // `scoresFailed`: the page loaded, but the learner's results could not be read.
  const scoresFailed = dashboard.data ? dashboard.data.progress?.scoresFailed === true : Boolean(dashboard.error)
  const scoresState = scoresFailed ? 'failed' : !dashboard.data && dashboard.loading ? 'loading' : 'ready'
  const grade = userProfile?.grade ? String(userProfile.grade) : ''
  const { saveResult, getQuizzes } = useLearnerFirestore()

  const [catalog, setCatalog] = useState(null)
  const [catalogFailed, setCatalogFailed] = useState(false)
  const [notes, setNotes] = useState(null)
  // The grade's practice quizzes: null until they are read, [] on failure.
  const [quizzes, setQuizzes] = useState(null)
  const quizzesRead = useRef(Promise.resolve([]))
  const [showAll, setShowAll] = useState(false)
  const [runMixed, setRunMixed] = useState(false)
  const [step, setStep] = useState(STEP.SETUP)
  const [remembered] = useState(lastPick)
  // The subject the learner (or a link) chose; until then the page picks one, below.
  const [picked, setPicked] = useState('')
  // What the learner tapped; '' until then (see `pickedKey`).
  const [topicKey, setTopicKey] = useState('')
  const [count, setCount] = useState(remembered.count || 10)
  // Subjects with past papers to mix questions from: null until they are read.
  const [mixSubjects, setMixSubjects] = useState(null)
  const [asking, setAsking] = useState(false)
  // "Practise this topic again" keeps the score on screen while it loads.
  const [againLoading, setAgainLoading] = useState(false)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [marked, setMarked] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [textSize, setTextSize] = useState(0)
  const [sizeOpen, setSizeOpen] = useState(false)
  // Escape closes the little text size menu, which is also how the phone's
  // Back closes it (backHandlerCore).
  useEffect(() => {
    if (!sizeOpen) return undefined
    const onKey = (event) => { if (event.key === 'Escape') setSizeOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sizeOpen])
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

  // The grade's published notes name the topics. Never throws: [] on failure.
  useEffect(() => {
    let cancelled = false
    if (!grade) { setNotes([]); return undefined }
    fetchLearnerNotes({ grade })
      .then((list) => { if (!cancelled) setNotes(Array.isArray(list) ? list : []) })
      .catch(() => { if (!cancelled) setNotes([]) })
    return () => { cancelled = true }
  }, [grade])

  // The practice quizzes, read once a visit (the list /quizzes/all shows).
  useEffect(() => {
    let cancelled = false
    quizzesRead.current = grade
      ? Promise.resolve(getQuizzes({ grade }))
        .then((list) => (Array.isArray(list) ? list : []))
        .catch((err) => { console.warn('take a quiz: practice quizzes unreadable', err?.code || err); return [] })
      : Promise.resolve([])
    // Never rejects: a failed read is already [].
    quizzesRead.current.then((list) => { if (!cancelled) setQuizzes(list) }).catch(() => {})
    return () => { cancelled = true }
  }, [grade, getQuizzes])

  useEffect(() => {
    let cancelled = false
    // Never rejects: an empty set just means no "Mix of everything".
    Promise.resolve(grade ? loadMixedSubjects({ grade }) : new Set())
      .then((set) => { if (!cancelled) setMixSubjects(set) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [grade])

  const subjects = useMemo(
    () => mergeTopicSubjects(subjectsForGrade(catalog, grade), subjectsFromNotes(notes || [])),
    [catalog, grade, notes],
  )
  // Ready once both lists have answered; a failed catalog still leaves the notes.
  const listsReady = (Boolean(catalog) || catalogFailed) && notes !== null

  // A link from elsewhere (a weak topic's Practise) opens on its subject and topic.
  // Applied once per visit to the link (`location.key`, so tapping a link to the
  // URL already open counts). The notes and the catalog arrive separately: the
  // second list may still fill in a topic the first did not have, but never
  // after the learner has picked for themselves or started.
  const preselect = useMemo(() => readPreselect(location.search), [location.search])
  const linkRef = useRef({ visit: null, open: false })
  // Before the screen is painted, so another subject never shows first.
  useLayoutEffect(() => {
    if (!subjects.length) return
    if (linkRef.current.visit !== location.key) {
      linkRef.current = { visit: location.key, open: Boolean(preselect.slug) }
    }
    const want = linkRef.current.open ? subjects.find((s) => s.slug === preselect.slug) : null
    if (want) {
      const hasTopic = want.topics.some((t) => t.key === preselect.key)
      setPicked(want.slug)
      setTopicKey(hasTopic ? preselect.key : '')
      setStep(STEP.SETUP)
      if (hasTopic || !preselect.key) linkRef.current.open = false
    }
  }, [subjects, preselect, location.key])

  // Worked out as the page draws, not stored: the notes and the catalog arrive
  // separately, and a subject stored from the first would stay when the second
  // brings the one picked last time.
  const slug = [picked, remembered.slug].find((one) => subjects.some((s) => s.slug === one)) || subjects[0]?.slug || ''

  const subject = subjects.find((s) => s.slug === slug) || null
  const rows = useMemo(
    () => topicRows(subject, {
      unlocked,
      scores,
      practice: practiceQuizzesByTopic(quizzes, { slug: subject?.slug, unlocked, slugOf: paperSubjectSlug }),
    }),
    [subject, unlocked, scores, quizzes],
  )
  const mix = subject && mixSubjects?.has(subject.slug) ? mixRow() : null
  // "Mix of everything" is picked to begin with, but never in place of a topic
  // a link asked for.
  const linkNamedTopic = Boolean(preselect.key) && preselect.slug === slug
  const pickedKey = topicKey || (mix && !linkNamedTopic ? MIX_KEY : '')
  const shown = splitTopicRows(rows, { showAll, picked: pickedKey })
  const topic = pickedKey === MIX_KEY ? mix : rows.find((r) => r.key === pickedKey && !r.locked) || null
  const choices = countChoices(topic?.usable || 0)
  const chosenCount = topic ? pickCount(count, topic.usable) : 0
  // Not said until the quizzes are in: the topic may have its own.
  const willMix = Boolean(topic?.mixed) && (quizzes !== null || Boolean(topic?.everything))

  // `again`: from the results, which stay up until the questions are in.
  const start = useCallback(async ({ again = false } = {}) => {
    if (!subject || !topic) return
    if (again) setAgainLoading(true)
    else setStep(STEP.LOADING)
    setLoadFailed(false)
    rememberPick(subject.slug, count)
    try {
      let loaded = []
      let mixed = false
      if (topic.everything) {
        mixed = true
        loaded = await loadMixedQuestions({ grade, slug: subject.slug, count: chosenCount, unlocked })
      } else if (topic.mixed || topic.practiceQuizId) {
        // Start can be tapped before the quizzes have arrived, so wait for them.
        const own = practiceQuizzesByTopic(await quizzesRead.current, { slug: subject.slug, unlocked, slugOf: paperSubjectSlug })
          .get(topic.key)
        if (own) {
          loaded = await loadPracticeQuestions({ quizId: own.id, count: Math.min(chosenCount, own.count) })
            .catch((err) => { console.warn('take a quiz: practice quiz unreadable', err?.code || err); return [] })
        }
        if (loaded.length < MIN_PRACTICE_QUESTIONS) {
          mixed = true
          loaded = await loadMixedQuestions({ grade, slug: subject.slug, count: chosenCount, unlocked })
        }
      } else {
        const index = await getTopicIndex(grade, subject.slug)
        const entry = index?.topics?.find((t) => t.key === topic.key)
        const picked = pickTopicQuestions(entry?.refs || [], { count: chosenCount, unlocked })
        loaded = await loadTopicQuestions(picked)
      }
      if (!loaded.length) throw new Error('no questions')
      setQuestions(loaded)
      setAnswers({})
      setCurrentIndex(0)
      setMarked(null)
      setRunMixed(mixed)
      setStep(STEP.QUESTION)
      capture('take_quiz_started', { grade, subject: subject.slug, topic: topic.key, count: loaded.length, unlocked, mixed })
    } catch (err) {
      console.warn('take a quiz: questions unreadable', err)
      setLoadFailed(true)
      if (!again) setStep(STEP.SETUP)
    } finally {
      setAgainLoading(false)
    }
  }, [subject, topic, grade, count, chosenCount, unlocked])

  const question = questions[currentIndex] || null
  const chosen = question ? answers[question.id] : undefined
  const answered = Number.isInteger(chosen)
  const correctIndex = useMemo(() => (answered && question ? correctIndexOf(question) : null), [answered, question])
  const last = currentIndex >= questions.length - 1
  const answeredCount = Object.keys(answers).length

  // Once for each new thing under the finger: a question, its Next, the score.
  const ready = useTapGuard(step === STEP.QUESTION ? `${question?.id}:${answered}` : step)

  // Each question, and the score, begins at the top of the page.
  useEffect(() => {
    if (step === STEP.QUESTION || step === STEP.RESULTS) topRef.current?.scrollIntoView?.({ block: 'start' })
  }, [step, currentIndex])

  useEffect(() => {
    if (step !== STEP.QUESTION) return undefined
    document.body.classList.add(RUNNING_CLASS)
    return () => document.body.classList.remove(RUNNING_CLASS)
  }, [step])

  const choose = useCallback((index) => {
    if (!ready() || !question || Number.isInteger(answers[question.id])) return
    setAnswers((prev) => ({ ...prev, [question.id]: index }))
  }, [ready, question, answers])

  const next = useCallback(() => {
    if (!ready()) return
    if (!last) {
      setCurrentIndex((i) => i + 1)
      return
    }
    const out = markPaper({ questions, answers })
    setMarked(out)
    setStep(STEP.RESULTS)
    capture('take_quiz_finished', { grade, subject: slug, topic: topic?.key || '', right: out.right, total: out.total, mixed: runMixed })
    // Saved like every quiz, so it counts for the streak, XP and My progress.
    // Never blocks the score: a failed save is logged and the outbox retries.
    const payload = resultPayload({
      uid: currentUser?.uid,
      grade,
      subjectName: subject?.subject,
      topicLabel: topic?.everything ? '' : topic?.label,
      mixed: runMixed,
      marked: out,
    })
    if (payload && Object.keys(payload.topicScores).length) {
      setMine((prev) => [...prev, { subject: slug, topic: topic.label, correct: payload.score, total: payload.totalMarks }])
    }
    if (payload) {
      Promise.resolve()
        .then(() => saveResult(payload))
        .catch((err) => console.warn('take a quiz: result not saved', err?.code || err))
    }
  }, [ready, last, questions, answers, grade, slug, runMixed, currentUser, subject, topic, saveResult])

  const stop = useCallback(() => {
    setAsking(false)
    setLoadFailed(false)
    setStep(STEP.SETUP)
    setQuestions([])
    setAnswers({})
    setCurrentIndex(0)
  }, [])
  // No race invite, reminder or offer opens over a question.
  useActivity('quiz_active', step === STEP.QUESTION)
  const leave = () => (answeredCount ? setAsking(true) : stop())
  // The phone's own Back asks the same question as the cross.
  useBackHandler(step === STEP.QUESTION && answeredCount > 0 && !asking, () => setAsking(true), { web: true })
  useBackClosesPopup(asking)

  const again = useMemo(() => {
    if (!marked) return []
    return marked.rows
      .map((row, i) => ({ row, question: questions[i] }))
      .filter(({ row }) => !row.correct)
  }, [marked, questions])

  const practise = useMemo(
    () => weakTopicLinks(dashboard.data?.weakTopics, subjects, { exclude: { slug, key: topicKey }, unlocked }),
    [dashboard.data?.weakTopics, subjects, slug, topicKey, unlocked],
  )

  const topicButton = (row) => (
    <TopicButton
      key={row.key}
      row={row}
      on={row.key === pickedKey}
      scoresState={scoresState}
      onPick={() => {
        if (row.locked) { requestUnlock('FULL_ACCESS', { screen: 'take-quiz' }); return }
        linkRef.current.open = false
        setTopicKey(row.key)
      }}
    />
  )

  // The end of a run: the best next step first.
  const actions = {
    read: topic?.noteId && { label: `Read the note on ${topic.label}`, to: `/notes/${encodeURIComponent(topic.noteId)}` },
    again: {
      label: againLoading ? 'Getting your questions…' : topic?.everything ? 'Mix again' : 'Practise this topic again',
      onClick: () => { if (ready()) start({ again: true }) },
      disabled: againLoading,
      'aria-busy': againLoading || undefined,
    },
    other: { label: 'Try another quiz', onClick: () => { if (ready()) stop() } },
  }
  if (actions.read) actions.read.onClick = (event) => { if (!ready()) event.preventDefault() }
  const [nextStep, ...otherSteps] = marked
    ? resultChoices({ percent: marked.percent, hasNote: Boolean(topic?.noteId), mixed: runMixed && !topic?.everything }).map((id) => actions[id])
    : []

  return (
    <div className="zs-tq" ref={topRef}>
      <SeoHelmet title="Take a quiz" path="/take-quiz" noIndex />
      {step !== STEP.QUESTION && <LearnerPageTop back={back} title="Take a quiz" />}

      {(step === STEP.SETUP || step === STEP.LOADING) && (
        <div className="zs-tq-setup">
          {catalogFailed && !subjects.length && listsReady && <p className="zs-tq-note" role="status">We could not load the quizzes just now. Please try again.</p>}
          {!listsReady && !subjects.length && <PaperOutline kind="list" label="Loading…" />}
          {listsReady && !catalogFailed && !subjects.length && (
            <p className="zs-tq-note" role="status">Quizzes by topic for your grade are coming soon.</p>
          )}

          {subjects.length > 0 && (
            <>
              <section className="zs-tq-card" aria-labelledby="zs-tq-s1">
                <h2 id="zs-tq-s1" className="zs-tq-step">1. Pick a subject</h2>
                <div className="zs-tq-subjects">
                  {subjects.map((s) => (
                    <SubjectTile
                      key={s.slug}
                      subject={s}
                      on={s.slug === slug}
                      onPick={() => { linkRef.current.open = false; setPicked(s.slug); setTopicKey(''); setShowAll(false) }}
                    />
                  ))}
                </div>
              </section>

              <section className="zs-tq-card" aria-labelledby="zs-tq-s2">
                <h2 id="zs-tq-s2" className="zs-tq-step">2. Pick a topic</h2>
                {mix && <ul className="zs-tq-topics">{topicButton(mix)}</ul>}
                {shown.weak.length > 0 && (
                  <>
                    <h3 className="zs-tq-sub">Work on these first</h3>
                    <ul className="zs-tq-topics">{shown.weak.map(topicButton)}</ul>
                    {shown.rest.length > 0 && <h3 className="zs-tq-sub">More topics</h3>}
                  </>
                )}
                <ul className="zs-tq-topics">{shown.rest.map(topicButton)}</ul>
                {shown.hidden > 0 && (
                  <button type="button" className="zs-tq-showall" onClick={() => setShowAll(true)}>
                    Show all {rows.length} topics
                  </button>
                )}
              </section>

              {/* Step 3, in the page under the topics. On a phone it no longer
                  floats over the list; on a computer it stays in view beside it. */}
              <section className={`zs-tq-card zs-tq-startbar ${topic ? 'is-on' : ''}`} aria-labelledby="zs-tq-s3">
                <h2 id="zs-tq-s3" className="zs-tq-step">3. How many questions?</h2>
                {loadFailed && <p className="zs-tq-note" role="status">We could not load this quiz just now. Please try again.</p>}
                {willMix && !topic.everything && <p className="zs-tq-mixed" role="note">{mixedLine(subject?.subject)}</p>}
                <p className="zs-tq-start-line">
                  {topic
                    ? startLine({ count: chosenCount, topicLabel: topic.label, mixedSubject: willMix ? subject?.subject : '' })
                    : 'Pick a topic to start.'}
                </p>
                <div className="zs-tq-startrow">
                  <div className="zs-tq-counts" role="group" aria-label="How many questions?">
                    {choices.map((c) => (
                      <button
                        key={c.count}
                        type="button"
                        className={`zs-tq-count ${topic && c.count === chosenCount ? 'is-on' : ''}`}
                        aria-pressed={Boolean(topic) && c.count === chosenCount}
                        aria-label={`${c.count} questions`}
                        disabled={!topic || !c.enabled}
                        onClick={() => setCount(c.count)}
                      >
                        {c.count}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="lhx-btn lhx-btn-primary zs-tq-start"
                    disabled={!topic || step === STEP.LOADING}
                    aria-busy={step === STEP.LOADING || undefined}
                    onClick={() => start()}
                  >
                    {step === STEP.LOADING ? 'Loading' : 'Start quiz'}
                  </button>
                </div>
              </section>
            </>
          )}

          <p className="zs-tq-more">
            <Link to="/quizzes/all" className="lhx-btn lhx-btn-quiet">All quizzes</Link>
          </p>
        </div>
      )}

      {step === STEP.QUESTION && question && (
        <div className="zs-tq-run">
          <QuizTopBar current={currentIndex + 1} total={questions.length} onLeave={leave}>
            <div className="zs-tq-size">
              <button
                type="button"
                className={`zs-tq-aa ${sizeOpen || textSize ? 'is-on' : ''}`}
                aria-haspopup="true"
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
          </QuizTopBar>
          <div className="zs-tq-run-what">
            <p>
              <span className="zs-tq-run-subject">{subject?.subject}</span>
              <span className="zs-tq-run-topic">{topic?.label}</span>
            </p>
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
          {runMixed && !topic?.everything && <p className="zs-tq-mixed" role="note">{mixedLine(subject?.subject)}</p>}

          <div className="pq zs-tq-q" style={{ '--pq-fs': TEXT_SIZES[textSize].scale }}>
            <span className="zs-tq-qbadge" aria-hidden="true">Q{currentIndex + 1}</span>
            <QuestionCard
              key={`card:${question.id}`}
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
                key={`z:${question.id}`}
                question={question}
                chosen={chosen}
                correctIndex={correctIndex}
                index={currentIndex}
                last={last}
                onNext={next}
              />
            )}
          </div>
          <ConfirmDialog
            open={asking}
            emphasis="cancel"
            variant="primary"
            title="Leave this quiz?"
            message="Your answers so far will not be saved."
            confirmLabel="Leave"
            cancelLabel="Keep going"
            onConfirm={stop}
            onCancel={() => setAsking(false)}
          />
        </div>
      )}

      {step === STEP.RESULTS && marked && (
        <div className="zs-tq-results">
          <FinishCard
            focusTitle
            name={firstName(userProfile)}
            percent={marked.percent}
            seed={marked.right}
            result={resultLine({ marked, topicLabel: topic?.label, mixed: runMixed, subjectName: subject?.subject })}
            facts={[resultCounts(marked).again > 0 && `${resultCounts(marked).again} to look at again`]}
            next={nextStep}
            more={otherSteps}
          >
            {loadFailed && <p className="zs-tq-note" role="status">We could not load this quiz just now. Please try again.</p>}
            {runMixed && <p className="zs-tq-score-note">{mixedResultNote(topic?.everything ? '' : topic?.label)}</p>}
            <ShareWithParent
              className="lhx-btn lhx-btn-second lhx-btn-block zs-tq-share"
              message={buildResultMessage({
                subject: subject?.subject,
                correct: marked.right,
                total: marked.total,
                percentage: marked.percent,
                weakTopic: !runMixed && marked.percent < 70 ? topic?.label : undefined,
              })}
            />
          </FinishCard>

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
                    <Link className="lhx-btn lhx-btn-second lhx-btn-sm" to={p.to} aria-label={`Practise ${p.label}`}>Practise</Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

        </div>
      )}
    </div>
  )
}
