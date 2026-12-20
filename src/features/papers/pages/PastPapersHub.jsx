/**
 * /papers — the public ECZ past-paper archive, and the learner's Papers tab.
 *
 * Two looks, one per screen (2026-12-20). The owner looked at the mockup
 * "Past papers screen: three new looks" and chose:
 *
 *   - On a phone, Look A, "clear list": papers grouped by year (newest
 *     first), one row per paper — "Mathematics 2025", its source badge
 *     ("ECZ", "PRISCA mock"), "50 questions · 60 min" (or "about 75 min"
 *     when the paper does not state its own time), the learner's record
 *     ("Best 68%", "Question 12 of 50", "Not started") and one button:
 *     Open, Carry on or Try again. Tapping the row opens the paper.
 *   - On a computer, Look B, "paper covers": the same papers as covers, the
 *     subject's colour on top with the year written large, the record as a
 *     bar and the same button across the foot.
 *
 *   The switch is the learner shell's phone/computer line, 1000px
 *   (`COMPUTER_QUERY`), and only one look is mounted at a time. What each
 *   card says is built once, in `../lib/papersLooksCore.js`
 *   (`test:papers-looks`), so the two looks cannot disagree.
 *
 *   - Open opens the paper itself, never its quiz: the quiz starts from the
 *     paper's own quiz card (owner, 2026-12-20, after Start went straight
 *     into the quiz). Try again opens the quiz. Carry on shows only on a
 *     paper with a run the learner can actually continue
 *     (`../lib/carryOnCore`'s `carryOnRuns`) and, like Open, opens the paper
 *     first; the paper's quiz card then says "Carry on quiz" and opens the
 *     quiz in that run's mode (owner, 2026-12-20). So does the Carry on card
 *     above the list. A paper whose quiz is not ready (or is switched off: the
 *     index publishes it as pending, functions/pastPapersIndexHelpers.js)
 *     says "Read only, quiz coming soon" and offers the paper to read.
 *   - Above the list: Carry on (the newest such run), the leaderboard card,
 *     a source switch (All, ECZ, then each mock publisher in the archive),
 *     one search box, the year (a picker on a phone, chips on a computer)
 *     and one row of subject chips. Papers saved with the bookmark in the
 *     viewer stay one tap away: a "Saved" chip leads the subject chips.
 *   - My attempts, the ECZ exam timetable and Quiz by topic are quiet links
 *     at the bottom. The timetable link shows only to an account that can
 *     open /timetable (a teacher browses this page too).
 *
 * The route is open (no auth required) so search engines can index the list
 * and signed-out visitors browse before signing up; the PDF itself is gated by
 * Storage rules. A signed-out visitor, a teacher or a parent can switch
 * between Grade 7 and Grade 12; a learner sees their own grade
 * (`resolveArchiveGrade`). `?grade=` and `?year=` deep links still work.
 *
 * Data: live Firestore (`loadPublishedPapers`) is the source of truth, seeded
 * from a per-tab cache for an instant paint. If the archive is empty or the
 * read fails we fall back to a small curated sample set so the surface is
 * never blank. The list's rules are in `../lib/papersListCore.js`
 * (`test:papers-list`), `../lib/papersRowCore.js` (`test:papers-rows`) and
 * `../lib/papersLooksCore.js` (`test:papers-looks`).
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { whenAppCheckReady } from '../../../firebase/config'
import { canOpenLearnerRoutes } from '../../../utils/navigation'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import {
  PAPER_GRADES,
  getCachedPublishedPapers,
  loadPublishedPapers,
} from '../../../utils/pastPapers'
import { listMyPaperRecord } from '../quiz/services/paperQuizHistory'
import { deriveYears, filterPapers, resolveArchiveGrade } from '../lib/paperNav'
import {
  ALL, countLine, groupPapers, narrowPapers, sourceOptions, subjectChips, summarizeMyPapers,
} from '../lib/papersListCore'
import { paperRowName } from '../lib/papersRowCore'
import { carryOnLine, carryOnRun, carryOnRuns } from '../lib/carryOnCore'
import { COMPUTER_QUERY, carryOnSubline, paperCard, yearHeading, yearPapers } from '../lib/papersLooksCore'
import { PAPER_SUBJECTS } from '../../../config/curriculum'
import { subjectMeta } from '../lib/paperVisuals'
import '../papersTheme.css'
import '../zStudyPapers.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Logo from '../../../shared/components/Logo'
import Skeleton from '../../../shared/components/Skeleton'
import { readArray, writeJson } from '../../../shared/utils/safeStorage'
import { PAPER_BOOKMARKS_KEY, RECENT_PAPERS_KEY } from '../lib/paperStorageKeys'
import { ChevronRight, Search, Sparkles, TrophyIcon as Trophy } from '../../../shared/components/icons'
import { weekIdFor } from '../../../shared/utils/lusakaWeek'
import { cardLine } from '../lib/papersBoardCore'
import { getMyPapersEntry, getMyPapersRank } from '../services/papersBoardService'
import '../zStudyPapersBoard.css'

// ── Sample fallback (only shown when Firestore is empty / errors) ────
// Every sample carries a source and an explicit confidence, because these rows
// render through exactly the same components as real papers — a sample without
// a source would be the one paper in the archive with no badge, which is the
// defect this feature exists to remove rather than a harmless placeholder.
//
// `special-paper-1` is a genuine ECZ Grade 7 PSLE subject (verbal reasoning),
// not a paper variant of another subject — see SPECIAL_PAPER_SUBJECTS in
// src/config/curriculum.js. It keeps its own subject tile.
const SAMPLE_PAPERS = [
  { id: 's-tech-2025',    title: 'Grade 7 Creative and Technology Studies — ECZ · 2025', grade: '7',  subject: 'creative-technology-studies', year: 2025, quizId: 'sample', specimen: true, source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-math12-2025',  title: 'Grade 12 Mathematics — ECZ · 2025',                    grade: '12', subject: 'mathematics',                 year: 2025,                                    source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-sci-2025',     title: 'Grade 7 Integrated Science — PRISCA mock · 2025',      grade: '7',  subject: 'science',                     year: 2025, quizId: 'sample',                  source: 'prisca', isOfficial: false, paperNumber: 'mock', sourceConfidence: 'explicit' },
  { id: 's-soc-2024',     title: 'Grade 7 Social Studies — ECZ · 2024',                  grade: '7',  subject: 'social-studies',              year: 2024, quizId: 'sample',                  source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-eng-2024',     title: 'Grade 7 English — ECZ · 2024',                         grade: '7',  subject: 'english',                     year: 2024, quizId: 'sample',                  source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-math-2023',    title: 'Grade 7 Mathematics — ECZ · 2023',                     grade: '7',  subject: 'mathematics',                 year: 2023, quizId: 'sample',                  source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-homeec-2023',  title: 'Grade 7 Home Economics — ECZ · 2023',                  grade: '7',  subject: 'home-economics',              year: 2023,                                    source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
  { id: 's-special-2022', title: 'Grade 7 Special Paper 1 — ECZ · 2022',                 grade: '7',  subject: 'special-paper-1',             year: 2022, quizId: 'sample',                  source: 'ecz',    isOfficial: true,  paperNumber: 'special', sourceConfidence: 'explicit' },
  { id: 's-eng12-2022',   title: 'Grade 12 English — ECZ · 2022',                        grade: '12', subject: 'english',                     year: 2022, quizId: 'sample',                  source: 'ecz',    isOfficial: true,  paperNumber: 1, sourceConfidence: 'explicit' },
]

// ── Recently opened (this device) ───────────────────────────────────
// The key lives in ../lib/paperStorageKeys because the viewer writes the same
// list and learner home reads it.
const RECENT_KEY = RECENT_PAPERS_KEY

// The subject order the chips and rows follow: the curriculum's own.
const SUBJECT_ORDER = PAPER_SUBJECTS.map((s) => s.id)
const subjectLabel = (id) => subjectMeta(id).fullLabel

function SubjectIcon({ subject }) {
  const { Icon, tile } = subjectMeta(subject)
  return (
    <span className={`zs-pp-ic ${tile}`} aria-hidden="true">
      <Icon size={20} strokeWidth={2.2} />
    </span>
  )
}

/**
 * Phone or computer, by the learner shell's own line (sidebar from 1000px).
 * One look is mounted at a time. Where the browser cannot answer (an old
 * WebView, a test), the phone list, which fits every width.
 */
function useComputerLayout() {
  const read = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(COMPUTER_QUERY).matches
    : false)
  const [computer, setComputer] = useState(read)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mql = window.matchMedia(COMPUTER_QUERY)
    setComputer(mql.matches)
    const onChange = (e) => setComputer(e.matches)
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    }
    if (typeof mql.addListener === 'function') {
      mql.addListener(onChange)
      return () => mql.removeListener(onChange)
    }
    return undefined
  }, [])
  return computer
}

// The source badge ("ECZ", "PRISCA mock"). The colour says "official" only as
// a second signal; the title says it to a screen reader, which sees no colour.
function SourceBadge({ source }) {
  return (
    <span
      className={`zs-pp-src ${source.official ? 'is-ecz' : 'is-mock'}`}
      title={source.official ? 'Official exam paper' : 'Practice paper, not an ECZ exam'}
    >
      {source.text}
    </span>
  )
}

// The card's one button: Open, Carry on, Try again, or Read paper.
function CardAction({ card, onOpen }) {
  const { label, href, primary } = card.action
  return (
    <Link
      to={href}
      onClick={() => onOpen(card.id)}
      className={`zs-pp-act${primary ? ' is-primary' : ''}`}
      aria-label={`${label}: ${card.name}`}
    >
      {label}
    </Link>
  )
}

// Look A, a phone: one row per paper. The name opens the paper (and, through
// its stretched hit area, so does the rest of the row); the button acts. To a
// screen reader the name carries the source too ("Mathematics 2025, ECZ"):
// an ECZ and a PRISCA paper of one subject and year look alike otherwise.
function PaperRow({ card, onOpen }) {
  return (
    <li className="zs-pp-row">
      <SubjectIcon subject={card.subject} />
      <span className="zs-pp-row-txt">
        <Link to={card.readHref} onClick={() => onOpen(card.id)} className="zs-pp-row-name" aria-label={card.name}>
          {card.title}
        </Link>
        <span className="zs-pp-row-meta">
          <SourceBadge source={card.source} />
          <span>{card.detail}</span>
        </span>
        {card.text ? <span className={`zs-pp-st is-${card.kind}`}>{card.text}</span> : null}
      </span>
      <CardAction card={card} onOpen={onOpen} />
    </li>
  )
}

// Look B, a computer: the paper as a cover, the year large on the subject's
// colour, the record as a bar and the button across the foot.
//
// When the paper has a cover picture (the top of its own front page, cut on
// /admin/papers) and the visitor is signed in, the picture takes the band's
// place, with no year on it (owner, 2026-12-20: "Only for pc and remove the
// year"); the year heading above the covers still says it. A thin stripe of
// the subject's colour stays under the picture. Signed out, or if the picture
// will not load, the band is drawn as before. The phone list is unchanged.
function PaperCover({ card, onOpen, showCover = false }) {
  const { Icon, tile } = subjectMeta(card.subject)
  const [broken, setBroken] = useState(false)
  const picture = showCover && card.coverUrl && !broken
  // With a picture the subject is already printed on it, so the name under it
  // is smaller (owner, 2026-12-20: "let's make them smaller"). A card with no
  // picture keeps the name at its full size: it is the only place it shows.
  return (
    <li className={`zs-pp-cover${picture ? ' has-pic' : ''}`}>
      {picture ? (
        <span className={`zs-pp-cover-top has-pic ${tile}`}>
          <img
            className="zs-pp-cover-pic"
            src={card.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
          />
          <span className="zs-pp-cover-badge"><SourceBadge source={card.source} /></span>
        </span>
      ) : (
        <span className={`zs-pp-cover-top ${tile}`}>
          <span className="zs-pp-cover-row">
            <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
            <SourceBadge source={card.source} />
          </span>
          <span className="zs-pp-cover-year" aria-hidden="true">{card.year ?? ''}</span>
        </span>
      )}
      <span className="zs-pp-cover-body">
        <Link to={card.readHref} onClick={() => onOpen(card.id)} className="zs-pp-cover-name" aria-label={card.name}>
          {card.subjectName}
        </Link>
        <span className="zs-pp-cover-meta">{card.detail}</span>
        {card.text ? (
          <>
            <span className={`zs-pp-bar is-${card.kind}`} aria-hidden="true">
              <span style={{ width: `${card.percent}%` }} />
            </span>
            <span className={`zs-pp-cover-st is-${card.kind}`}>{card.text}</span>
          </>
        ) : null}
        <span className="zs-pp-cover-foot">
          <CardAction card={card} onOpen={onOpen} />
        </span>
      </span>
    </li>
  )
}

// ── Page ────────────────────────────────────────────────────────────

export default function PastPapersHub() {
  const { currentUser, userProfile, isLearner } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const computer = useComputerLayout()
  // A signed-in learner reaches /papers as a TAB of the learner shell and
  // already has its header above; the brand row is for everyone else.
  const reachedAsTab = isLearner

  const cachedOnMount = getCachedPublishedPapers()
  const [loaded, setLoaded] = useState(() =>
    cachedOnMount ? cachedOnMount.filter((p) => PAPER_GRADES.includes(String(p.grade))) : [],
  )
  const [loading, setLoading] = useState(() => !cachedOnMount)
  const [usingSample, setUsingSample] = useState(false)

  const { grade: resolvedGrade, showGradeToggle } = resolveArchiveGrade({
    urlGrade: searchParams.get('grade'),
    profileGrade: userProfile?.grade,
    isLearner,
    grades: PAPER_GRADES,
  })
  const [grade, setGrade] = useState(resolvedGrade)
  useEffect(() => { setGrade(resolvedGrade) }, [resolvedGrade])

  const initialYear = searchParams.get('year')
  const [year, setYear] = useState(initialYear && /^\d{4}$/.test(initialYear) ? Number(initialYear) : ALL)
  const [source, setSource] = useState(ALL)
  const [subject, setSubject] = useState(ALL)
  const [query, setQuery] = useState('')
  const [savedOnly, setSavedOnly] = useState(false)
  const savedIds = useMemo(() => new Set(readArray(PAPER_BOOKMARKS_KEY)), [])

  const syncParams = (nextGrade, nextYear) => {
    const params = {}
    if (nextGrade) params.grade = nextGrade
    if (nextYear !== ALL && nextYear) params.year = String(nextYear)
    setSearchParams(params, { replace: true })
  }
  const chooseGrade = (g) => {
    setGrade(g)
    setYear(ALL)
    setSubject(ALL)
    syncParams(g, ALL)
  }
  const chooseYear = (value) => {
    const y = value === ALL ? ALL : Number(value)
    setYear(y)
    syncParams(showGradeToggle ? grade : null, y)
  }

  useEffect(() => {
    let cancelled = false
    const hadCache = Boolean(getCachedPublishedPapers())
    if (!hadCache) setLoading(true)
    whenAppCheckReady()
      .then(() => loadPublishedPapers())
      .then((rows) => {
        if (cancelled) return
        const visible = rows.filter((p) => PAPER_GRADES.includes(String(p.grade)))
        if (visible.length) {
          setLoaded(visible)
          setUsingSample(false)
        } else {
          setLoaded(SAMPLE_PAPERS)
          setUsingSample(true)
        }
      })
      .catch((err) => {
        console.warn('[PastPapersHub] list failed', err)
        if (!cancelled && !hadCache) {
          setLoaded(SAMPLE_PAPERS)
          setUsingSample(true)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  // The learner's own record on each paper, for each card ("Best 68%",
  // "Question 12 of 50"): three reads of the learner's own lists, made once
  // for the whole page, never one per paper. Signed-out visitors see "Not
  // started" on every quiz paper and make no read. The same record feeds the
  // Carry on card and each card's Carry on button (`carryOnRuns`).
  const uid = currentUser?.uid || null
  const [record, setRecord] = useState(null)
  useEffect(() => {
    if (!uid) { setRecord(null); return undefined }
    let cancelled = false
    whenAppCheckReady()
      .then(() => listMyPaperRecord(uid))
      .then((r) => { if (!cancelled) setRecord(r) })
      .catch(() => { if (!cancelled) setRecord(null) })
    return () => { cancelled = true }
  }, [uid])
  const mine = useMemo(() => (record ? summarizeMyPapers(record) : null), [record])

  // The weekly board card (Z-Study): for a signed-in learner with a grade.
  // Two cheap reads, the learner's own row and a count for their place.
  const boardGrade = (() => {
    const n = Number(String(userProfile?.grade ?? '').trim())
    return isLearner && Number.isInteger(n) && n > 0 ? n : null
  })()
  const boardUid = currentUser?.uid || null
  const [board, setBoard] = useState({ entry: null, rank: null })
  useEffect(() => {
    if (!boardUid || !boardGrade) return undefined
    let cancelled = false
    const weekId = weekIdFor(new Date())
    whenAppCheckReady()
      .then(() => getMyPapersEntry({ grade: boardGrade, weekId, uid: boardUid }))
      .then(async (entry) => {
        const rank = entry ? await getMyPapersRank({ grade: boardGrade, weekId, points: entry.points }) : null
        if (!cancelled) setBoard({ entry, rank })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [boardUid, boardGrade])

  // The device's "recently opened" list: the viewer and learner Home read it.
  const recordOpen = (id) => {
    const next = [id, ...readArray(RECENT_KEY).filter((x) => x !== id)].slice(0, 8)
    writeJson(RECENT_KEY, next)
  }

  const gradePapers = useMemo(() => loaded.filter((p) => String(p.grade) === grade), [loaded, grade])
  const years = useMemo(() => deriveYears(gradePapers), [gradePapers])
  const sources = useMemo(() => sourceOptions(gradePapers), [gradePapers])
  const chips = useMemo(() => subjectChips(gradePapers, { subjectOrder: SUBJECT_ORDER, labelOf: subjectLabel }), [gradePapers])

  const debouncedQuery = useDebouncedValue(query, 200)
  const searching = debouncedQuery.trim().length > 0
  const shown = useMemo(() => {
    const narrowed = narrowPapers(gradePapers, { source, year, subject })
      .filter((p) => (savedOnly ? savedIds.has(p.id) : true))
    return searching
      ? filterPapers(narrowed, { query: debouncedQuery, labelOf: (id) => `${subjectMeta(id).label} ${subjectMeta(id).fullLabel}` })
      : narrowed
  }, [gradePapers, source, year, subject, savedOnly, savedIds, searching, debouncedQuery])
  const groups = useMemo(() => groupPapers(shown, { subjectOrder: SUBJECT_ORDER, labelOf: subjectLabel }), [shown])

  const savedCount = gradePapers.filter((p) => savedIds.has(p.id)).length
  const carryOn = useMemo(() => carryOnRun(record, gradePapers), [record, gradePapers])
  const runs = useMemo(() => carryOnRuns(record, gradePapers), [record, gradePapers])
  const cardsFor = (g) => yearPapers(g).map((e) => paperCard(e, { best: mine?.best, runs }))
  const timetableOpenable = !userProfile || canOpenLearnerRoutes(userProfile)
  const filtered = source !== ALL || year !== ALL || subject !== ALL || savedOnly || searching
  const showAll = () => {
    setSource(ALL)
    setSavedOnly(false)
    setSubject(ALL)
    setQuery('')
    chooseYear(ALL)
  }

  const searchBox = (
    <label className="zs-pp-search">
      <Search size={18} strokeWidth={2.2} aria-hidden="true" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search, for example Maths 2023"
        aria-label="Search papers"
      />
    </label>
  )

  return (
    <div className={`papers-proto zs-pp${computer ? ' is-computer' : ''} ${reachedAsTab ? '' : 'pb-28'}`}>
      <SeoHelmet
        title="ECZ Past Papers — Grade 7 & Grade 12 archive"
        description="Browse the official ECZ past-paper archive — Grade 7 and Grade 12 papers across every CBC subject, grouped by year. Read the paper and take the linked quiz."
        path="/papers"
      />

      {/* Phones only for a visitor (zStudyPapers.css): from 1000px the shell's
          sidebar carries the ZedExams logo, and two logos side by side is one
          too many. */}
      {!reachedAsTab && (
        <header className="zs-pp-brandrow sticky top-0 z-30 theme-bg">
          <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
            <Link to="/" className="flex items-center gap-2 min-w-0">
              <Logo variant="icon" size="sm" className="!h-8 !w-8" />
              <span className="rounded-full bg-[var(--accent-bg)] theme-accent-text text-[13px] font-black px-2 py-0.5 uppercase tracking-wide whitespace-nowrap">
                ECZ Archive
              </span>
            </Link>
          </div>
        </header>
      )}

      <main className="zs-pp-main">
        <div className="zs-pp-top">
          <div className="zs-pp-top-txt">
            <h1 className="zs-pp-h1">Past papers</h1>
            <p className="zs-pp-lead">
              {computer
                ? `Grade ${grade} · every paper shows its subject and year on the front`
                : `Grade ${grade} ECZ papers. Pick a paper and start.`}
            </p>
          </div>
          {computer && searchBox}
        </div>

        {showGradeToggle && (
          <div className="zs-pp-seg" role="group" aria-label="Grade">
            {PAPER_GRADES.map((g) => (
              <button key={g} type="button" aria-pressed={grade === String(g)} onClick={() => chooseGrade(String(g))}>
                Grade {g}
              </button>
            ))}
          </div>
        )}

        {(carryOn || boardGrade) && (
          <div className="zs-pp-cards">
            {carryOn && (
              <Link to={carryOn.href} className="zs-pp-carry">
                <SubjectIcon subject={carryOn.paper.subject} />
                <span className="zs-pp-carry-txt">
                  <span className="zs-pp-carry-k">Carry on where you left off</span>
                  <span className="zs-pp-carry-v">
                    {subjectLabel(carryOn.paper.subject)} · {paperRowName(carryOn.paper)}
                  </span>
                  <span className="zs-pp-carry-sub">{carryOnSubline(carryOnLine(carryOn), carryOn.at)}</span>
                </span>
                <span className="zs-pp-carry-go">Carry on</span>
              </Link>
            )}

            {boardGrade && (
              <Link to="/papers/leaderboard" className="zs-pp-board">
                <span className="zs-pp-board-ic" aria-hidden="true"><Trophy size={24} strokeWidth={2} /></span>
                <span className="zs-pp-board-txt">
                  <span className="zs-pp-board-name">Past papers leaderboard</span>
                  <span className="zs-pp-board-line">{cardLine({ grade: boardGrade, entry: board.entry, rank: board.rank })}</span>
                </span>
                <ChevronRight size={18} strokeWidth={2.6} className="zs-pp-chev" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        <div className="zs-pp-filters">
          {computer ? (
            years.length > 0 && (
              <div className="zs-pp-chips zs-pp-years" role="group" aria-label="Year">
                <button type="button" aria-pressed={year === ALL} onClick={() => chooseYear(ALL)}>All years</button>
                {years.map((y) => (
                  <button key={y} type="button" aria-pressed={year === y} onClick={() => chooseYear(String(y))}>
                    {y}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="zs-pp-searchrow">
              {searchBox}
              <label className="zs-pp-year">
                <span className="sr-only">Year</span>
                <select value={year === ALL ? ALL : String(year)} onChange={(e) => chooseYear(e.target.value)} aria-label="Year">
                  <option value={ALL}>All years</option>
                  {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
                </select>
              </label>
            </div>
          )}
          {sources.length > 2 && (
            <div className="zs-pp-from">
              <span className="zs-pp-from-k">Papers from</span>
              <div className="zs-pp-seg" role="group" aria-label="Papers from">
                {sources.map((o) => (
                  <button key={o.id} type="button" aria-pressed={source === o.id} onClick={() => setSource(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(chips.length > 1 || savedCount > 0) && (
            <div className="zs-pp-chips" role="group" aria-label="Subject">
              {savedCount > 0 && (
                <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((v) => !v)}>
                  Saved ({savedCount})
                </button>
              )}
              <button type="button" aria-pressed={subject === ALL} onClick={() => setSubject(ALL)}>All subjects</button>
              {chips.map((c) => (
                <button key={c.id} type="button" aria-pressed={subject === c.id} onClick={() => setSubject(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {usingSample && !loading && (
          <div className="mt-3 flex items-start gap-2 rounded-radius-md bg-[var(--accent-bg)] px-3 py-2.5 text-xs theme-text">
            <Sparkles size={16} strokeWidth={2.2} className="theme-accent-text flex-shrink-0 mt-0.5" />
            <span>
              Showing sample papers while we upload the official ECZ archive.{' '}
              <a className="theme-accent-text font-black underline" href="https://wa.me/260977740465">
                Get notified
              </a>{' '}
              when the first batch lands.
            </span>
          </div>
        )}

        {loading ? (
          <div className="zs-pp-loading">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-radius-lg" />)}
          </div>
        ) : (
          <>
            <p className="zs-pp-count" role="status">{countLine(shown.length, grade)}</p>
            {groups.length === 0 ? (
              <div className="zs-pp-empty">
                <p>No papers for this choice yet.</p>
                {filtered && <button type="button" onClick={showAll}>Show all papers</button>}
              </div>
            ) : (
              groups.map((g) => {
                const head = yearHeading(g)
                const cards = cardsFor(g)
                return (
                  <section key={g.year ?? 'none'} className="zs-pp-yeargroup" aria-label={head.title}>
                    <div className="zs-pp-yearhead">
                      <h2>{computer && g.year != null ? `${head.title} papers` : head.title}</h2>
                      <span>{computer ? head.count : head.note}</span>
                    </div>
                    {computer ? (
                      <ul className="zs-pp-covers">
                        {cards.map((c) => <PaperCover key={c.id} card={c} onOpen={recordOpen} showCover={Boolean(currentUser)} />)}
                      </ul>
                    ) : (
                      <ul className="zs-pp-rows">
                        {cards.map((c) => <PaperRow key={c.id} card={c} onOpen={recordOpen} />)}
                      </ul>
                    )}
                  </section>
                )
              })
            )}
          </>
        )}

        <nav className="zs-pp-quiet" aria-label="More">
          <Link to={currentUser ? '/my-papers' : '/login'}>My attempts ›</Link>
          {timetableOpenable && <Link to="/timetable">ECZ exam timetable ›</Link>}
          <Link to="/topics">Quiz by topic ›</Link>
        </nav>
      </main>
    </div>
  )
}
