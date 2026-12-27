/**
 * Right-rail panels (also stacked below the viewer on mobile): the quiz
 * launcher, the paper-information card, and the learner's practice
 * progress. All data comes from existing reads — no new writes. A teacher
 * (`papersOnly`) gets the paper-information card alone.
 *
 * `InfoRow` is imported rather than co-located: the details panel is not its
 * only plausible consumer, and it is nine lines of pure markup.
 *
 * The quiz card is also exported on its own (`PaperQuizPanel`): on a phone it
 * sits under the paper's title, so the one start button is on screen when the
 * page opens instead of below twenty pages of paper.
 */
import { Link } from 'react-router-dom'
import { Check, Clock, Info, PencilLine, TrophyIcon } from '../../../../shared/components/icons'
import { QUIZ_PENDING_COPY } from '../../../../utils/pastPaperQuizStatus'
import { resolveExamSpec } from '../../../../utils/paperExamSpec'
import {
  PAPER_QUIZ_STATE, PAPER_QUIZ_STATE_COPY, paperTimeLabel,
} from '../../lib/paperQuizReady'
import { carryOnHref } from '../../lib/carryOnCore'
import { quizPath } from '../../lib/paperNav'
import { subjectMeta } from '../../lib/paperVisuals'
import { answersPath } from '../../quiz/lib/pastAnswers'
import { QUIZ_MODE } from '../../quiz/lib/quizModes'
import InfoRow from './InfoRow'
import { formatDuration, formatUpdated } from './paperFormat'

/**
 * The paper's length and question count, from the ONE resolver the quiz cover
 * and the exam clock use (functions/shared/paperQuiz/examSpec.js). This panel
 * used to guess a minute a question on its own, so a paper could advertise
 * "50m" here, offer a 90-minute exam one tap away, and print "60 MINUTES" on
 * its own first page.
 */
export function paperExamSpec(paper, quizCheck) {
  const questionCount = quizCheck?.questionCount || null
  return resolveExamSpec({ paper, questionCount })
}

/**
 * The quiz card. A start button is drawn ONLY when the quiz is READY — the
 * quiz document was read as this visitor and is published with questions in
 * it. Every other state says what is true and offers no way in, because a
 * button that leads to "Quiz not available" is worse than no button.
 *
 * `carryOnMode` ('exam' | 'practice') is set when the page was opened from a
 * Carry on button on the Papers list (`?carryOn=`): the button then reads
 * "Carry on quiz" and opens the quiz in that run's mode, where Start picks the
 * run up. Without it the button is "Start quiz", as before.
 */
export function PaperQuizPanel({ paper, paperId, quizState, quizCheck, onRetryCheck, carryOnMode = null, instead = null }) {
  const examSpec = paperExamSpec(paper, quizCheck)
  const questionCount = quizCheck?.questionCount || examSpec.declaredQuestionCount || null
  const time = paperTimeLabel(examSpec)

  if (quizState === PAPER_QUIZ_STATE.READY) {
    return (
      <section className="zs-paper-card" aria-label="Quiz">
        <div className="zs-paper-card-head">
          <span className="zs-paper-badge is-ok" aria-hidden="true">
            <Check size={16} strokeWidth={3} />
          </span>
          <h2 className="zs-paper-card-h">Quiz available</h2>
        </div>
        <dl className="zs-paper-stats">
          {questionCount ? (
            <div className="zs-paper-stat">
              <dt>Questions</dt>
              <dd>{questionCount}</dd>
            </div>
          ) : null}
          {time ? (
            <div className="zs-paper-stat">
              <dt>{examSpec.exact ? 'Time allowed' : 'Time'}</dt>
              <dd>{time}</dd>
            </div>
          ) : null}
        </dl>
        <Link to={carryOnMode ? carryOnHref(paperId, carryOnMode) : `/papers/${paperId}/quiz`} className="lhx-btn lhx-btn-primary lhx-btn-block zs-paper-gap">
          <PencilLine size={18} strokeWidth={2.4} /> {carryOnMode ? 'Carry on quiz' : 'Start quiz'}
        </Link>
      </section>
    )
  }

  const copy = quizState === PAPER_QUIZ_STATE.PENDING
    ? {
      heading: QUIZ_PENDING_COPY.learnerHeading,
      body: `${QUIZ_PENDING_COPY.learnerBody.charAt(0).toUpperCase()}${QUIZ_PENDING_COPY.learnerBody.slice(1)}`,
    }
    : (PAPER_QUIZ_STATE_COPY[quizState] || PAPER_QUIZ_STATE_COPY[PAPER_QUIZ_STATE.OFF])

  /* Informational only — nothing here starts a quiz. The paper itself stays
     fully readable and downloadable; only the quiz launcher is withheld. */
  return (
    <section
      className="zs-paper-card is-quiet"
      aria-label="Quiz"
      aria-busy={quizState === PAPER_QUIZ_STATE.CHECKING ? true : undefined}
    >
      <div className="zs-paper-card-head">
        <span className="zs-paper-badge" aria-hidden="true">
          <Clock size={18} strokeWidth={2.2} />
        </span>
        <h2 className="zs-paper-card-h">{copy.heading}</h2>
      </div>
      <p className="zs-paper-card-p">{copy.body}</p>
      {quizState === PAPER_QUIZ_STATE.UNKNOWN && onRetryCheck ? (
        <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block zs-paper-gap" onClick={onRetryCheck}>
          Try again
        </button>
      ) : null}
      {/* Not a dead end: the newest paper in this subject that has a quiz. */}
      {instead ? (
        <Link to={quizPath(instead.id)} className="lhx-btn lhx-btn-primary lhx-btn-block zs-paper-gap">
          {`Practise ${subjectMeta(instead.subject).label} ${instead.year} instead`}
        </Link>
      ) : null}
    </section>
  )
}

function PaperPanels({
  paper, paperId, quizState, quizCheck, onRetryCheck, showQuiz = true, carryOnMode = null, instead = null,
  papersOnly = false, subjectLabel, totalPages, timedExamAvailable, attemptCount, bestTime, avgTime, quizRecord = null,
}) {
  const examSpec = paperExamSpec(paper, quizCheck)
  const time = paperTimeLabel(examSpec)
  return (
    <>
      {showQuiz && !papersOnly && (
        <PaperQuizPanel
          paper={paper}
          paperId={paperId}
          quizState={quizState}
          quizCheck={quizCheck}
          onRetryCheck={onRetryCheck}
          carryOnMode={carryOnMode}
          instead={instead}
        />
      )}

      {/* Paper information */}
      <section className="zs-paper-card">
        <div className="zs-paper-card-head">
          <Info size={18} strokeWidth={2.4} className="theme-accent-text" />
          <h2 className="zs-paper-card-h">Paper information</h2>
        </div>
        <dl className="space-y-2 text-sm">
          <InfoRow label="Year" value={paper.year} />
          <InfoRow label="Subject" value={subjectLabel} />
          <InfoRow label="Grade" value={paper.grade} />
          <InfoRow label="Paper type" value={paper.paperNumber ? `Paper ${paper.paperNumber}` : 'National Examination'} />
          <InfoRow label="Language" value="English" />
          {totalPages ? <InfoRow label="Total pages" value={totalPages} /> : null}
          {time ? <InfoRow label="Time allowed" value={time} /> : null}
          {examSpec.declaredQuestionCount ? <InfoRow label="Questions" value={examSpec.declaredQuestionCount} /> : null}
          <InfoRow label="Exam board" value={paper.examBoard || 'ECZ'} />
          <InfoRow label="Last updated" value={formatUpdated(paper.updatedAt)} />
        </dl>
      </section>

      {/* Progress: the marked quiz and the timed practice, named apart. */}
      {!papersOnly && (
        <section className="zs-paper-card">
          <div className="zs-paper-card-head">
            <TrophyIcon size={18} strokeWidth={2.4} className="theme-accent-text" />
            <h2 className="zs-paper-card-h">Your progress</h2>
          </div>
          {quizRecord && (
            <>
              <h3 className="zs-paper-prog-h">Quiz, as an exam</h3>
              <dl className="zs-paper-stats">
                <div className="zs-paper-stat">
                  <dt>Tries</dt>
                  <dd>{quizRecord.attempts}</dd>
                </div>
                <div className="zs-paper-stat">
                  <dt>Best score</dt>
                  <dd>{`${Math.round(quizRecord.best.percent)}%`}</dd>
                </div>
              </dl>
              <Link to={answersPath(paperId, QUIZ_MODE.EXAM)} className="lhx-btn lhx-btn-second lhx-btn-block zs-paper-gap">
                See my answers
              </Link>
            </>
          )}
          {attemptCount > 0 && (
            <>
              <h3 className="zs-paper-prog-h">Timed practice</h3>
              <dl className="zs-paper-stats is-three">
                <div className="zs-paper-stat">
                  <dt>Tries</dt>
                  <dd>{attemptCount}</dd>
                </div>
                <div className="zs-paper-stat">
                  <dt>Best time</dt>
                  <dd>{formatDuration(bestTime)}</dd>
                </div>
                <div className="zs-paper-stat">
                  <dt>Average</dt>
                  <dd>{formatDuration(avgTime)}</dd>
                </div>
              </dl>
            </>
          )}
          {!quizRecord && attemptCount === 0 && (
            <p className="zs-paper-card-p">
              {quizState === PAPER_QUIZ_STATE.READY
                ? 'Take the quiz as an exam, or do the paper with a timer. Your best results show here.'
                : 'Nothing here yet. Do the paper with a timer to see your time here.'}
            </p>
          )}
          {timedExamAvailable ? (
            <Link to={`/papers/${paperId}/practice`} className="lhx-btn lhx-btn-second lhx-btn-block zs-paper-gap">
              {attemptCount > 0 ? 'Do timed practice again' : 'Timed practice'}
            </Link>
          ) : (
            <Link to={`/login?next=/papers/${paperId}`} className="lhx-btn lhx-btn-second lhx-btn-block zs-paper-gap">
              Sign in to practise
            </Link>
          )}
        </section>
      )}
    </>
  )
}

export default PaperPanels
