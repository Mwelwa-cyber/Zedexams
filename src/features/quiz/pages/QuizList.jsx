/**
 * QuizList — the authored quiz library at /quizzes/all ("All quizzes", one
 * tap from Take a quiz).
 *
 * Z-Study look (2026-12): it renders inside the learner shell (LearnerLayout)
 * and paints itself from the .lhx tokens in ../quizList.css, so it follows the
 * learner's light or Night theme like Take a quiz does. It used to mount the
 * legacy Navbar and a pinned light palette (`.force-light-theme`).
 *
 * Search, then a card per subject that opens to its quizzes. The grade and
 * (when the quizzes carry one) the term sit behind one closed line that names
 * what is picked, so the subjects are on the first phone screen. A quiz row is
 * its name, one quiet line of facts, and a small lock or arrow. For a free learner the lock is said once,
 * at the top, with the free way on; every lock opens the same unlock sheet as
 * the rest of the app.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  Lock,
  PencilLine,
  Search,
  X,
} from '../../../shared/components/icons'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useSubscription } from '../../../hooks/useSubscription'
import { useAuth } from '../../../contexts/AuthContext'
import { useUnlockFlow } from '../../../services/entitlements'
import { subjectIdOf, subjectPictureUrl } from '../../learnerHome'
import ComingSoon from '../../../shared/components/ComingSoon'
import Icon from '../../../shared/components/Icon'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import { QuizzesHubTour } from '../../../shared/components/learnerTours'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'
import { PAPER_SUBJECTS } from '../../../config/curriculum'
import { buildLibrarySubjects } from '../lib/quizLibrarySubjects.js'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import '../../../shared/styles/learnerTheme.css'
import { shortQuizTitle, topicRepeatsTitle } from '../lib/quizTitle'
import '../quizList.css'

// ── Config ────────────────────────────────────────────────────────────────
// A filter on the canonical ladder — see FEATURE_GRADE_RESTRICTIONS.
const GRADES = gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code))
const TERMS  = ['1', '2', '3']

// Every subject the quiz editor offers gets a tile; see quizLibrarySubjects.
const SUBJECTS = buildLibrarySubjects(PAPER_SUBJECTS)

// Process-lived cache of fetched quiz lists, keyed by grade. The library is read
// on every mount of this page — and learners bounce in and out of it constantly
// (open a quiz, take it, come back). Without a cache each return trip downloads
// the whole grade's catalogue again behind a grey page. We keep the last list
// per grade and draw it at once on a return, then refresh in the background
// (stale-while-revalidate) so new quizzes still turn up.
// Module scope (not a ref) so it survives unmount; harmless to leak — it's small
// metadata and naturally bounded by the grades.
const quizListCache = new Map()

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
function QuizRow({ quiz, locked, free, onStart }) {
  const title = shortQuizTitle(quiz.title)
  const meta = [
    quiz.questionCount > 0 && `${quiz.questionCount} ${quiz.questionCount === 1 ? 'question' : 'questions'}`,
    quiz.duration > 0 && `${quiz.duration} min`,
    quiz.term && `Term ${quiz.term}`,
    quiz.totalMarks > 0 && quiz.totalMarks !== quiz.questionCount
      && `${quiz.totalMarks} ${quiz.totalMarks === 1 ? 'mark' : 'marks'}`,
  ].filter(Boolean)
  return (
    <button
      type="button"
      onClick={() => onStart(quiz.id, locked)}
      aria-label={locked ? `Unlock ${title}` : `Start ${title}`}
      className={`zs-ql-quiz${locked ? ' is-locked' : ''}`}
    >
      <span className="zs-ql-quiz-main">
        <span className="zs-ql-quiz-title">
          <span className="zs-ql-quiz-name">{title}</span>
          {free && <span className="zs-ql-tag is-free">Free</span>}
        </span>
        {quiz.topic && !topicRepeatsTitle(quiz.topic, title) && <span className="zs-ql-quiz-topic">{quiz.topic}</span>}
        {/* One quiet line, and only what the quiz really has: many carry no
            length or term. */}
        {meta.length > 0 && <span className="zs-ql-quiz-meta">{meta.join(' · ')}</span>}
      </span>
      {/* The lock is explained once, at the top of the page. A row only
          marks itself: a small lock, or an arrow when it opens. The row's
          name says which ("Unlock …" / "Start …"). */}
      <span className="zs-ql-go" aria-hidden="true">
        <Icon as={locked ? Lock : ChevronRight} size="sm" />
      </span>
    </button>
  )
}

// ── Subject card (opens in place to its quizzes) ───────────────────────────
function SubjectCard({ subject, quizzes, expanded, onToggle, onStart, isLocked, showFree }) {
  const [noPicture, setNoPicture] = useState(false)
  // The same picture Home and the menu show; a subject without one keeps its
  // own character.
  const picture = subjectPictureUrl(subjectIdOf(subject.id))

  return (
    <div className={`zs-ql-subject${expanded ? ' is-open' : ''}`}>
      <button
        type="button"
        onClick={() => onToggle(subject.id)}
        aria-expanded={expanded}
        aria-controls={`quizzes-${subject.slug}`}
        className="zs-ql-subject-head"
      >
        {picture && !noPicture
          ? <img src={picture} alt="" width="52" height="52" loading="lazy" className="zs-ql-picture" onError={() => setNoPicture(true)} />
          : <span className={`zs-ql-mascot ${subject.tile}`} aria-hidden="true">{subject.mascot}</span>}
        <span className="zs-ql-subject-main">
          <span className="zs-ql-subject-name">{subject.id}</span>
          <span className="zs-ql-subject-sub">{quizzes.length} {quizzes.length === 1 ? 'quiz' : 'quizzes'}</span>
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
              free={showFree && quiz.isDemo}
              onStart={onStart}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────
export default function QuizList() {
  const { getQuizzes } = useLearnerFirestore()
  const { isDemoOnly } = useSubscription()
  const { requestUnlock } = useUnlockFlow()
  const { userProfile, isAdmin, isTeacher } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const back = useBackTo('/take-quiz')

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
  const initialKey = resolveDefaultGrade(profileGrade)
  const [quizzes, setQuizzes]           = useState(() => quizListCache.get(initialKey) || [])
  const [loading, setLoading]           = useState(() => !quizListCache.has(initialKey))
  // A Firestore read failure must never masquerade as "no quizzes yet" or hang
  // on the skeleton forever — track it so we can show a retryable error card.
  const [loadError, setLoadError]       = useState(false)
  const [reloadNonce, setReloadNonce]   = useState(0)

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
    const key = gradeF
    const cached = quizListCache.get(key)
    async function load() {
      // Stale-while-revalidate: if we already have this grade's list, show it
      // now (no spinner) and refresh quietly in the background. Otherwise show
      // the skeleton until the first fetch lands.
      if (cached) {
        setQuizzes(cached)
        setLoading(false)
      } else {
        // Never leave another grade's quizzes under this one.
        setQuizzes([])
        setLoading(true)
      }
      setLoadError(false)
      try {
        const data = await getQuizzes({ grade: gradeF }, { throwOnError: true })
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
  }, [gradeF, getQuizzes, reloadNonce])

  // A term is offered only when a quiz in this list really carries it: most
  // carry none, and a chip that always finds nothing is a dead end.
  const terms = useMemo(() => TERMS.filter(t => quizzes.some(q => String(q?.term ?? '') === t)), [quizzes])

  const debouncedSearch = useDebouncedValue(search, 200)

  const filteredQuizzes = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    const inTerm = termF ? quizzes.filter(q => String(q?.term ?? '') === termF) : quizzes
    if (!needle) return inTerm
    return inTerm.filter(q =>
      q && (
        (q.title ?? '').toLowerCase().includes(needle) ||
        (q.topic ?? '').toLowerCase().includes(needle)
      )
    )
  }, [quizzes, termF, debouncedSearch])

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

  function unlock() {
    requestUnlock('FULL_ACCESS', { screen: 'quiz-library' })
  }

  function handleStart(quizId, locked) {
    if (locked) { unlock(); return }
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

  const freeCount = quizzes.filter(q => q?.isDemo).length
  const hasFilters = allowedGrades.length > 1 || terms.length > 0 || Boolean(termF)

  return (
    <div className="zs-ql">
      <SeoHelmet title="Quizzes" path="/quizzes/all" noIndex />
      <QuizzesHubTour />

      <LearnerPageTop back={back} title="All quizzes" />

      {/* The lock, said once, with a free way on as the main button. */}
      {isDemoOnly && (
        <section className="zs-ql-card zs-ql-locked" aria-labelledby="zs-ql-locked">
          <div className="zs-ql-locked-words">
            <h2 id="zs-ql-locked" className="zs-ql-locked-title">
              {location.state?.blocked ? 'That quiz comes with Premium' : 'These quizzes come with Premium'}
            </h2>
            <p>
              {freeCount > 0
                ? `${freeCount} here ${freeCount === 1 ? 'is' : 'are'} free to try.`
                : 'There are free questions in Take a quiz.'}
            </p>
          </div>
          <div className="zs-ql-locked-acts">
            <Link to="/take-quiz" className="lhx-btn lhx-btn-primary lhx-btn-sm">Take a quiz</Link>
            <button type="button" className="lhx-btn lhx-btn-quiet lhx-btn-sm" onClick={unlock}>
              Unlock all quizzes
            </button>
          </div>
        </section>
      )}

      {/* Find one: search on show; grade and term folded into one quiet line
          that names what is picked. */}
      <section className="zs-ql-filters">
        <label className="zs-ql-search">
          <span className="sr-only">Search quizzes</span>
          <span className="zs-ql-search-icon" aria-hidden="true"><Icon as={Search} size="sm" /></span>
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search a topic"
          />
          {search && (
            <button type="button" className="zs-ql-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <Icon as={X} size="xs" />
            </button>
          )}
        </label>
        {hasFilters && (
        <details className="lhx-more zs-ql-more">
          <summary>
            <span className="lhx-more-v">Grade {gradeF} · {termF ? `Term ${termF}` : 'All terms'}</span>
            <span className="zs-ql-more-act">Change</span>
          </summary>
          <div className="zs-ql-more-body">
        {allowedGrades.length > 1 && (
          <div className="zs-ql-chips" role="group" aria-label="Pick your grade">
            {allowedGrades.map(g => {
              const active = gradeF === g
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => { setGradeF(g); setTermF(''); setExpanded(null) }}
                  aria-pressed={active}
                  className={`zs-ql-chip${active ? ' is-on' : ''}`}
                >
                  Grade {g}
                </button>
              )
            })}
          </div>
        )}
        {(terms.length > 0 || termF) && (
          <div className="zs-ql-chips" role="group" aria-label="Pick a term">
            {/* The DEFAULT stays "All terms" on purpose — starting on the
                current term would hide the rest from a learner who came here to
                revise, which is most of them. */}
            {[{ id: '', label: 'All terms' }, ...terms.map(t => ({
              id: t,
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
          </div>
        )}
          </div>
        </details>
        )}
      </section>

      {/* Subjects (tap to expand inline) */}
      <section className="zs-ql-subjects-wrap" aria-labelledby="zs-ql-subjects">
        <div className="zs-ql-subjects-head">
          <h2 id="zs-ql-subjects" className="zs-ql-step">Pick a subject</h2>
          <p className="zs-ql-matches">
            {loading || loadError ? '' : `${filteredQuizzes.length} ${filteredQuizzes.length === 1 ? 'quiz' : 'quizzes'} for Grade ${gradeF}`}
          </p>
        </div>

        {loadError && quizzes.length === 0 ? (
          <ContentLoadError
            title="Couldn’t load quizzes"
            message="We couldn’t load the quizzes just now. Please check your connection and try again."
            onRetry={() => { setLoadError(false); setReloadNonce(n => n + 1) }}
          />
        ) : loading ? (
          <LearnerLoading shape="list" label="Loading quizzes…" onRetry={() => setReloadNonce(n => n + 1)} />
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
                showFree={isDemoOnly}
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
              No quiz matches your search
            </p>
            <p className="zs-ql-nomatch-text">Check the spelling, or try a shorter word.</p>
            <button type="button" onClick={handleClearSearch} className="lhx-btn lhx-btn-second">
              Show all quizzes
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
