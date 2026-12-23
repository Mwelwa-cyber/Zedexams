/**
 * QuizList — the authored quiz library at /quizzes/all ("All quizzes", one
 * tap from Take a quiz).
 *
 * Z-Study look (2026-12): it renders inside the learner shell (LearnerLayout)
 * and paints itself from the .lhx tokens in ../quizList.css, so it follows the
 * learner's light or Night theme like Take a quiz does. It used to mount the
 * legacy Navbar and a pinned light palette (`.force-light-theme`). What it
 * does is unchanged: grade and term filters, search, a card per subject that
 * opens to its quizzes, demo locks and the upgrade sheet.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Lock,
  PencilLine,
  Play,
  Search,
  Sparkles,
  StarIcon,
  X,
} from '../../../shared/components/icons'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useSubscription } from '../../../hooks/useSubscription'
import { useAuth } from '../../../contexts/AuthContext'
import UpgradeModal from '../../../components/subscription/UpgradeModal'
import ComingSoon from '../../../shared/components/ComingSoon'
import Icon from '../../../shared/components/Icon'
import Skeleton from '../../../shared/components/Skeleton'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { QuizzesHubTour } from '../../../shared/components/learnerTours'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'
import { PAPER_SUBJECTS } from '../../../config/curriculum'
import { buildLibrarySubjects } from '../lib/quizLibrarySubjects.js'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import '../../../shared/styles/learnerTheme.css'
import '../quizList.css'

// ── Config ────────────────────────────────────────────────────────────────
// A filter on the canonical ladder — see FEATURE_GRADE_RESTRICTIONS.
const GRADES = gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code))
const TERMS  = ['1', '2', '3']

// Every subject the quiz editor offers gets a tile; see quizLibrarySubjects.
const SUBJECTS = buildLibrarySubjects(PAPER_SUBJECTS)

// Process-lived cache of fetched quiz lists, keyed by `grade|term`. The library
// is read on every mount of this page — and learners bounce in and out of it
// constantly (open a quiz, take it, come back). Without a cache each return trip
// re-downloads the whole grade's catalogue and shows a spinner again. We keep
// the last result per filter and render it instantly on revisit, then refresh in
// the background (stale-while-revalidate) so the list still picks up new quizzes.
// Module scope (not a ref) so it survives unmount; harmless to leak — it's small
// metadata and naturally bounded by the grade/term filter combinations.
const quizListCache = new Map()

function difficultyClass(count = 0) {
  if (count > 30) return 'is-long'
  if (count > 15) return 'is-mid'
  return 'is-short'
}

function resolveDefaultGrade(profileGrade) {
  const value = profileGrade == null ? '' : String(profileGrade)
  return GRADES.includes(value) ? value : GRADES[0]
}

// CBC exam policy: a learner's grade builds on the grades below it, so
// quizzes from lower grades stay visible for revision. Grade 4 sees only
// Grade 4; Grade 5 sees 4–5; Grade 6 sees 4–6; Grade 7 sees everything.
function resolveAllowedGrades(profileGrade) {
  const value = profileGrade == null ? '' : String(profileGrade)
  if (!GRADES.includes(value)) return GRADES
  const ceiling = GRADES.indexOf(value)
  return GRADES.slice(0, ceiling + 1)
}

// ── Inline quiz row (revealed inside an expanded subject card) ─────────────
function QuizRow({ quiz, locked, onStart }) {
  return (
    <button
      type="button"
      onClick={() => onStart(quiz.id, locked)}
      aria-label={locked ? `Unlock ${quiz.title}` : `Start ${quiz.title}`}
      className={`zs-ql-quiz${locked ? ' is-locked' : ''}`}
    >
      <span className="zs-ql-quiz-icon" aria-hidden="true">
        <Icon as={locked ? Lock : Play} size="sm" />
      </span>
      <span className="zs-ql-quiz-main">
        <span className="zs-ql-quiz-title">
          <span className="zs-ql-quiz-name">{quiz.title}</span>
          {quiz.isDemo && <span className="zs-ql-tag is-demo">Demo</span>}
        </span>
        {quiz.topic && <span className="zs-ql-quiz-topic">{quiz.topic}</span>}
        <span className="zs-ql-quiz-meta">
          {/* Only what the quiz really has: many carry no length or term. */}
          {quiz.questionCount > 0 && (
            <span className={`zs-ql-meta ${difficultyClass(quiz.questionCount)}`}>
              <Icon as={ClipboardList} size="xs" /> {quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'}
            </span>
          )}
          {quiz.duration > 0 && (
            <span className="zs-ql-meta">
              <Icon as={Clock} size="xs" /> {quiz.duration} min
            </span>
          )}
          {quiz.term && <span className="zs-ql-tag">Term {quiz.term}</span>}
          {quiz.totalMarks > 0 && (
            <span className="zs-ql-meta">
              <Icon as={StarIcon} size="xs" /> {quiz.totalMarks} {quiz.totalMarks === 1 ? 'mark' : 'marks'}
            </span>
          )}
        </span>
      </span>
      <span className="zs-ql-go">
        {locked ? 'Unlock' : 'Start'}
        <Icon as={locked ? Lock : ChevronRight} size="xs" />
      </span>
    </button>
  )
}

// ── Subject card (mascot tile that expands inline to reveal its quizzes) ───
function SubjectCard({ subject, quizzes, expanded, onToggle, onStart, isLocked }) {
  const total = quizzes.length
  const demoCount = quizzes.filter(q => q.isDemo).length

  return (
    <div className={`zs-ql-subject${expanded ? ' is-open' : ''}`}>
      <button
        type="button"
        onClick={() => onToggle(subject.id)}
        aria-expanded={expanded}
        aria-controls={`quizzes-${subject.slug}`}
        className="zs-ql-subject-head"
      >
        <span className={`zs-ql-mascot ${subject.tile}`} aria-hidden="true">{subject.mascot}</span>
        <span className="zs-ql-subject-main">
          <span className="zs-ql-subject-name">{subject.id}</span>
          <span className="zs-ql-subject-sub">{subject.mascotName}</span>
          <span className="zs-ql-subject-tags">
            <span className="zs-ql-count">{total} {total === 1 ? 'quiz' : 'quizzes'}</span>
            {demoCount > 0 && (
              <span className="zs-ql-tag is-demo"><Icon as={Sparkles} size="xs" /> {demoCount} demo</span>
            )}
          </span>
        </span>
        <span className={`zs-ql-chev${expanded ? ' is-open' : ''}`} aria-hidden="true">
          <Icon as={ChevronDown} size="sm" />
        </span>
      </button>

      {expanded && (
        <div id={`quizzes-${subject.slug}`} className="zs-ql-quizzes">
          {quizzes.map(quiz => (
            <QuizRow
              key={quiz.id}
              quiz={quiz}
              locked={isLocked(quiz)}
              onStart={onStart}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Skeletons ──────────────────────────────────────────────────────────────
function SubjectSkeleton() {
  return (
    <div className="zs-ql-subject">
      <div className="zs-ql-subject-head">
        <Skeleton shape="circle" size={56} />
        <div className="zs-ql-skel">
          <Skeleton height={16} width="55%" />
          <Skeleton height={12} width="35%" />
          <Skeleton height={20} width={80} className="rounded-full" />
        </div>
      </div>
    </div>
  )
}

// ── Locked banner (premium nudge) ──────────────────────────────────────────
function LockedBanner({ onUpgrade, hasDemos }) {
  return (
    <section className="zs-ql-card zs-ql-locked">
      <span className="zs-ql-locked-icon" aria-hidden="true"><Icon as={Lock} size="lg" /></span>
      <p className="zs-ql-locked-title">Full library locked</p>
      <p className="zs-ql-locked-text">
        {hasDemos
          ? "You're viewing demo quizzes only. Upgrade to unlock every quiz across all subjects and grades."
          : 'Upgrade to unlock every quiz across all subjects and grades — CBC aligned and ready to practise.'}
      </p>
      <button type="button" className="zs-ql-upgrade" onClick={onUpgrade}>
        <Icon as={Sparkles} size="sm" /> Upgrade now <Icon as={ChevronRight} size="sm" />
      </button>
      <Link to="/take-quiz" className="zs-ql-free">Take a quiz has free questions</Link>
    </section>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────
export default function QuizList() {
  const { getQuizzes } = useLearnerFirestore()
  const { isDemoOnly, accessBadge } = useSubscription()
  const { userProfile, isAdmin, isTeacher } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const goUp = useGoUp('/take-quiz')

  const profileGrade = userProfile?.grade
  // Admins and teachers manage/preview content across the whole curriculum,
  // so their own profile grade must not gate the library — they see every
  // grade. Learners stay on the CBC build-up policy (own grade + below).
  const canSeeAllGrades = isAdmin || isTeacher
  const allowedGrades = useMemo(
    () => (canSeeAllGrades ? GRADES : resolveAllowedGrades(profileGrade)),
    [canSeeAllGrades, profileGrade],
  )
  const [gradeF, setGradeF]             = useState(() => resolveDefaultGrade(profileGrade))
  const [termF, setTermF]               = useState('')
  // Which term the school year is in right now (the term that just closed
  // while school is shut — that is the work a learner is revising). Read once;
  // it only changes at a term boundary.
  const termDayKey = useDayKey()
  const currentTermId = useMemo(() => {
    const n = resolveLearnerCalendar(dayKeyDate(termDayKey)).recent?.term?.number
    return n ? String(n) : ''
  }, [termDayKey])
  const [search, setSearch]             = useState('')
  const [expandedSubject, setExpanded]  = useState(null)
  // Seed from cache (if this grade/term was viewed before) so a return visit
  // paints the library immediately instead of flashing a skeleton.
  const initialKey = `${resolveDefaultGrade(profileGrade)}|`
  const [quizzes, setQuizzes]           = useState(() => quizListCache.get(initialKey) || [])
  const [loading, setLoading]           = useState(() => !quizListCache.has(initialKey))
  // A Firestore read failure must never masquerade as "no quizzes yet" or hang
  // on the skeleton forever — track it so we can show a retryable error card.
  const [loadError, setLoadError]       = useState(false)
  const [reloadNonce, setReloadNonce]   = useState(0)
  const [showUpgrade, setShowUpgrade]   = useState(false)
  const [blockedToast, setBlockedToast] = useState(location.state?.blocked || false)

  // Sync the chip when the user's profile grade loads/changes after mount.
  // If the current selection is no longer allowed (e.g. a stale Grade 7 chip
  // for a Grade 5 learner), fall back to the learner's own grade.
  useEffect(() => {
    if (!profileGrade) return
    const next = resolveDefaultGrade(profileGrade)
    setGradeF(prev => (prev && allowedGrades.includes(prev) ? prev : next))
  }, [profileGrade, allowedGrades])

  useEffect(() => {
    let cancelled = false
    const key = `${gradeF}|${termF}`
    const cached = quizListCache.get(key)
    async function load() {
      // Stale-while-revalidate: if we already have this filter's list, show it
      // now (no spinner) and refresh quietly in the background. Otherwise show
      // the skeleton until the first fetch lands.
      if (cached) {
        setQuizzes(cached)
        setLoading(false)
      } else {
        // Never leave another grade's or term's quizzes under this filter.
        setQuizzes([])
        setLoading(true)
      }
      setLoadError(false)
      try {
        const data = await getQuizzes({ grade: gradeF, term: termF }, { throwOnError: true })
        quizListCache.set(key, data)
        if (!cancelled) {
          setQuizzes(data)
          setLoadError(false)
          setLoading(false)
        }
      } catch (err) {
        // Read failure (offline / Firestore outage): stop the skeleton and
        // surface a friendly retry instead of an infinite spinner or a false
        // "no quizzes published" empty state.
        console.warn('[QuizList] load failed', err)
        if (!cancelled) {
          setLoadError(true)
          setLoading(false)
        }
      }
    }
    load()
    return () => { cancelled = true }
  }, [gradeF, termF, getQuizzes, reloadNonce])

  // Auto-dismiss the "blocked" toast that the upgrade flow forwards in.
  useEffect(() => {
    if (!blockedToast) return
    const t = setTimeout(() => setBlockedToast(false), 4000)
    return () => clearTimeout(t)
  }, [blockedToast])

  const debouncedSearch = useDebouncedValue(search, 200)

  const filteredQuizzes = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    if (!needle) return quizzes
    return quizzes.filter(q =>
      q && (
        (q.title ?? '').toLowerCase().includes(needle) ||
        (q.topic ?? '').toLowerCase().includes(needle)
      )
    )
  }, [quizzes, debouncedSearch])

  // Group filtered quizzes by subject. A subject with nothing to open gets no
  // tile: with no filter on, the empty ones are named in one line at the foot.
  // A quiz with a subject string that doesn't match any SUBJECTS.id would be
  // silently dropped (e.g. legacy "Maths" vs "Mathematics"); log it so the
  // mismatch surfaces in the console instead of vanishing from the library.
  const grouped = useMemo(() => {
    const map = new Map()
    for (const subject of SUBJECTS) map.set(subject.id, [])
    const orphans = []
    for (const quiz of filteredQuizzes) {
      if (!quiz) continue // a nullish entry must never crash the whole library grid
      const list = map.get(quiz.subject)
      if (list) list.push(quiz)
      else orphans.push(quiz)
    }
    if (orphans.length) {
      console.warn(
        `[QuizList] ${orphans.length} quiz(zes) dropped from grid — subject does not match any SUBJECTS.id:`,
        orphans.map(q => ({ id: q.id, title: q.title, subject: q.subject })),
      )
    }
    return SUBJECTS.map(subject => ({ subject, items: map.get(subject.id) || [] }))
  }, [filteredQuizzes])

  // Auto-open a single subject when search narrows the results so learners
  // immediately see what matched, instead of having to tap to reveal it.
  useEffect(() => {
    if (!debouncedSearch.trim()) return
    const populated = grouped.filter(g => g.items.length > 0)
    if (populated.length === 1) setExpanded(populated[0].subject.id)
  }, [debouncedSearch, grouped])

  function handleToggle(subjectId) {
    setExpanded(prev => (prev === subjectId ? null : subjectId))
  }

  function handleStart(quizId, locked) {
    if (locked) { setShowUpgrade(true); return }
    navigate(`/quiz/${quizId}`)
  }

  function isLocked(quiz) {
    return isDemoOnly && !quiz.isDemo
  }

  function handleClearSearch() {
    setSearch('')
    setTermF('')
  }

  const withQuizzes = grouped.filter(g => g.items.length > 0)
  const emptySubjects = grouped.filter(g => g.items.length === 0).map(g => g.subject.id)
  const filtering = Boolean(termF || debouncedSearch.trim())
  const noMatch = !loading && !loadError && filtering && filteredQuizzes.length === 0

  const totalForGrade = filteredQuizzes.length
  const demoForGrade  = filteredQuizzes.filter(q => q.isDemo).length

  return (
    <div className="zs-ql">
      <SeoHelmet title="Quizzes" path="/quizzes/all" noIndex />
      <QuizzesHubTour />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}

      {blockedToast && (
        <div className="zs-ql-toast" role="status">
          <Icon as={Lock} size="sm" /> Upgrade required to access that quiz
          <button type="button" onClick={() => setBlockedToast(false)} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Take a quiz" onClick={goUp} />
        <h1 className="zs-ql-h1">All quizzes</h1>
      </div>

      {/* Hero: the count and the search */}
      <section className="zs-ql-card zs-ql-hero">
        <div className="zs-ql-hero-top">
          <div>
            <p className="zs-ql-hero-title">Test your knowledge</p>
            <p className="zs-ql-hero-line">
              {isDemoOnly
                ? demoForGrade > 0
                  ? `${demoForGrade} demo quiz${demoForGrade === 1 ? '' : 'zes'} for Grade ${gradeF} · Upgrade for full access`
                  : `Unlock every Grade ${gradeF} quiz · Upgrade for full access`
                : `${totalForGrade} quiz${totalForGrade === 1 ? '' : 'zes'} for Grade ${gradeF} · CBC aligned`}
            </p>
            <span className={`zs-ql-access is-${accessBadge.color || 'gray'}`}>
              <Icon as={Sparkles} size="xs" /> {accessBadge.label}
            </span>
          </div>
          <div className="zs-ql-total">
            {isDemoOnly && demoForGrade === 0 ? (
              <>
                <span className="zs-ql-total-n" aria-hidden="true"><Icon as={Lock} size="md" /></span>
                <span className="zs-ql-total-k">Locked</span>
              </>
            ) : (
              <>
                <span className="zs-ql-total-n">{isDemoOnly ? demoForGrade : totalForGrade}</span>
                <span className="zs-ql-total-k">{isDemoOnly ? 'Demo' : 'Quizzes'}</span>
              </>
            )}
          </div>
        </div>
        <label className="zs-ql-search">
          <span className="sr-only">Search quizzes</span>
          <span className="zs-ql-search-icon" aria-hidden="true"><Icon as={Search} size="sm" /></span>
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by title or topic…"
          />
          {search && (
            <button type="button" className="zs-ql-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <Icon as={X} size="xs" />
            </button>
          )}
        </label>
      </section>

      {/* Locked banner for demo-only learners */}
      {isDemoOnly && <LockedBanner onUpgrade={() => setShowUpgrade(true)} hasDemos={demoForGrade > 0} />}

      {/* Grade and term */}
      <section className="zs-ql-card zs-ql-filters">
        <div>
          <h2 className="zs-ql-step">Grade {gradeF}</h2>
          <div className="zs-ql-chips" role="group" aria-label="Pick your grade">
            {allowedGrades.map(g => {
              const active = gradeF === g
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => { setGradeF(g); setExpanded(null) }}
                  aria-pressed={active}
                  className={`zs-ql-chip${active ? ' is-on' : ''}`}
                >
                  Grade {g}
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <h2 className="zs-ql-step">Filter by term</h2>
          <div className="zs-ql-chips" role="group" aria-label="Filter by term">
            {[{ id: '', label: 'All terms' }, ...TERMS.map(t => ({
              id: t,
              // The calendar says which term the school year is actually in;
              // marking it is the whole intelligence this filter needs. The
              // DEFAULT stays "All terms" on purpose — seeding the filter to
              // the current term would hide the rest of the catalogue from a
              // learner who came here to revise, which is most of them.
              label: t === currentTermId ? `Term ${t} · now` : `Term ${t}`,
            }))].map(opt => {
              const active = termF === opt.id
              return (
                <button
                  key={opt.id || 'all'}
                  type="button"
                  onClick={() => setTermF(opt.id)}
                  aria-pressed={active}
                  className={`zs-ql-chip${active ? ' is-on' : ''}`}
                >
                  {opt.label}
                </button>
              )
            })}
            {(termF || search) && (
              <button type="button" onClick={handleClearSearch} className="zs-ql-clear">
                <Icon as={X} size="xs" /> Clear
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Subjects (tap to expand inline) */}
      <section className="zs-ql-subjects-wrap" aria-labelledby="zs-ql-subjects">
        <div className="zs-ql-subjects-head">
          <h2 id="zs-ql-subjects" className="zs-ql-step">Pick a subject</h2>
          <p className="zs-ql-matches">
            {loading ? 'Loading…' : `${filteredQuizzes.length} match${filteredQuizzes.length === 1 ? '' : 'es'}`}
          </p>
        </div>

        {loadError && quizzes.length === 0 ? (
          <ContentLoadError
            title="Couldn’t load quizzes"
            message="We couldn’t load the quizzes just now. Please check your connection and try again."
            onRetry={() => { setLoadError(false); setReloadNonce(n => n + 1) }}
          />
        ) : loading ? (
          <div className="zs-ql-subjects">
            {Array.from({ length: 4 }).map((_, i) => <SubjectSkeleton key={i} />)}
          </div>
        ) : noMatch ? null : quizzes.length === 0 ? (
          <ComingSoon
            title="Quizzes Coming Soon"
            message={`No quizzes have been published for Grade ${gradeF} yet. Try a different grade or check back soon.`}
            icon={PencilLine}
            showQuizBtn={false}
          />
        ) : (
          <div className="zs-ql-subjects">
            {withQuizzes.map(({ subject, items }) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                quizzes={items}
                expanded={expandedSubject === subject.id}
                onToggle={handleToggle}
                onStart={handleStart}
                isLocked={isLocked}
              />
            ))}
          </div>
        )}

        {!loading && !filtering && quizzes.length > 0 && emptySubjects.length > 0 && (
          <p className="zs-ql-soon">No quizzes yet for Grade {gradeF}: {emptySubjects.join(', ')}.</p>
        )}

        {noMatch && (
          <div className="zs-ql-card zs-ql-nomatch" role="status">
            <Icon as={Search} size="xl" className="zs-ql-nomatch-icon" />
            <p className="zs-ql-nomatch-title">
              {debouncedSearch.trim() ? 'No quiz matches your search' : `No quiz is marked for Term ${termF} yet`}
            </p>
            <p className="zs-ql-nomatch-text">
              {debouncedSearch.trim() ? 'Check the spelling, or try a shorter word.' : 'Show all quizzes to see the ones for every term.'}
            </p>
            <button type="button" onClick={handleClearSearch} className="zs-ql-clear-all">
              Show all quizzes
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
