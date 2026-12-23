/**
 * ContinueLearningCard — since the Z-Study Home (2026-12) the mockup's slim
 * orange row: a book tile, "CONTINUE LEARNING", the subject and topic, the
 * term, a white progress bar and one Continue button. On a phone the button
 * shrinks to a round play button (CSS only; its name stays the same).
 *
 * One intelligent resume drives it (pickLearningResume: a note or lesson
 * the learner actually read, recently). With nothing to resume it becomes
 * "Start here" / "Up next" (pickStartHere: the next unread topic with real
 * content). Hidden values are never faked: with neither, the card invites
 * the learner to pick a subject from the list below.
 *
 * The second "Open Notes" button the old card carried is gone — the
 * mockup's card has exactly one action, and Notes is a tab plus an
 * Explore tile, so nothing became unreachable.
 */
import { useNavigate } from 'react-router-dom'
import { EmptyState, SectionSkeleton } from '../components/LearnerPrimitives'
import { capture } from '../../../utils/analytics'

const PlayIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
)
const BookIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2z" /><path d="M12 6.5v13" />
  </svg>
)

/** The slim orange row (mockup "CONTINUE LEARNING"). */
function ContinueRow({ kicker, subject, title, sub, percent = 0, action, ariaAction, onGo }) {
  return (
    <section className="zs-continue" aria-labelledby="lhx-continue-title">
      <span className="zs-continue-ic"><BookIcon /></span>
      <div className="zs-continue-main">
        <p id="lhx-continue-title" className="zs-continue-kicker">{kicker}</p>
        <p className="zs-continue-title">
          {subject && <span className="zs-continue-subject">{subject} </span>}
          <span className="zs-continue-topic">{subject ? '· ' : ''}{title}</span>
        </p>
        {sub && <p className="zs-continue-sub">{sub}</p>}
      </div>
      {/* The bar is drawn only when there is real progress to draw — a
          0% bar on a not-yet-started topic reads as a stalled one. */}
      {percent > 0 && (
        <div className="zs-continue-progress">
          <div
            className="zs-continue-bar"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${title}: ${percent}% complete`}
          >
            <i style={{ width: `${percent}%` }} />
          </div>
          <span className="zs-continue-pct" aria-hidden="true">{percent}%</span>
        </div>
      )}
      <button type="button" className="zs-continue-btn" onClick={onGo} aria-label={ariaAction}>
        <span className="zs-continue-btn-text">{action}</span>
        <PlayIcon />
      </button>
    </section>
  )
}

export default function ContinueLearningCard({ resume, startHere = null, activeTerm, loading }) {
  const navigate = useNavigate()

  if (loading) {
    return (
      <section className="zs-card zs-continue-empty" aria-label="Continue learning">
        <SectionSkeleton lines={2} />
      </section>
    )
  }

  // Nothing to resume, but something worth reading next (pickStartHere).
  // Never labelled "continue": the learner has not been here. "Up next" when
  // earlier topics in the subject are done, "Start here" when it is the first.
  // The term printed is the item's OWN: in the holiday the next topic belongs
  // to the term about to open, not the one that just closed.
  if (!resume && startHere) {
    const term = startHere.term ?? activeTerm
    const kicker = startHere.reason === 'next' ? 'UP NEXT' : 'START HERE'
    const subLine = [
      term ? `Term ${term}` : null,
      startHere.total > 1 ? `Topic ${startHere.position} of ${startHere.total}` : null,
    ].filter(Boolean).join(' · ')
    const start = () => {
      capture('start_here_opened', { id: startHere.id, subject: startHere.subjectId, reason: startHere.reason })
      navigate(`/notes/${startHere.id}`)
    }
    return (
      <ContinueRow
        kicker={kicker}
        subject={startHere.subjectLabel}
        title={startHere.title}
        sub={subLine}
        action="Start"
        ariaAction={`Start learning ${startHere.title}`}
        onGo={start}
      />
    )
  }

  if (!resume) {
    // No button here: the full subjects list renders right below on Home.
    return (
      <section className="zs-card zs-continue-empty" aria-labelledby="lhx-continue-title">
        <p id="lhx-continue-title" className="lhx-kicker">Continue learning</p>
        <EmptyState icon="learn">
          Choose a subject below to begin learning.
        </EmptyState>
      </section>
    )
  }

  const target = resume.kind === 'quiz'
    ? `/quiz/${resume.id}`
    : resume.kind === 'lesson'
      ? `/lessons/${resume.id}`
      : `/notes/${resume.id}`
  const go = () => {
    capture('lesson_resumed', { kind: resume.kind, id: resume.id })
    navigate(target)
  }

  // Only the note's own term, never the running one: a note whose term is not
  // known (`resume.term` null) names none.
  const resumeTerm = resume.term ?? null
  const subLine = [resumeTerm ? `Term ${resumeTerm}` : null, resume.detail].filter(Boolean).join(' · ')
  const percent = Math.max(0, Math.min(100, Math.round(Number(resume.percent) || 0)))

  return (
    <ContinueRow
      kicker="CONTINUE LEARNING"
      subject={resume.subjectLabel}
      title={resume.title}
      sub={subLine}
      percent={percent}
      action="Continue"
      ariaAction={resume.kind === 'quiz' ? `Continue quiz: ${resume.title}` : `Continue learning ${resume.title}`}
      onGo={go}
    />
  )
}
