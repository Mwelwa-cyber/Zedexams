/**
 * §1b — the paper cover. The screen that has to sell sitting a 90-minute exam
 * to a 12-year-old.
 *
 * Top to bottom: header · title block + illustration · one facts line ·
 * best-score card · mode cards · strict-order switch · start.
 *
 * ── The one behavioural rule on this screen ──────────────────────────────
 *
 * "The learner chooses on the paper cover, EVERY TIME. There is no remembered
 * default — a child who practised yesterday may want the real thing today."
 * So nothing here reads a stored preference for `mode`, and nothing writes
 * one. The initial selection is Exam because the tip bar argues for trying it
 * first, not because anybody's last choice was recalled.
 *
 * `strictForward` IS remembered within the session but not across sessions,
 * for the same reason: it is a setting on THIS sitting.
 */

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { paperSourceLabel } from '../../../../config/paperSources'
import {
  MODE_COPY, MODE_FEATURES, QUIZ_MODE, QUIZ_MODES,
} from '../lib/quizModes'
import { EXAM_ACCESS_COPY } from '../lib/examAccess'
import CoverArt from './CoverArt'
import ProgressRing from './ProgressRing'
import {
  IconBack, IconBolt, IconBookmark, IconClock, IconLock, IconNext, IconRefresh, IconTarget,
} from './QuizIcons'

function ModeCard({ mode, selected, disabled, lockCopy, durationMin, durationExact, onSelect }) {
  const copy = MODE_COPY[mode]
  const isExam = mode === QUIZ_MODE.EXAM
  const Icon = isExam ? IconClock : IconBolt
  return (
    <button
      type="button"
      className={`pq-mode ${isExam ? 'is-exam' : 'is-practice'}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelect(mode)}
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

      {/* Only the SELECTED card expands, and to ONE line: four icon columns
          restated what the tagline above them already says. */}
      {selected && !disabled && (
        <span className="pq-mode-line">
          {MODE_FEATURES[mode].map((f) => f.label).join(' · ')}
        </span>
      )}

      {disabled && lockCopy && (
        <span className="pq-mode-locked">
          <IconLock size={18} />
          <span>
            <b>{lockCopy.title}</b>
            <span>{lockCopy.body}</span>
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
  examAccess,
  mode,
  onModeChange,
  strictForward,
  onStrictForwardChange,
  onStart,
  starting,
  startError,
  bookmarked,
  onToggleBookmark,
  onOpenHistory,
  onBack,
}) {
  const [fontStep, setFontStep] = useState(0)
  const FONT_STEPS = [1, 1.15, 1.3, 0.9]

  const examLocked = !examAccess.allowed
  const lockCopy = examLocked ? EXAM_ACCESS_COPY[examAccess.reason] : null

  // The paper's own facts, as ONE line under the title. Grade and subject are
  // already the title, so they are not repeated in a card.
  // `paper.source` is a slug (`ecz`, `school_mock`); `paperSourceLabel` is the
  // registry every other papers surface reads, and answers null for an unknown
  // source, which is what the final fallback is for.
  const factsLine = useMemo(() => {
    const source = paper?.sourceLabel || paperSourceLabel(paper?.source) || 'Past paper'
    return [
      paper?.year ? `${source} ${paper.year}` : source,
      `${totalQuestions} questions`,
      // "about" whenever the minutes are not the paper's own — see examSpec.js.
      `${durationExact ? '' : 'about '}${durationMin} min`,
    ].join(' · ')
  }, [paper, totalQuestions, durationMin, durationExact])

  return (
    <div
      className="pq-cover"
      style={{ '--pq-fs': FONT_STEPS[fontStep] }}
    >
      <div className="pq-cover-inner pq-cover-grid">
        {/* The illustration is absolutely positioned, so its containing block
            decides what "the right-hand side" means. Anchored to `.pq-cover`
            it meant the right-hand side of the VIEWPORT, which had to be
            walked back to the column with a `calc(50% - 380px)` tied by hand
            to the column's own max-width — and which had no way at all to name
            the right-hand side of a COLUMN in the two-track desktop layout.
            Inside `.pq-cover-inner` the offsets are plain distances again. */}
        <CoverArt />

        {/* 1 · Header */}
        <div className="pq-nav">
          <button type="button" className="pq-icon-btn" onClick={onBack} aria-label="Back to the paper">
            <IconBack size={20} />
          </button>
          <span className="pq-nav-spacer" />
          <button
            type="button"
            className={`pq-icon-btn ${bookmarked ? 'is-on' : ''}`}
            aria-pressed={bookmarked}
            onClick={onToggleBookmark}
            aria-label={bookmarked ? 'Saved for offline' : 'Save for offline'}
          >
            <IconBookmark size={19} />
          </button>
          <button
            type="button"
            className="pq-icon-btn"
            onClick={() => setFontStep((s) => (s + 1) % FONT_STEPS.length)}
            aria-label="Change the text size"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 19l5-13 5 13M4.6 15h6.8" /><path d="M15 19l3-8 3 8M15.9 16.6h4.2" />
            </svg>
          </button>
        </div>

        {/* Columns A and B are ONE column on a phone — they carry no layout of
            their own until `.pq-cover-grid` places them side by side. They
            exist so that the desktop can put what the paper IS beside what the
            learner has to DECIDE, rather than running a phone's worth of
            scroll down the middle of a 1300px window. */}
        <div className="pq-col-a">
          {/* 2 · Title block */}
          <div className="pq-head">
            <p className="pq-eyebrow">Past-paper quiz</p>
            <div className="pq-eyebrow-rule" />
            <h1 className="pq-title">
              {paper?.grade ? `Grade ${paper.grade}` : ''} {subjectLabel || paper?.subject || ''}
              {paper?.sourceLabel ? <span className="pq-title-2">{paper.sourceLabel}</span> : null}
            </h1>
            <p className="pq-tagline">Test your knowledge. Build your confidence.</p>
          </div>

          {/* 3 · The paper's facts, one line. */}
          <p className="pq-facts">{factsLine}</p>

          {/* 4 · Best score. Hidden entirely on a first attempt — a ring at 0/60
              above the words "best score" is a discouraging thing to put in
              front of a child who has not started. */}
          {history && (
            <button type="button" className="pq-best" onClick={onOpenHistory}>
              <ProgressRing
                value={history.best.right}
                max={history.best.total}
                size={84}
                label="BEST SCORE"
                idKey="cover"
              />
              <span className="pq-best-text">
                <p>
                  {`You've practised this paper `}
                  <b>{history.attempts === 1 ? 'once' : history.attempts === 2 ? 'twice' : `${history.attempts} times`}</b>
                  {'. Your best so far is '}
                  <b>{`${history.best.right}/${history.best.total}`}</b>
                  .
                </p>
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
        </div>

        <div className="pq-col-b">
          {/* 5 · Mode cards */}
          <div className="pq-divider">How do you want to do it?</div>
          {QUIZ_MODES.map((m) => (
            <ModeCard
              key={m}
              mode={m}
              selected={mode === m}
              disabled={m === QUIZ_MODE.EXAM && examLocked}
              lockCopy={m === QUIZ_MODE.EXAM ? lockCopy : null}
              durationMin={durationMin}
              durationExact={durationExact}
              onSelect={onModeChange}
            />
          ))}
          {examLocked && lockCopy?.action && (
            <p className="pq-fineprint">
              <Link to={lockCopy.actionHref} className="pq-chip">{lockCopy.action}</Link>
            </p>
          )}

          {/* 6 · Exam settings — Exam only; a clock-free mode has no use for it. */}
          {mode === QUIZ_MODE.EXAM && !examLocked && (
            <button
              type="button"
              className="pq-opt-row"
              role="switch"
              aria-checked={strictForward}
              onClick={() => onStrictForwardChange(!strictForward)}
            >
              <span className="pq-t">
                <b>Strict order</b>
                <span>Move forward only — you cannot return to a question once you leave it.</span>
              </span>
              <span className="pq-switch" aria-checked={strictForward} aria-hidden="true" />
            </button>
          )}

          {/* 7 · Start */}
          <div className="pq-stack" />
          <button
            type="button"
            className={`pq-cta ${mode === QUIZ_MODE.EXAM ? '' : 'is-secondary'}`}
            onClick={onStart}
            disabled={starting || (mode === QUIZ_MODE.EXAM && examLocked)}
          >
            {starting
              ? 'Getting your paper…'
              : mode === QUIZ_MODE.EXAM ? 'Start the exam' : 'Start practising'}
            {!starting && <IconNext size={18} />}
          </button>

          {startError && (
            <div className="pq-warn is-danger" style={{ marginTop: 12 }}>
              <IconRefresh size={19} />
              <p>{startError}</p>
            </div>
          )}

          {/* One line, and not the clock's rule again — the Exam card already
              says it cannot be paused. This is the leaving rule, plus the
              reload promise a child about to give up an hour needs BEFORE
              starting (§1b.7), demoted from a card to a footnote. */}
          <p className="pq-fineprint">
            {mode === QUIZ_MODE.EXAM
              ? 'Leaving early means this attempt is not counted. If your phone refreshes, you come straight back with the time you had left.'
              : 'No clock. Your place is saved as you go, and every answer is explained.'}
          </p>
        </div>
      </div>
    </div>
  )
}
