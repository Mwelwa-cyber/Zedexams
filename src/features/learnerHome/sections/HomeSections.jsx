/**
 * The two list sections the mockup's Home carries below the cards:
 * Explore (the four gradient tiles) and My Subjects.
 *
 * The mockup's Home is exactly five blocks — countdown, Continue,
 * Today's Quiz, Explore, My subjects — so Recommended, the Daily Game
 * Challenge, Recent Activity and the Achievements summary left with
 * this step. Nothing they surfaced is lost: recent results live on
 * /my-results, achievements on /profile (the badge shelf and the XP
 * bar), and the daily game on the games hub's own challenge card.
 *
 * Data still arrives pre-shaped from useLearnerDashboard — these
 * render only (spec §18: no per-card queries).
 */
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Clock3 } from 'lucide-react'
import LearnerIcon, { subjectIconName } from '../components/LearnerIcon'
import { ProgressBar, EmptyState, SectionSkeleton } from '../components/LearnerPrimitives'
import { subjectRowParts, isQuietSubject, orderSubjectsForHome } from '../lib/subjectProgressCore'
import { capture } from '../../../utils/analytics'

// ── Explore (prototype .big-grid / .big-tile) ───────────────────────

// THREE tiles, not four. Timetable was added as a fourth in prototype v7
// and taken out again in v13, and the reason is on the same screen: the
// exam-countdown card sits directly above Explore and already opens the
// timetable. Two doors to one room, one of them a scroll apart from the
// other, is clutter rather than convenience — so the countdown keeps it.
const EXPLORE_TILES = [
  { key: 'papers', icon: '📄', title: 'Past Papers', sub: 'ECZ papers', to: '/papers', tone: 'lhx-bt-papers' },
  { key: 'notes', icon: '📚', title: 'Notes', sub: 'Read & revise', to: '/notes', tone: 'lhx-bt-notes' },
  { key: 'games', icon: '🎮', title: 'Games', sub: 'Play & learn', to: '/games', tone: 'lhx-bt-games' },
]

export function ExploreGrid() {
  const navigate = useNavigate()
  return (
    <section className="lhx-section" aria-labelledby="lhx-explore-title">
      <div className="lhx-section-head">
        <h2 id="lhx-explore-title" className="lhx-section-title">Explore</h2>
      </div>
      <div className="lhx-explore">
        {EXPLORE_TILES.map((tile) => (
          <button
            key={tile.key}
            type="button"
            className={`lhx-tile ${tile.tone} lhx-press`}
            aria-label={`${tile.title} — ${tile.sub}`}
            onClick={() => { capture('explore_opened', { tile: tile.key }); navigate(tile.to) }}
          >
            <span className="lhx-tile-icon" aria-hidden="true">{tile.icon}</span>
            <span className="lhx-tile-name">{tile.title}</span>
            <span className="lhx-tile-sub">{tile.sub}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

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

export function MySubjectsSection({ subjects, activeTerm, loading }) {
  const navigate = useNavigate()
  // Every subject the grade is taught, always. This used to render only
  // the subjects that already had material — so a learner whose school had
  // one published note saw ONE subject card where the mockup shows seven,
  // and the list silently changed shape as content landed. A subject with
  // nothing published yet is still a subject the child takes; it says so on
  // the row rather than being hidden or given a number.

  return (
    <section className="lhx-section" aria-labelledby="lhx-subjects-title">
      <div className="lhx-section-head">
        <h2 id="lhx-subjects-title" className="lhx-section-title">My subjects</h2>
        {/* The mockup's "Term 2" see-all slot. It states the term the
            percentages are measured over, which is the one thing that
            makes them readable — it is a label, not a link. */}
        {activeTerm && <span className="lhx-term-pill">Term {activeTerm}</span>}
      </div>
      {loading ? (
        <SectionSkeleton lines={4} height={56} />
      ) : (subjects || []).length === 0 ? (
        <div className="lhx-card"><EmptyState icon="learn">Your subjects will appear here once your grade is set.</EmptyState></div>
      ) : (
        <div className="lhx-subjects">
          {/* Subjects with something to open come first; the ones whose
              material is still coming sit below, quieter. `slot` is the
              subject's place in the grade's list, so its colour stays its
              own however the order changes. */}
          {orderSubjectsForHome(subjects).map((s) => {
            const i = SUBJECT_TONE_SLOT[s.id] ?? s.slot
            const picture = SUBJECT_PICTURES[s.id]
            const quiet = isQuietSubject(s)
            const { line, status } = subjectRowParts({ term: activeTerm, summary: s })
            return (
              <button
                key={s.id}
                type="button"
                className={`lhx-subject-row lhx-press${quiet ? ' is-quiet' : ''}`}
                /* The subject's own colour, handed to the card once: its
                   border, its % pill, its bar's track and its status pill
                   all draw from these two, so they stay one hue. */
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
                  <span className="lhx-subject-icon has-picture" aria-hidden="true">
                    <img src={`${SUBJECT_PICTURE_BASE}/${picture}.webp`} alt="" width="60" height="60" decoding="async" />
                  </span>
                ) : (
                  <span className={`lhx-subject-icon ${SUBJECT_TINTS[i % SUBJECT_TINTS.length]}`} aria-hidden="true">
                    <LearnerIcon name={subjectIconName(s.id)} size={24} />
                  </span>
                )}
                <span className="lhx-subject-main">
                  <span className="lhx-subject-name">{s.label}</span>
                  {/* The term and the count, then — on its own line, on every
                      card alike — what is true of it: nothing published yet,
                      or not started. A started subject's line already says how
                      far through it is, and its bar sits where the status
                      would. Both come from `subjectRowParts`, the same verdict
                      the bar is drawn from, so the words and the number cannot
                      disagree. */}
                  <span className="lhx-subject-meta" style={{ display: 'block' }}>{line}</span>
                  {status && (
                    <span className={`lhx-subject-status${quiet ? ' is-soon' : ' is-todo'}`}>
                      {quiet && <Clock3 size={14} strokeWidth={2.4} aria-hidden="true" />}
                      {status}
                    </span>
                  )}
                  {/* A bar is drawn only where there is a measurement behind it.
                      "0%" beside an empty bar is not a measurement — it is five
                      subjects' worth of zeroes the learner has to read past to
                      find the one they started — and a bar over material that
                      does not exist is worse: it is a claim. */}
                  {showPercent(s) && (
                    <span className="lhx-subject-progress">
                      <ProgressBar percent={s.percent} tone={SUBJECT_TONES[i % SUBJECT_TONES.length]} label={`${s.label}: ${s.percent}% complete`} />
                      <span className="lhx-subject-pct">{s.percent}%</span>
                    </span>
                  )}
                </span>
                <ChevronRight size={20} className="lhx-chevron" aria-hidden="true" />
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
