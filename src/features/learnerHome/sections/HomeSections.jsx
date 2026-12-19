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

// ── My Subjects ─────────────────────────────────────────────────────

const SUBJECT_TINTS = ['lhx-tint-green', 'lhx-tint-blue', 'lhx-tint-pink', 'lhx-tint-orange', 'lhx-tint-purple']

/**
 * Two arrays, because the subject hue does two jobs with two different
 * legibility floors, and one array was serving both.
 *
 * TONES fill the progress bar — a graphical object, judged against the
 * track it sits in. INKS are the percentage printed beside it at 13px —
 * text, judged against the white card, where the bright hues measure
 * 2.4:1 (green) and 2.8:1 (orange). The `*-deep` tokens already existed
 * for exactly this and had no consumer; this is it.
 *
 * They stay parallel: index `i` must name the same hue in both, or a
 * row's bar and its number stop being the same colour.
 */
const SUBJECT_TONES = ['var(--lhx-green)', 'var(--lhx-blue)', 'var(--lhx-pink)', 'var(--lhx-orange)', 'var(--lhx-purple)']
const SUBJECT_INKS = ['var(--lhx-green-deep)', 'var(--lhx-blue-deep)', 'var(--lhx-pink-deep)', 'var(--lhx-orange-deep)', 'var(--lhx-purple-deep)']

/**
 * The owner's subject pictures (cut from their own design, Dec 2026): each is
 * an illustration already sitting on its rounded coloured tile, ~5 KB WebP.
 * Keyed by curriculum subject id. A subject without one keeps the line icon
 * on a tinted tile.
 */
const SUBJECT_PICTURE_BASE = '/assets/learner/subject-tiles'
const SUBJECT_PICTURES = {
  english: 'english',
  mathematics: 'mathematics',
  science: 'integrated-science',
  'social-studies': 'social-studies',
  technology: 'technology',
  'expressive-arts': 'expressive-arts',
  'home-economics': 'home-economics',
}
/**
 * Each pictured subject's card colour, as an index into the TONES/INKS above,
 * so the border and pills match the colour baked into its picture whatever
 * order the subjects arrive in. Others fall back to their slot.
 */
const SUBJECT_TONE_SLOT = {
  english: 0,
  mathematics: 1,
  science: 2,
  'social-studies': 3,
  technology: 4,
  'expressive-arts': 0,
  'home-economics': 1,
}

/**
 * Is there a percentage to show?
 *
 * Only when the term was actually measured AND the learner has done something
 * in it. `percent == null` is the core saying it declined to measure — nothing
 * published, or a catalogue read that failed — and rendering that as 0% is the
 * bug this row is here to stop repeating.
 */
const showPercent = (s) => Boolean(s && s.started) && s.percent != null

export function MySubjectsSection({ subjects, activeTerm, loading, overall = null }) {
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
              material is still coming sit after, quieter. `slot` is the
              subject's place in the grade's list, so its colour stays its
              own however the order changes. */}
          {orderSubjectsForHome(subjects).map((s) => {
            const i = SUBJECT_TONE_SLOT[s.id] ?? s.slot
            const picture = SUBJECT_PICTURES[s.id]
            const quiet = isQuietSubject(s)
            const { line, status } = subjectRowParts({ term: activeTerm, summary: s })
            return (
              <div role="listitem" key={s.id} className="zs-subject-item">
                <button
                  type="button"
                  className={`lhx-subject-row zs-subject lhx-press${quiet ? ' is-quiet' : ''}`}
                  /* The subject's own colour, handed to the tile once: its
                     border, its bar and its percentage all draw from these
                     two, so they stay one hue. */
                  style={{
                    '--lhx-sub-tone': SUBJECT_TONES[i % SUBJECT_TONES.length],
                    '--lhx-sub-ink': SUBJECT_INKS[i % SUBJECT_INKS.length],
                  }}
                  onClick={() => {
                    capture('subject_opened', { subject: s.id, from: 'dashboard' })
                    navigate(`/subjects/${s.id}`)
                  }}
                >
                  {picture ? (
                    <span className="lhx-subject-icon has-picture zs-subject-pic" aria-hidden="true">
                      <img src={`${SUBJECT_PICTURE_BASE}/${picture}.webp`} alt="" width="56" height="56" decoding="async" />
                    </span>
                  ) : (
                    <span className={`lhx-subject-icon zs-subject-pic ${SUBJECT_TINTS[i % SUBJECT_TINTS.length]}`} aria-hidden="true">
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
                        <ProgressBar percent={s.percent} tone={SUBJECT_TONES[i % SUBJECT_TONES.length]} label={`${s.label}: ${s.percent}% complete`} />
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
