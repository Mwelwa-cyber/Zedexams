/**
 * ContinueLearningCard — the first big thing on Home: the orange card that
 * says what to do now. The subject's picture, "Continue learning · English",
 * the note's full title (two lines when it needs them), the term, how far the
 * learner got, and one Continue button.
 *
 * The whole card answers a tap. There is still ONE button, for a screen
 * reader: its tap area is stretched over the card by CSS (zStudyHome.css).
 *
 * One intelligent resume drives it (pickLearningResume: a note or lesson
 * the learner actually read, recently). With nothing to resume it becomes
 * "Start here" / "Up next" (pickStartHere: the next unread topic with real
 * content). Hidden values are never faked: with neither, the card invites
 * the learner to pick a subject from the list below.
 *
 * One action only: Notes is a tab, so there is no second button here.
 */
import { useNavigate } from 'react-router-dom'
import { EmptyState, SectionSkeleton } from '../components/LearnerPrimitives'
import { capture } from '../../../utils/analytics'
import { subjectPictureUrl } from '../lib/subjectPictures'

const PlayIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
)
const BookIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2z" /><path d="M12 6.5v13" />
  </svg>
)

function ContinueRow({ kicker, subject, subjectId, title, sub, percent = 0, action, ariaAction, onGo }) {
  const picture = subjectPictureUrl(subjectId)
  return (
    <section className="zs-continue" aria-labelledby="lhx-continue-title">
      <span className="zs-continue-ic" aria-hidden="true">
        {picture ? <img src={picture} alt="" width="52" height="52" decoding="async" /> : <BookIcon />}
      </span>
      <div className="zs-continue-main">
        <p id="lhx-continue-title" className="zs-continue-kicker">
          {kicker}
          {subject && <span className="zs-continue-subject"> · {subject}</span>}
        </p>
        <h2 className="zs-continue-title">{title}</h2>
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
    const kicker = startHere.reason === 'next' ? 'Up next' : 'Start here'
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
        subjectId={startHere.subjectId}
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
      kicker="Continue learning"
      subject={resume.subjectLabel}
      subjectId={resume.subject}
      title={resume.title}
      sub={subLine}
      percent={percent}
      action="Continue"
      ariaAction={resume.kind === 'quiz' ? `Continue quiz: ${resume.title}` : `Continue learning ${resume.title}`}
      onGo={go}
    />
  )
}
