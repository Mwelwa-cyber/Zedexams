/**
 * §2 and §3 — the runner. One component, two modes.
 *
 * The chrome is shared and the DIFFERENCES are all data-driven off
 * `MODE_RULES`: the clock renders when the mode has one, the review grid in
 * both (practice can only open questions up to the first unanswered one),
 * the coaching panel when feedback is instant. Two
 * components would have been easier to write and would have drifted by the
 * second change — an exam and a practice run are the same paper and have to
 * feel like it.
 *
 * ── The three things this screen guarantees ──────────────────────────────
 *
 * 1. **The clock is never counted down.** `secondsLeft` is recomputed from the
 *    attempt's `expiresAt` on every tick and on every wake. A phone that slept
 *    for twenty minutes wakes to a clock twenty minutes shorter, because that
 *    is what happened.
 * 2. **Answers persist as they are given.** Every tap writes locally and
 *    debounces to the server. Nothing is held in memory until submit.
 * 3. **Only the exit sheet's red button ends an exam.** `beforeunload` warns;
 *    going through with it lands back here. Backgrounding, rotating,
 *    reloading and "Leave for now" all resume.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import useBackHandler from '../../../../shared/hooks/useBackHandler'
import SoundToggle from '../../../../shared/components/SoundToggle'
import useSoundEffects from '../../../../hooks/useSoundEffects'
import { clockCue, streakCue } from '../../../../utils/soundEffects'
import { QUIZ_MODE, isExam } from '../lib/quizModes'
import { formatClock, remainingSeconds, timerTone } from '../lib/examClock'
import { buildGrid, gridSummary, isLastQuestion, nextIndex, prevIndex, submitSheetLines } from '../lib/reviewGrid'
import { resolveCoaching, shouldCelebrateStreak } from '../lib/coaching'
import { resumeIndex } from '../lib/practiceSession'
import { correctIndexOf } from '../lib/answerKey'
import FreeSetMeter from '../../components/FreeSetMeter'
import QuestionCard from './QuestionCard'
import CoachingPanel from './CoachingPanel'
import { Confetti, StreakPop } from './Celebration'
import { ExitSheet, ReviewGridSheet, SubmitSheet } from './QuizSheets'
import { preloadImages } from '../lib/preloadImages'
import { upcomingTickPageUrls } from '../../../../utils/tickPageCore'
import { IconAa, IconBack, IconClock, IconFlag, IconGrid, IconNext, IconPrev, IconRefresh } from './QuizIcons'
import { ReportMistakeButton } from '../../../questionReports'

const FONT_STEPS = [1, 1.15, 1.3, 0.9]

/** "14:32" on the learner's own clock: when the exam's time runs out. */
function endTime(expiresAtMs, offsetMs) {
  const at = Number(expiresAtMs) - (Number(offsetMs) || 0)
  if (!(Number(expiresAtMs) > 0)) return ''
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/**
 * The live clock.
 *
 * Its own component so the whole runner does not re-render once a second —
 * on a 60-question paper that would re-render every option row sixty times a
 * minute on a phone that cannot spare it.
 */
function ExamClock({ expiresAtMs, offsetMs, onExpire, marking = false }) {
  const [seconds, setSeconds] = useState(() => remainingSeconds({ expiresAtMs, nowMs: Date.now(), offsetMs }))
  const firedRef = useRef(false)
  // Tick for each of the last 5 seconds and Time up at zero, once per second
  // value — a re-read on wake that lands on the same second stays quiet.
  const { playCue } = useSoundEffects()
  const lastCueSecond = useRef(null)
  useEffect(() => {
    if (lastCueSecond.current === seconds) return
    lastCueSecond.current = seconds
    const cue = clockCue(seconds)
    if (cue) playCue(cue)
  }, [seconds, playCue])

  useEffect(() => {
    function read() {
      const left = remainingSeconds({ expiresAtMs, nowMs: Date.now(), offsetMs })
      setSeconds(left)
      if (left <= 0 && !firedRef.current) {
        firedRef.current = true
        onExpire()
      }
    }
    read()
    const id = setInterval(read, 1000)
    // A backgrounded tab throttles its timers to once a minute or stops them
    // outright. Reading again on wake is what stops a learner returning to a
    // clock that says what it said when they left.
    document.addEventListener('visibilitychange', read)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', read)
    }
  }, [expiresAtMs, offsetMs, onExpire])

  const tone = timerTone(seconds)
  // Handed in: a clock still counting would say there is time to lose.
  if (marking) return <div className="pq-timer">Marking…</div>
  return (
    <div
      className={`pq-timer ${tone === 'warn' ? 'is-warn' : tone === 'danger' ? 'is-danger' : ''}`}
      role="timer"
      aria-live="off"
      aria-label={`${Math.floor(seconds / 60)} minutes left`}
    >
      <IconClock size={15} />
      <span>{formatClock(seconds)}</span>
    </div>
  )
}

export default function QuizRunner({
  mode,
  questions,
  attempt,
  clockOffsetMs,
  answers,
  flags,
  revealed,
  strictForward,
  currentIndex,
  resumed,
  readAloud,
  submitting,
  // The words to show when an exam hand-in could not be marked; '' otherwise.
  submitError = '',
  freeSet,
  unlocked = false,
  onChoose,
  onNavigate,
  onToggleFlag,
  onSubmit,
  onAbandon,
  onSwitchToPractice,
  // An exam left running: its clock goes on and nothing is thrown away.
  onLeaveForNow,
  onExit,
  // "Report a mistake": { uid, surface, quizId, context } from the page, or
  // null for no button (guests, specs).
  report = null,
}) {
  const [fontStep, setFontStep] = useState(0)
  const [sheet, setSheet] = useState(null)
  const [leaving, setLeaving] = useState('')
  const [shakingIndex, setShakingIndex] = useState(null)
  const [celebrateToken, setCelebrateToken] = useState(0)
  const [streak, setStreak] = useState(0)
  // The question that made it this long: the only one that says so.
  const [streakAt, setStreakAt] = useState(null)
  const [showResumed, setShowResumed] = useState(resumed)
  const scrollRef = useRef(null)
  const { playRight, playWrong, playCue } = useSoundEffects()
  // Which hand-in a "Try again" repeats: the clock running out fires only
  // once, so a failed time-up hand-in is retried from here, not by the clock.
  const lastSubmitReason = useRef('submitted')
  const submitFor = useCallback((reason) => {
    lastSubmitReason.current = reason
    onSubmit({ reason })
  }, [onSubmit])
  // The time ran out and the paper could not be handed in: it waits for the
  // internet, and nothing on it can be changed.
  const [timeUp, setTimeUp] = useState(false)
  const waitingToHandIn = timeUp && Boolean(submitError)
  useEffect(() => {
    if (!waitingToHandIn) return undefined
    const send = () => submitFor('timeup')
    window.addEventListener('online', send)
    return () => window.removeEventListener('online', send)
  }, [waitingToHandIn, submitFor])

  const exam = isExam(mode)
  const total = questions.length
  const question = questions[currentIndex] || null
  const chosen = question ? answers[question.id] : null
  const isRevealed = Boolean(question && revealed[question.id])

  // Practice holds the key (§5.4), so it can resolve it. Exam mode was handed
  // stripped questions, so this is null there — which is exactly the property
  // that makes "the client physically cannot show the answer early" true of
  // the code and not only of the intention.
  const correctIndex = useMemo(
    () => (isRevealed && question ? correctIndexOf(question) : null),
    [isRevealed, question],
  )

  const cells = useMemo(
    () => buildGrid({ questions, answers, flags, currentIndex }),
    [questions, answers, flags, currentIndex],
  )
  const summary = useMemo(() => gridSummary(cells), [cells])
  const last = isLastQuestion({ currentIndex, total })

  // Practice goes BACK to any answered question but never skips ahead: the
  // furthest it can reach is the first question not yet answered (or where
  // the learner is now, if that is further). Exam has no such limit.
  const practiceReach = useMemo(
    () => (exam ? Number.POSITIVE_INFINITY : Math.max(currentIndex, resumeIndex({ questions, answered: answers }))),
    [exam, currentIndex, questions, answers],
  )
  const canGoBack = prevIndex({ currentIndex, strictForward: exam ? strictForward : false }) != null

  const coaching = useMemo(() => {
    if (!exam && isRevealed && question) {
      return resolveCoaching({ question, selectedIndex: chosen, correctIndex })
    }
    return null
  }, [exam, isRevealed, question, chosen, correctIndex])

  // The resume banner fades rather than persisting: it answers one question
  // ("did I lose my exam?") and then it is clutter on a screen that needs none.
  useEffect(() => {
    if (!resumed) return undefined
    setShowResumed(true)
    const t = setTimeout(() => setShowResumed(false), 4200)
    return () => clearTimeout(t)
  }, [resumed])

  // Fetch the next few picture pages while the learner is answering this one,
  // so Next shows the page at once instead of waiting for the download.
  useEffect(() => {
    preloadImages(upcomingTickPageUrls(questions, currentIndex, 3))
  }, [questions, currentIndex])

  // Scroll to the top of the question on every move. Without it a learner who
  // scrolled to the bottom of question 12's options lands at the bottom of
  // question 13's, which reads as the app having skipped one.
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0, behavior: 'auto' })
  }, [currentIndex])

  // The keyboard and the screen reader move with the learner. A button that
  // has the focus and then goes away (Continue) or locks (the tapped answer)
  // drops the focus to the top of the page. So each new question starts at its
  // count, as in QuizTopBar, and an answer given here moves on to Continue.
  // Going back to an answered question is a move, so it starts at the count.
  const countRef = useRef(null)
  const continueRef = useRef(null)
  const justAnsweredRef = useRef(null)
  useEffect(() => { countRef.current?.focus?.({ preventScroll: true }) }, [currentIndex])
  useEffect(() => {
    if (!isRevealed || justAnsweredRef.current !== question.id) return
    justAnsweredRef.current = null
    continueRef.current?.focus?.({ preventScroll: true })
  }, [isRevealed, question])

  // Stop any read-aloud when the learner moves to another question or leaves
  // the paper, so a voice never reads one question over another.
  const stopReadingRef = useRef(null)
  stopReadingRef.current = readAloud?.stop
  useEffect(() => () => { stopReadingRef.current?.() }, [currentIndex])

  /**
   * §1 — a MANUAL refresh gets a confirm, "a chance to cancel the accident".
   * Going through with it still lands back in the exam. Warned, not punished.
   */
  useEffect(() => {
    if (!exam) return undefined
    function onBeforeUnload(e) {
      e.preventDefault()
      e.returnValue = ''
      return ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [exam])

  // One hand-in at a time: while the paper is being marked nothing on this
  // screen can be changed or left.
  const marking = exam && submitting

  // The pop-up says "Marking your paper…" until the reply. If marking failed
  // it closes, so the message and its Try again are in view.
  useEffect(() => { if (submitError) setSheet(null) }, [submitError])
  // The clock can run out behind another pop-up.
  useEffect(() => { if (marking) setSheet((open) => (open === 'submit' ? open : null)) }, [marking])

  const handleChoose = useCallback((index) => {
    if (!question || marking || timeUp) return
    if (isRevealed) return
    if (!exam) justAnsweredRef.current = question.id
    const wasCorrect = onChoose(question, index)
    // An exam shows no verdict, so the tap only says the answer was taken.
    if (exam) { playCue('tap'); return }
    // Practice: the option locks and the coaching opens. A correct answer
    // celebrates; a wrong one shakes once and stops (§3).
    // The sound plays inside the tap, so it starts even on iPhone.
    if (wasCorrect) playRight()
    else playWrong()
    if (wasCorrect) {
      // Sparkle rides on the same 3-in-a-row the confetti does, just after
      // the chime. Worked out from `streak` here, not inside the updater,
      // so a sound is never played from a state setter.
      const sparkle = streakCue(streak + 1)
      if (sparkle) playCue(sparkle, 0.45)
      setStreak((s) => {
        const next = s + 1
        if (shouldCelebrateStreak(next)) setCelebrateToken((t) => t + 1)
        return next
      })
      setStreakAt(currentIndex)
      setCelebrateToken((t) => t + 1)
    } else {
      setStreak(0)
      setShakingIndex(index)
      setTimeout(() => setShakingIndex(null), 480)
    }
  }, [question, isRevealed, marking, timeUp, onChoose, exam, playRight, playWrong, playCue, streak, currentIndex])

  // The A / B / C / D keys, for a learner on a laptop: the same press as a tap
  // on that answer. Enter is left alone, because it presses whatever button is
  // in focus. No dependency list: it answers the question on screen.
  const optionCount = Array.isArray(question?.options) ? question.options.length : 0
  useEffect(() => {
    if (sheet !== null || marking || isRevealed || optionCount === 0) return undefined
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.defaultPrevented) return
      const el = event.target
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable) return
      // An open pop-up (the report form, the unlock sheet) is not an answer.
      if (document.querySelector('[aria-modal="true"]')) return
      const at = 'abcdef'.indexOf(String(event.key).toLowerCase())
      if (String(event.key).length !== 1 || at < 0 || at >= optionCount) return
      event.preventDefault()
      handleChoose(at)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const goTo = useCallback((index) => {
    onNavigate(Math.max(0, Math.min(total - 1, index)))
  }, [onNavigate, total])

  // Moving FORWARD: Ding, or Slide down when this question is left blank.
  // Back and jumps from the review grid stay quiet.
  const goNext = useCallback((index) => {
    playCue(chosen == null ? 'slide' : 'ding')
    goTo(index)
  }, [chosen, goTo, playCue])

  const handleExit = useCallback(() => {
    // With the time over there is no exam left to stay in or to end.
    if (waitingToHandIn) onLeaveForNow()
    else if (exam) setSheet('exit')
    else onExit()
  }, [exam, onExit, waitingToHandIn, onLeaveForNow])

  // Back in an exam, the phone's or the browser's, opens the exit sheet rather
  // than leaving: the same question the on-screen arrow asks. An open sheet
  // takes the press first (backHandlerCore.js). Practice has nothing to lose,
  // so its back is left alone.
  useBackHandler(exam && sheet === null, () => { if (!marking) handleExit() }, { web: true })

  // The pop-up stays, showing it is working, until the exam is really closed.
  const endExam = async (what, how) => {
    setLeaving(what)
    try { await how() } finally { setLeaving(''); setSheet(null) }
  }

  const pct = total > 0 ? (currentIndex / total) * 100 : 0

  return (
    <div className="pq" style={{ '--pq-fs': FONT_STEPS[fontStep] }}>
      <div className="pq-runner">
        {/* The sheet. On a phone it is the whole screen and this wrapper
            costs nothing; on a large screen it is a bounded page of the
            paper, centred on the backdrop. `.pq-runner` is `position:
            fixed; inset: 0`, so without it the chrome is nailed to the
            viewport's own corners: on a tall window four options sat at
            the top and Next sat five hundred pixels below the last of
            them, with nothing in between. The sheet keeps a FIXED height
            rather than hugging its content, because the header and the
            Next button have to stay where the learner last tapped them
            across sixty questions of wildly different lengths. */}
        <div className="pq-runner-sheet">
          <div className="pq-runner-top">
            <button type="button" className="pq-icon-btn is-ghost" onClick={handleExit} disabled={marking} aria-label={exam ? 'Leave the exam' : 'Leave practice'}>
              <IconBack size={20} />
            </button>
            {exam && attempt?.expiresAtMs ? (
              <ExamClock
                expiresAtMs={attempt.expiresAtMs}
                offsetMs={clockOffsetMs}
                onExpire={() => { setTimeUp(true); submitFor('timeup') }}
                marking={marking}
              />
            ) : (
              <div className="pq-mode-pill is-practice">Practice</div>
            )}
            <div style={{ flex: 1 }} />
            {/* Mute for the right / wrong sounds and the finish cheer. Shown
                in an exam too: it has no answer sounds, but the cheer at the
                end still plays. */}
            <SoundToggle className="pq-icon-btn is-ghost" size="md" />
            <button
              type="button"
              className="pq-icon-btn is-ghost"
              onClick={() => setFontStep((s) => (s + 1) % FONT_STEPS.length)}
              aria-label="Change the text size"
            >
              <IconAa size={19} />
            </button>
            {/* Practice gets the grid too, so a learner who came back to a
                half-done paper can jump straight to question 1 and back. */}
            <button type="button" className="pq-icon-btn is-ghost" onClick={() => setSheet('grid')} aria-label="Review all questions">
              <IconGrid size={19} />
            </button>
          </div>

          <div className="pq-progress-track">
            <div className="pq-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          {!exam && (
            <FreeSetMeter questionNumber={currentIndex + 1} freeSet={freeSet} answered={isRevealed} unlocked={unlocked} />
          )}

          {exam && submitError && (
            <div
              className="pq-warn is-danger"
              role="alert"
              style={{ margin: '10px 14px 0', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <IconRefresh size={19} />
              <p style={{ flex: '1 1 180px' }}>{submitError}</p>
              <button
                type="button"
                className="lhx-btn lhx-btn-second lhx-btn-sm"
                onClick={() => submitFor(lastSubmitReason.current)}
                disabled={submitting}
                aria-busy={submitting || undefined}
              >
                {submitting ? 'Marking…' : 'Try again'}
              </button>
            </div>
          )}

          {showResumed && (
            <div className="pq-resume-banner" role="status">
              <IconClock size={16} />
              {exam ? 'Welcome back. Your exam is still running.' : 'Welcome back. You are carrying on where you left off.'}
            </div>
          )}

          <div className="pq-qmeta">
            <h1 ref={countRef} tabIndex={-1} className="pq-qcount">{`Question ${currentIndex + 1} of ${total}`}</h1>
            {question?.section ? <><span aria-hidden="true">·</span><span className="pq-part">{question.section}</span></> : null}
            {exam && question && (
              <button
                type="button"
                className="pq-flag-btn"
                aria-pressed={flags[question.id] === true}
                onClick={() => onToggleFlag(question.id)}
              >
                <IconFlag size={13} />
                {flags[question.id] ? 'Flagged' : 'Flag'}
              </button>
            )}
            {report && question && (
              <ReportMistakeButton
                uid={report.uid}
                surface={report.surface}
                quizId={report.quizId}
                question={question}
                questionNumber={currentIndex + 1}
                chosenIndex={Number.isInteger(chosen) ? chosen : null}
                context={report.context}
                className="pq-report"
              />
            )}
          </div>

          <div className="pq-qscroll" ref={scrollRef}>
            <QuestionCard
              question={question}
              index={currentIndex}
              chosen={chosen}
              revealed={isRevealed}
              correctIndex={correctIndex}
              onChoose={handleChoose}
              shakingIndex={shakingIndex}
              readAloud={readAloud}
              numberBadge={currentIndex + 1}
            />
            {coaching && (
              <div className="pq-qwrap">
                <CoachingPanel
                  coaching={coaching}
                  seed={currentIndex}
                  run={streakAt === currentIndex ? streak : 0}
                  noteHref={coaching.noteRef ? `/notes?topic=${encodeURIComponent(coaching.noteRef)}` : ''}
                  gameHref={coaching.gameSlug ? `/games/${encodeURIComponent(coaching.gameSlug)}` : ''}
                  gameLabel={coaching.gameSlug ? coaching.gameSlug.replace(/-/g, ' ') : ''}
                />
              </div>
            )}
          </div>

          <div className="pq-runner-foot">
            <div className="pq-foot-inner">
              {exam ? (
                <>
                  {canGoBack && (
                    <button type="button" className="lhx-btn lhx-btn-second" onClick={() => goTo(currentIndex - 1)} disabled={marking}>
                      <IconPrev size={18} />
                      Back
                    </button>
                  )}
                  {last || marking ? (
                    <button
                      type="button"
                      className="lhx-btn lhx-btn-primary pq-foot-go"
                      onClick={() => setSheet('submit')}
                      disabled={marking}
                      aria-busy={marking || undefined}
                    >
                      {marking ? 'Marking your paper…' : 'Finish and submit'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="lhx-btn lhx-btn-primary pq-foot-go"
                      onClick={() => goNext(nextIndex({ currentIndex, total, strictForward }))}
                    >
                      Next
                      <IconNext size={18} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  {/* Practice: Back to the question before. Its answer stays
                      locked with its coaching, so looking again changes nothing. */}
                  {canGoBack && (
                    <button type="button" className="lhx-btn lhx-btn-second" onClick={() => goTo(currentIndex - 1)}>
                      <IconPrev size={18} />
                      Back
                    </button>
                  )}
                  {isRevealed ? (
                    <button
                      ref={continueRef}
                      type="button"
                      className="lhx-btn lhx-btn-primary pq-foot-go"
                      onClick={() => (last ? onSubmit({ reason: 'completed' }) : goNext(currentIndex + 1))}
                      disabled={submitting}
                      aria-busy={submitting || undefined}
                    >
                      {last ? (submitting ? 'Marking…' : 'See how you did') : 'Continue'}
                      <IconNext size={18} />
                    </button>
                  ) : (
                    <div className="pq-hint-foot">Tap the answer you think is right</div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <Confetti token={celebrateToken} />
      <StreakPop streak={streak} token={shouldCelebrateStreak(streak) ? celebrateToken : 0} />

      {sheet === 'grid' && (
        <ReviewGridSheet
          cells={cells}
          summary={summary}
          currentIndex={currentIndex}
          maxIndex={practiceReach}
          showFlags={exam}
          onJump={(i) => { setSheet(null); if (i <= practiceReach) goTo(i) }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'submit' && (
        <SubmitSheet
          summary={summary}
          lines={submitSheetLines(summary)}
          secondsLeft={remainingSeconds({ expiresAtMs: attempt?.expiresAtMs, nowMs: Date.now(), offsetMs: clockOffsetMs })}
          showClock={exam && Boolean(attempt?.expiresAtMs)}
          submitting={submitting}
          onGoToBlank={(i) => { setSheet(null); goTo(i) }}
          onSubmit={() => submitFor('submitted')}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'exit' && (
        <ExitSheet
          answered={summary.answered}
          total={total}
          until={endTime(attempt?.expiresAtMs, clockOffsetMs)}
          onStay={() => setSheet(null)}
          onLeaveForNow={() => { setSheet(null); onLeaveForNow() }}
          working={leaving}
          onSwitchToPractice={() => endExam('switch', onSwitchToPractice)}
          onLeave={() => endExam('leave', onAbandon)}
        />
      )}
    </div>
  )
}

QuizRunner.MODE = QUIZ_MODE
