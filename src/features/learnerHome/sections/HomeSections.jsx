/**
 * My Subjects — the last block of the Z-Study Home (2026-12): one tile per
 * subject the grade takes, with its picture, its name and, once started, a
 * bar and a percentage. A grid on a computer, a row to swipe on a phone.
 *
 * Explore (Papers · Notes · Games tiles) left Home with Z-Study: the same
 * three are the tabs of the learner navigation on every screen, so the tiles
 * were a second door to each, one scroll apart from the first.
 *
 * Data still arrives pre-shaped from useLearnerDashboard — these
 * render only (spec §18: no per-card queries).
 */
import { Link, useNavigate } from 'react-router-dom'
import { Clock3 } from 'lucide-react'
import LearnerIcon, { subjectIconName } from '../components/LearnerIcon'
import { ProgressBar, EmptyState, SectionSkeleton } from '../components/LearnerPrimitives'
import { subjectRowParts, isQuietSubject, orderSubjectsForHome } from '../lib/subjectProgressCore'
import { capture } from '../../../utils/analytics'
import { SUBJECT_PICTURES, SUBJECT_PICTURE_BASE } from '../lib/subjectPictures'

// ── My Subjects ─────────────────────────────────────────────────────

/**
 * One look for every subject: the picture is the tile's only colour. The bar
 * is green on every tile, because green says how far, not which subject.
 */
const BAR_TONE = 'var(--lhx-green)'

/**
 * Is there a percentage to show?
 *
 * Only when the term was actually measured AND the learner has done something
 * in it. `percent == null` is the core saying it declined to measure — nothing
 * published, or a catalogue read that failed — and rendering that as 0% is the
 * bug this row is here to stop repeating.
 */
const showPercent = (s) => Boolean(s && s.started) && s.percent != null

// `openTerm`: the term a card opens its subject on, when it differs from the
// subject page's own default — in the holiday the cards count the term about
// to open, so tapping one lands on that term's tab, not the closed one.
export function MySubjectsSection({ subjects, activeTerm, openTerm = null, loading, overall = null }) {
  const navigate = useNavigate()
  // Every subject the grade is taught, always. This used to render only
  // the subjects that already had material — so a learner whose school had
  // one published note saw ONE subject card where the mockup shows seven,
  // and the list silently changed shape as content landed. A subject with
  // nothing published yet is still a subject the child takes; it says so on
  // the tile rather than being hidden or given a number.
  const summary = [
    activeTerm ? `Term ${activeTerm}` : null,
    overall != null ? `${overall}% done` : null,
  ].filter(Boolean).join(', ')

  return (
    <section className="lhx-section zs-subjects-section" aria-labelledby="lhx-subjects-title">
      <div className="zs-subjects-head">
        <h2 id="lhx-subjects-title" className="zs-card-title zs-on-page">My subjects</h2>
        {/* States the term the percentages are measured over, which is the
            one thing that makes them readable. */}
        {summary && <span className="zs-subjects-sum zs-on-page">· {summary}</span>}
        <Link to="/progress" className="zs-subjects-link zs-on-page">See my progress ›</Link>
      </div>
      {loading ? (
        <SectionSkeleton lines={4} height={56} />
      ) : (subjects || []).length === 0 ? (
        <div className="lhx-card"><EmptyState icon="learn">Your subjects will appear here once your grade is set.</EmptyState></div>
      ) : (
        <div className="zs-subjects" role="list">
          {/* Subjects with something to open come first; the ones whose
              material is still coming sit after, quieter. */}
          {orderSubjectsForHome(subjects).map((s) => {
            const picture = SUBJECT_PICTURES[s.id]
            const quiet = isQuietSubject(s)
            const { line, status } = subjectRowParts({ term: activeTerm, summary: s })
            return (
              <div role="listitem" key={s.id} className="zs-subject-item">
                <button
                  type="button"
                  className={`lhx-subject-row zs-subject lhx-press${quiet ? ' is-quiet' : ''}`}
                  onClick={() => {
                    capture('subject_opened', { subject: s.id, from: 'dashboard' })
                    // Its notes are in another term: let the page open that one.
                    navigate(openTerm && s.state !== 'notes-elsewhere' ? `/subjects/${s.id}?term=${openTerm}` : `/subjects/${s.id}`)
                  }}
                >
                  {picture ? (
                    <span className="lhx-subject-icon has-picture zs-subject-pic" aria-hidden="true">
                      <img src={`${SUBJECT_PICTURE_BASE}/${picture}.webp`} alt="" width="56" height="56" decoding="async" />
                    </span>
                  ) : (
                    <span className="lhx-subject-icon zs-subject-pic" aria-hidden="true">
                      <LearnerIcon name={subjectIconName(s.id)} size={24} />
                    </span>
                  )}
                  <span className="lhx-subject-main zs-subject-main">
                    <span className="lhx-subject-name zs-subject-name">{s.label}</span>
                    {/* A bar only where there is a measurement behind it.
                        "0%" beside an empty bar is not a measurement, and a
                        bar over material that does not exist is a claim. */}
                    {showPercent(s) && (
                      <span className="lhx-subject-progress zs-subject-progress">
                        <ProgressBar percent={s.percent} tone={BAR_TONE} label={`${s.label}: ${s.percent}% complete`} />
                        <span className="lhx-subject-pct zs-subject-pct">{s.percent}%</span>
                      </span>
                    )}
                    {status && (
                      <span className={`lhx-subject-status zs-subject-status${quiet ? ' is-soon' : ' is-todo'}`}>
                        {quiet && <Clock3 size={13} strokeWidth={2.4} aria-hidden="true" />}
                        {status}
                      </span>
                    )}
                    {/* The term and the count: the fraction the percentage is
                        made of. From `subjectRowParts`, the same verdict the
                        bar is drawn from, so the words and the number cannot
                        disagree. */}
                    <span className="lhx-subject-meta zs-subject-meta">{line}</span>
                  </span>
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
