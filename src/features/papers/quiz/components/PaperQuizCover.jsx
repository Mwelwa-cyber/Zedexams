/**
 * §1b — the paper cover. The screen that has to sell sitting a 90-minute exam
 * to a 12-year-old.
 *
 * One centred card on the page backdrop (2026-12 redesign — it used to be an
 * illustrated, left-aligned phone layout that became a two-track grid on a
 * desktop). Top bar (back · title · save · text size · day/night), then inside
 * the card: source pill · title · facts line · best-score card · Step 1 (two
 * mode cards side by side) · Step 2 (settings, exam only) · the leaving rule ·
 * start.
 *
 * ── The one behavioural rule on this screen ──────────────────────────────
 *
 * "The learner chooses on the paper cover, EVERY TIME. There is no remembered
 * default — a child who practised yesterday may want the real thing today."
 * So nothing here reads a stored preference for `mode`, and nothing writes
 * one. The initial selection is Exam because the tip bar argues for trying it
 * first, not because anybody's last choice was recalled — but only for a
 * learner who MAY sit the exam. Anyone else (signed out, or without the whole
 * paper) opens on Practice, so the screen never starts on a locked card with
 * a greyed-out Start button (2026-12-20). See `useStartOnAnOpenMode`.
 *
 * `strictForward` IS remembered within the session but not across sessions,
 * for the same reason: it is a setting on THIS sitting.
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { paperSourceLabel } from '../../../../config/paperSources'
import {
  MODE_COPY, MODE_FEATURES, QUIZ_MODE, QUIZ_MODES,
} from '../lib/quizModes'
import { EXAM_ACCESS_COPY } from '../lib/examAccess'
import { joinLink } from '../../../../utils/returnTo'
import { useTheme } from '../../../../contexts/ThemeContext'
import ZingFriend from '../../../../shared/characters/ZingFriend'
import LearnerBackButton from '../../../../shared/components/LearnerBackButton'
import ProgressRing from './ProgressRing'
import { EndExamSheet, StartAgainSheet } from './QuizSheets'
import {
  IconAa, IconBolt, IconBookmark, IconClock, IconInfo, IconLock, IconMoon,
  IconNext, IconRefresh, IconSun, IconTarget, IconWarn,
} from './QuizIcons'

/**
 * Day/night, written as a MODE (the same call the learner header's pill makes),
 * and READ from the palette actually on screen — a pill reading "day" over a
 * dark page is the bug this area keeps producing. `useTheme` throws outside the
 * provider; this surface can render in isolation (specs, the error shell), and
 * a missing toggle is better than a missing page, so it renders nothing then.
 * The hook is called unconditionally, so the call order never changes.
 */
function useOptionalTheme() {
  try { return useTheme() } catch { return null }
}

function ThemeToggle() {
  const ctx = useOptionalTheme()
  if (!ctx) return null
  const night = ctx.theme === 'midnight'
  return (
    <button
      type="button"
      className="pq-icon-btn"
      aria-pressed={night}
      onClick={() => ctx.setThemeMode(night ? 'light' : 'dark')}
      aria-label={night ? 'Switch to day mode' : 'Switch to night mode'}
    >
      {night ? <IconSun size={19} /> : <IconMoon size={19} />}
    </button>
  )
}

/**
 * Open on a mode the learner can actually start.
 *
 * The page owns `mode` and starts it at Exam. When Exam is locked for this
 * learner the cover moves the selection to Practice before the first paint
 * (a layout effect, so the locked card is never drawn selected). If access
 * then arrives — the profile loads a beat after the page, or the learner
 * unlocks the paper — and the move was ours, the selection goes back to Exam.
 * A mode the learner tapped themselves is never changed, and nothing is
 * remembered across visits (§1).
 */
function useStartOnAnOpenMode({ examAllowed, mode, onModeChange }) {
  const movedByUs = useRef(false)
  const pickedByLearner = useRef(false)
  useLayoutEffect(() => {
    if (pickedByLearner.current || typeof onModeChange !== 'function') return
    if (!examAllowed && mode === QUIZ_MODE.EXAM) {
      movedByUs.current = true
      onModeChange(QUIZ_MODE.PRACTICE)
    } else if (examAllowed && mode === QUIZ_MODE.PRACTICE && movedByUs.current) {
      movedByUs.current = false
      onModeChange(QUIZ_MODE.EXAM)
    }
  }, [examAllowed, mode, onModeChange])
  return (next) => {
    pickedByLearner.current = true
    onModeChange(next)
  }
}

function ModeCard({
  mode, selected, disabled, lockCopy, durationMin, durationExact, features, onSelect, onLockedTap,
}) {
  const copy = MODE_COPY[mode]
  const isExam = mode === QUIZ_MODE.EXAM
  const Icon = isExam ? IconClock : IconBolt
  // A locked card that the learner can still TAP (to be shown how to unlock it)
  // must stay in the tab order and receive clicks, so it is `aria-disabled`
  // rather than `disabled`. It looks identical (`.is-locked` = the same grey)
  // and never becomes the selected mode.
  const tappable = disabled && typeof onLockedTap === 'function'
  return (
    <button
      type="button"
      className={`pq-mode ${isExam ? 'is-exam' : 'is-practice'}${tappable ? ' is-locked' : ''}`}
      aria-pressed={selected}
      aria-disabled={tappable ? true : undefined}
      disabled={disabled && !tappable}
      onClick={() => (tappable ? onLockedTap() : onSelect(mode))}
    >
      <span className="pq-mode-top">
        <span className={`pq-mode-ico ${isExam ? 'is-exam' : 'is-practice'}`}>
          <Icon size={26} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="pq-mode-h">{copy.name}</span>
          <span className="pq-mode-p">
            {copy.tagline}
            <br />
            {isExam
              /* "About" whenever the number is not the paper's own. It is one
                 word, and it is the difference between telling a learner what
                 this paper is and guessing at it in the same voice. */
              ? <b>{durationExact ? `${durationMin} minutes on the clock.` : `About ${durationMin} minutes on the clock.`}</b>
              : copy.detail}
          </span>
        </span>
        {/* aria-hidden: the button's own aria-pressed already says whether this
            mode is chosen, and a second radio announcement is noise. */}
        <span className="pq-radio" aria-hidden="true" />
      </span>

      {/* Only the SELECTED card expands — two cards with four bullets each is a
          wall, and the unchosen one only has to say what it is. */}
      {selected && !disabled && (
        <span className="pq-mode-list" role="presentation">
          {features.map((f) => (
            <span key={f.label} className="pq-mode-li">{f.label}</span>
          ))}
        </span>
      )}

      {disabled && lockCopy && (
        <span className="pq-mode-locked">
          <IconLock size={18} />
          <span>
            <b>{lockCopy.title}</b>
            <span>{lockCopy.body}</span>
            {tappable && <span className="pq-mode-unlock-hint">Tap to see how to unlock exam mode</span>}
          </span>
        </span>
      )}
    </button>
  )
}

export default function PaperQuizCover({
  paper,
  totalQuestions,
  durationMin,
  // Whether `durationMin` is the paper's own printed time (or an admin's entry
  // of it) rather than a resolved approximation — see functions/shared/
  // paperQuiz/examSpec.js. Defaults true so a caller that knows nothing about
  // provenance is not made to hedge.
  durationExact = true,
  subjectLabel,
  history,
  // The learner's exam still on the clock: { minutesLeft, answered }, or null.
  running = null,
  // Their half-done practice run: { question, answered }, or null. Start then
  // carries it on; `onStartAgain` clears it and opens question 1.
  place = null,
  onStartAgain,
  // The last practice run finished on this phone: { right, total }, or null.
  lastPractice = null,
  /** Practice done here before signing in: `{answered, finished}`, or null. */
  foundPractice = null,
  onKeepFound,
  onOpenPracticeAnswers,
  // One line the page needs to say above the choices, or ''.
  notice = '',
  // What Practice does for THIS paper (quizModes.modeFeatures).
  practiceFeatures = MODE_FEATURES[QUIZ_MODE.PRACTICE],
  examAccess,
  mode,
  onModeChange,
  // Called when the learner taps the LOCKED Exam card. The page wires it to the
  // entitlements unlock sheet; the cover itself knows no price (§8). Omit it
  // and the locked card is a plain disabled button, as it is for a signed-out
  // visitor, whom a purchase would not help.
  onLockedExamTap,
  strictForward,
  onStrictForwardChange,
  onStart,
  // Go back into the running exam, whichever mode is chosen on this screen.
  onCarryOnExam,
  starting,
  startError,
  bookmarked,
  onToggleBookmark,
  onOpenAnswers,
  // The shared back button's words and action (useBackTo).
  back,
}) {
  const [fontStep, setFontStep] = useState(0)
  const [askEndExam, setAskEndExam] = useState(false)
  const [askStartAgain, setAskStartAgain] = useState(false)
  const FONT_STEPS = [1, 1.15, 1.3, 0.9]

  const { pathname } = useLocation()
  const examLocked = !examAccess.allowed
  const lockCopy = examLocked ? EXAM_ACCESS_COPY[examAccess.reason] : null
  const chooseMode = useStartOnAnOpenMode({ examAllowed: !examLocked, mode, onModeChange })

  // The paper's own facts. Grade and subject are the title, and the source is
  // the pill, so what is left for the line under the title is the size of the
  // sitting. `paper.source` is a slug (`ecz`, `school_mock`); `paperSourceLabel`
  // is the registry every other papers surface reads, and answers null for an
  // unknown source, which is what the final fallback is for.
  const sourceLine = useMemo(() => {
    const source = paper?.sourceLabel || paperSourceLabel(paper?.source) || 'Past paper'
    return paper?.year ? `${source} ${paper.year}` : source
  }, [paper])
  // "about" whenever the minutes are not the paper's own — see examSpec.js.
  const factsLine = `${totalQuestions} questions · ${durationExact ? '' : 'about '}${durationMin} min`

  const heading = [
    paper?.grade ? `Grade ${paper.grade}:` : '',
    subjectLabel || paper?.subject || '',
  ].filter(Boolean).join(' ')

  const isExam = mode === QUIZ_MODE.EXAM
  // Starting practice on this paper closes the exam still running on it.
  const wouldEndExam = Boolean(running) && !isExam

  return (
    <div className="pq-setup" style={{ '--pq-fs': FONT_STEPS[fontStep] }}>
      {/* 1 · Top bar. Full width, so the back button sits where a back button
          sits whatever the card's width is. */}
      <header className="pq-setup-bar">
        <LearnerBackButton label={back.label} onClick={back.go} />
        <span className="pq-setup-bar-title">
          {paper?.grade ? `Grade ${paper.grade} ` : ''}Quiz Setup
        </span>
        <span className="pq-setup-bar-tools">
          <ThemeToggle />
          <button
            type="button"
            className={`pq-icon-btn ${bookmarked ? 'is-on' : ''}`}
            aria-pressed={bookmarked}
            onClick={onToggleBookmark}
            aria-label={bookmarked ? 'Bookmarked' : 'Bookmark this paper'}
          >
            <IconBookmark size={19} />
          </button>
          <button
            type="button"
            className="pq-icon-btn"
            onClick={() => setFontStep((s) => (s + 1) % FONT_STEPS.length)}
            aria-label="Change the text size"
          >
            <IconAa size={19} />
          </button>
        </span>
      </header>

      <main className="pq-setup-main">
        <div className="pq-setup-card">
          {/* 2 · What this paper is */}
          <div className="pq-setup-head">
            {/* A stopwatch for the exam, a jump for practice. */}
            <div className="pq-setup-friend"><ZingFriend act={isExam ? 'timed' : 'go'} /></div>
            <p className="pq-pill">{`Past-paper quiz · ${sourceLine}`}</p>
            <h1 className="pq-title">{heading}</h1>
            <p className="pq-sub">{factsLine}</p>
          </div>

          {/* 3 · Best score. Hidden entirely on a first attempt — a ring at 0/60
              above the words "best score" is a discouraging thing to put in
              front of a child who has not started. */}
          {history && (
            <button type="button" className="pq-best" onClick={onOpenAnswers}>
              {/* "BEST", not "BEST SCORE": the label is 13px now, and the
                  sentence beside the ring already says "your best so far". */}
              <ProgressRing
                value={history.best.right}
                max={history.best.total}
                size={96}
                label="BEST"
                idKey="cover"
                tone="orange"
              />
              <span className="pq-best-text">
                <p>
                  {`You've practised this paper `}
                  <b>{history.attempts === 1 ? 'once' : history.attempts === 2 ? 'twice' : `${history.attempts} times`}</b>
                  {'. Your best so far is '}
                  <b>{`${history.best.right}/${history.best.total}`}</b>
                  .
                </p>
                <span className="pq-best-link">See my answers</span>
                {history.weakestPart && (
                  <span className="pq-weak-pill">
                    <IconTarget size={15} />
                    {`${history.weakestPart} is your weakest part.`}
                  </span>
                )}
              </span>
              <span className="pq-chev"><IconNext size={20} /></span>
            </button>
          )}

          {lastPractice && (
            <button type="button" className="pq-best" onClick={onOpenPracticeAnswers}>
              <span className="pq-best-text">
                <p>
                  {'Last time you practised, you got '}
                  <b>{`${lastPractice.right} of ${lastPractice.total}`}</b>
                  .
                </p>
                <span className="pq-best-link">See your answers</span>
              </span>
              <span className="pq-chev"><IconNext size={20} /></span>
            </button>
          )}

          {foundPractice && (
            <button type="button" className="pq-best" onClick={onKeepFound}>
              <span className="pq-best-text">
                <p>
                  {'Before you signed in, somebody '}
                  {foundPractice.finished ? 'finished practising this paper' : (
                    <>answered <b>{`${foundPractice.answered} ${foundPractice.answered === 1 ? 'question' : 'questions'}`}</b> of this paper</>
                  )}
                  {' on this phone.'}
                </p>
                <span className="pq-best-link">That was me. Keep my answers</span>
              </span>
              <span className="pq-chev"><IconNext size={20} /></span>
            </button>
          )}

          {notice && <p className="pq-note"><IconInfo size={19} /><span>{notice}</span></p>}

          {/* An exam left running keeps its clock, so the learner is told
              before anything else. It is never started for them. */}
          {running && (
            <p className="pq-note is-running" role="status">
              {wouldEndExam ? <IconWarn size={19} /> : <IconClock size={19} />}
              <span>
                <b>{wouldEndExam ? 'Starting practice ends your exam. It will not be counted.' : 'Your exam is still running.'}</b>
                {` ${running.minutesLeft} ${running.minutesLeft === 1 ? 'minute' : 'minutes'} left. ${
                  running.answered > 0 ? `${running.answered} of ${totalQuestions} answered.` : 'No answers yet.'}`}
              </span>
            </p>
          )}

          {/* 4 · The one decision this screen exists to ask for. It is asked
              as a question, not numbered: with two choices and one switch
              there are no steps to count (less crowded pass, 2026-12-24). */}
          <section className="pq-step" aria-labelledby="pq-step-mode">
            <h2 className="pq-step-h" id="pq-step-mode">How do you want to do it?</h2>
            <div className="pq-modes">
              {QUIZ_MODES.map((m) => (
                <ModeCard
                  key={m}
                  mode={m}
                  selected={mode === m}
                  disabled={m === QUIZ_MODE.EXAM && examLocked}
                  lockCopy={m === QUIZ_MODE.EXAM ? lockCopy : null}
                  durationMin={durationMin}
                  durationExact={durationExact}
                  features={m === QUIZ_MODE.PRACTICE ? practiceFeatures : MODE_FEATURES[m]}
                  onSelect={chooseMode}
                  onLockedTap={m === QUIZ_MODE.EXAM ? onLockedExamTap : undefined}
                />
              ))}
            </div>
            {examLocked && lockCopy?.action && (
              <p className="pq-fineprint">
                <Link to={joinLink(lockCopy.actionHref, pathname)} className="pq-chip">{lockCopy.action}</Link>
              </p>
            )}
          </section>

          {/* 5 · The one setting — Exam only; a clock-free mode has no use for
              it. One switch needs no visible heading: the heading is kept for
              a screen reader's outline and not drawn. */}
          {isExam && !examLocked && !running && (
            <section className="pq-step is-settings" aria-labelledby="pq-step-settings">
              <h2 className="sr-only" id="pq-step-settings">Exam settings</h2>
              <button
                type="button"
                className="pq-opt-row"
                role="switch"
                aria-checked={strictForward}
                onClick={() => onStrictForwardChange(!strictForward)}
              >
                <span className="pq-t">
                  <b>Strict order</b>
                  <span>Go forward only. You cannot go back to a question.</span>
                </span>
                <span className="pq-switch" aria-checked={strictForward} aria-hidden="true" />
              </button>
            </section>
          )}

          {/* 6 · The leaving rule — Exam only. Not the clock's rule again (the Exam
              card already says it cannot be paused): this is the leaving rule,
              plus the reload promise a child about to give up an hour needs
              BEFORE starting (§1b.7): they come back here and carry on. Practice says all of its own in the
              expanded card above, so a note there would repeat the bullets. */}
          {isExam && (
            <p className="pq-note">
              <IconInfo size={19} />
              <span>
                <b>You can leave and come back, but the clock keeps running.</b>
                {' Just open the paper again and tap Carry on the exam. If you end the exam yourself, you get no score.'}
              </span>
            </p>
          )}

          {/* 7 · Start. It says what the tap will really do: a run they are
              half way through is carried on, never opened as if it were new. */}
          <div className="lhx-btn-stack pq-start">
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block"
              onClick={wouldEndExam ? () => setAskEndExam(true) : onStart}
              disabled={starting || (isExam && examLocked)}
              aria-busy={starting || undefined}
            >
              {starting
                ? 'Getting your paper…'
                : isExam
                  ? (running ? 'Carry on the exam' : 'Start the exam')
                  : (place ? `Carry on from question ${place.question}` : 'Start practising')}
              {!starting && <IconNext size={18} />}
            </button>
            {!isExam && place && !running && onStartAgain && (
              <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={() => setAskStartAgain(true)} disabled={starting}>
                Start again from question 1
              </button>
            )}
          </div>

          {startError && (
            <div className="pq-warn is-danger" role="alert" style={{ marginTop: 12 }}>
              <IconRefresh size={19} />
              <p>{startError}</p>
            </div>
          )}
        </div>
      </main>

      {askEndExam && wouldEndExam && (
        <EndExamSheet
          answered={running.answered}
          total={totalQuestions}
          minutesLeft={running.minutesLeft}
          onCarryOn={() => { setAskEndExam(false); onCarryOnExam() }}
          onPractise={() => { setAskEndExam(false); onStart() }}
          onClose={() => setAskEndExam(false)}
        />
      )}
      {askStartAgain && place && (
        <StartAgainSheet
          question={place.question}
          busy={starting}
          onCarryOn={() => { setAskStartAgain(false); onStart() }}
          onStartAgain={async () => { await onStartAgain(); setAskStartAgain(false) }}
          onClose={() => setAskStartAgain(false)}
        />
      )}
    </div>
  )
}
