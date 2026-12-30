/**
 * The runner's pop-ups: the review grid, the hand-in question, the leaving
 * question, and the cover's two (end an exam, start practice again).
 *
 * All of them are the shared `BottomSheet`, so Escape, a tap outside, a swipe
 * and the phone's or browser's Back close them the same way as every other
 * learner pop-up. Closing is always the harmless answer: it means "stay".
 * The pop-up is drawn on <body>, outside `.pq`, so the contents bring the
 * quiz's own colours with them (`pq pq-pop`).
 *
 * §8's carried-over guardrail: "the 'leave' path always has a way out that is
 * not the guardian and not a dead end." Every sheet has at least two ways out
 * and the least destructive one is the main button.
 */

import BottomSheet from '../../../../shared/components/BottomSheet'
import { useLeavingZing } from '../../../../shared/characters/LeavingZing'
import { CELL } from '../lib/reviewGrid'
import { formatDuration } from '../lib/examClock'
import { IconBolt, IconClock, IconFlag, IconWarn } from './QuizIcons'

function Sheet({ title, onClose, busy = false, children }) {
  return (
    <BottomSheet look="learner" open onClose={onClose} title={title} busy={busy}>
      <div className="pq pq-pop">{children}</div>
    </BottomSheet>
  )
}

/** §2 — every question as a cell. Tap to jump. */
export function ReviewGridSheet({
  cells,
  summary,
  onJump,
  onClose,
  currentIndex,
  // Practice: questions past the first unanswered one are shown but cannot
  // be opened — practice goes back freely, never skips ahead. Exam: no limit.
  maxIndex = Number.POSITIVE_INFINITY,
  // Practice has no flags, so its legend and count leave them out.
  showFlags = true,
}) {
  const limited = Number.isFinite(maxIndex)
  return (
    <Sheet title="Your paper" onClose={onClose}>
      <p className="pq-lede">
        {limited ? 'Tap a question you have answered to look at it again.' : 'Tap any question to jump to it.'}
      </p>
      <div className="pq-legend">
        <span><i className="pq-dot is-answered" />Answered</span>
        <span><i className="pq-dot is-blank" />Not answered</span>
        {showFlags && <span><i className="pq-dot is-flagged" />Flagged</span>}
      </div>
      <div className="pq-grid">
        {cells.map((c) => {
          const locked = c.index > maxIndex
          return (
            <button
              type="button"
              key={c.questionId}
              className={[
                'pq-cell',
                c.state === CELL.ANSWERED ? 'is-answered' : '',
                showFlags && c.flagged ? 'is-flagged' : '',
                c.current ? 'is-current' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => onJump(c.index)}
              disabled={locked}
              aria-label={`Question ${c.label}${c.state === CELL.ANSWERED ? ', answered' : ', not answered'}${showFlags && c.flagged ? ', flagged' : ''}`}
              aria-current={c.current ? 'true' : undefined}
            >
              {c.label}
            </button>
          )
        })}
      </div>
      <p className="pq-fineprint">
        {`${summary.answered} of ${summary.total} answered`}
        {showFlags && summary.flagged > 0 ? ` · ${summary.flagged} flagged` : ''}
      </p>
      <div className="lhx-popup-actions">
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={onClose}>
          {`Back to question ${currentIndex + 1}`}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * §2 — the submit confirmation. Counts blanks and flags, states the time left,
 * and offers "go to the first blank one".
 *
 * The copy tells the truth: a guess costs you nothing. That line is not
 * encouragement, it is the actual scoring rule, and a learner who does not
 * know it leaves marks on the table out of caution.
 *
 * It stays open while the paper is being marked: the tap is answered on the
 * button that was pressed, and nothing can close it until the reply is in.
 */
export function SubmitSheet({ summary, lines, secondsLeft, showClock, onGoToBlank, onSubmit, onClose, submitting }) {
  const blank = summary.firstBlankIndex != null
  return (
    <Sheet title="Finish the exam?" onClose={onClose} busy={submitting}>
      {submitting ? (
        <p className="pq-lede" role="status">Your answers are being marked. Keep this page open.</p>
      ) : (
        <>
          <p className="pq-lede">
            Once you submit, your answers are marked and you will see everything you got right and wrong.
          </p>
          {lines.map((l) => (
            <div className="pq-warn" key={l.text}>
              {l.icon === 'flag' ? <IconFlag size={19} /> : <IconWarn size={19} />}
              <p>{l.text}</p>
            </div>
          ))}
          {showClock && (
            <div className="pq-warn">
              <IconClock size={19} />
              <p>{'You still have '}<b>{formatDuration(secondsLeft)}</b>{' left.'}</p>
            </div>
          )}
        </>
      )}
      <div className="lhx-popup-actions">
        {blank && (
          <button
            type="button"
            className="lhx-btn lhx-btn-second lhx-btn-block"
            onClick={() => onGoToBlank(summary.firstBlankIndex)}
            disabled={submitting}
          >
            Go to the first blank one
          </button>
        )}
        <button
          type="button"
          className="lhx-btn lhx-btn-primary lhx-btn-block"
          onClick={onSubmit}
          disabled={submitting}
          aria-busy={submitting || undefined}
        >
          {submitting ? 'Marking your paper…' : 'Submit my answers'}
        </button>
        <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-block" onClick={onClose} disabled={submitting}>
          Keep working
        </button>
      </div>
    </Sheet>
  )
}

/**
 * §2 — the exit sheet. Four ways on, the harmless ones first.
 *
 * "Leave for now" ends nothing: the exam stays on the server with its clock
 * running, exactly as it does when the page is closed, and the cover offers
 * "Carry on the exam". Only the red button ends it.
 *
 * Zing asks with them, sadly, and jumps or waves at "Stay" and "Leave for now"
 * (LeavingZing.jsx). The two that end the exam go to the server at once.
 */
export function ExitSheet({
  answered, total, until = '', onStay, onLeaveForNow, onSwitchToPractice, onLeave,
  // 'leave' or 'switch' while the server is being told; '' otherwise.
  working = '',
}) {
  const busy = Boolean(working)
  const { zing, said, answer, hurry } = useLeavingZing({ open: true })
  const hush = said ? { visibility: 'hidden' } : undefined
  return (
    <Sheet title={said || 'Leave the exam?'} onClose={() => { if (!hurry()) onStay() }} busy={busy}>
      {zing}
      <p className="pq-lede" style={hush}>
        {'You have answered '}
        <b>{`${answered} of ${total}`}</b>
        {' questions. If you leave for now your answers are kept, but the clock does not stop'}
        {until ? <>{'. It runs out at '}<b>{until}</b></> : null}
        .
      </p>
      <div className="lhx-popup-actions" style={hush}>
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => answer('glad', onStay)} disabled={busy}>Stay in the exam</button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => answer('bye', onLeaveForNow)} disabled={busy}>
          {until ? `Leave for now. Clock runs until ${until}` : 'Leave for now. The clock keeps running'}
        </button>
        <button type="button" className="lhx-btn lhx-btn-danger lhx-btn-block" onClick={onLeave} disabled={busy} aria-busy={working === 'leave' || undefined}>
          {working === 'leave' ? 'Ending the exam…' : 'End the exam with no score'}
        </button>
      </div>
      <p className="pq-pop-foot" style={hush}>
        <IconBolt size={17} />
        <button type="button" className="pq-textbtn" onClick={onSwitchToPractice} disabled={busy}>
          {working === 'switch' ? 'Opening practice…' : 'Switch to practice (this ends the exam)'}
        </button>
      </p>
    </Sheet>
  )
}

/**
 * The cover's question before practice closes an exam still running on the
 * paper. The server keeps one run per paper, so the exam would end unmarked.
 */
export function EndExamSheet({ answered, total, minutesLeft, onCarryOn, onPractise, onClose }) {
  return (
    <Sheet title="End your exam?" onClose={onClose}>
      <p className="pq-lede">Your exam on this paper is still running. If you start practice, the exam ends and you get no score.</p>
      <div className="pq-warn is-danger">
        <IconWarn size={19} />
        <p>
          {'You have answered '}
          <b>{`${answered} of ${total}`}</b>
          {' questions and have '}
          <b>{`${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'}`}</b>
          {' left.'}
        </p>
      </div>
      <div className="lhx-popup-actions">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onCarryOn}>Carry on the exam</button>
        <button type="button" className="lhx-btn lhx-btn-danger lhx-btn-block" onClick={onPractise}>End the exam and practise</button>
      </div>
    </Sheet>
  )
}

/** The cover's question before a half-done practice run is thrown away. */
export function StartAgainSheet({ question, onCarryOn, onStartAgain, onClose, busy }) {
  return (
    <Sheet title="Start again from question 1?" onClose={onClose} busy={busy}>
      <p className="pq-lede">{`You are on question ${question}. Starting again clears the answers you gave in this practice.`}</p>
      <div className="lhx-popup-actions">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onCarryOn} disabled={busy}>
          {`Carry on from question ${question}`}
        </button>
        <button
          type="button"
          className="lhx-btn lhx-btn-danger lhx-btn-block"
          onClick={onStartAgain}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          Start again
        </button>
      </div>
    </Sheet>
  )
}
