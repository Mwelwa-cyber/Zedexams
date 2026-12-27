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
 *   - Above the list: Carry on (the newest such run), the leaderboard link,
 *     one search box and a row of subject chips. On a phone the year chips
 *     and the source switch (All, ECZ, then each mock publisher) are folded
 *     behind one "Year, source" button beside the search box, so the papers
 *     are on the first screen (less crowded pass, 2026-12-24); the button
 *     names what is chosen and the fold opens by itself when a year or a
 *     source is chosen. On a computer both rows stay open. Every
 *     choice is kept in the address, so a paper opened from a filtered list
 *     goes back to that list. Papers saved with the bookmark in the
 *     viewer stay one tap away: a "Saved" chip leads the subject chips.
 *   - A phone row says "Not started" by saying nothing: only a paper with a
 *     record (a best score, a run, read only) carries a pill.
 *   - My attempts, the ECZ exam timetable and Quiz by topic are quiet links
 *     at the bottom.
 *   - A teacher (`readsPapersOnly`, owner, 2026-12-26) gets the papers alone:
 *     the same list, search and filters, with Open on every card and none of
 *     the quiz: no record, Carry on, My attempts or Quiz by topic.
 *
 * The route is open (no auth required) so search engines can index the list
 * and signed-out visitors browse before signing up; the PDF itself is gated by
 * Storage rules. A signed-out visitor, a teacher or a parent can switch
 * between Grade 7 and Grade 12; a learner sees their own grade
 * (`resolveArchiveGrade`). `?grade=` and `?year=` deep links still work.
 *
 * Data: live Firestore (`loadPublishedPapersWithSource`) is the source of truth,
 * seeded from the list saved on this phone for an instant paint, which a quiet
 * line names while the latest is still on its way or cannot be fetched. If the read fails, or comes back
 * empty, the page says the papers could not be loaded and offers Try again.
 * Empty counts as a failure because Firestore, with no connection, answers a
 * list query from its on-device cache: an empty list, not an error. A list
 * already on screen is kept. The list's rules are in `../lib/papersListCore.js`
 * (`test:papers-list`), `../lib/papersRowCore.js` (`test:papers-rows`) and
 * `../lib/papersLooksCore.js` (`test:papers-looks`).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { whenAppCheckReady } from '../../../firebase/config'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import {
  PAPER_GRADES,
  getCachedPublishedPapers,
  loadPublishedPapersWithSource,
} from '../../../utils/pastPapers'
import { savedPaperIds } from '../lib/paperOfflineStore'
import { useNetworkStatus } from '../../../hooks/useNetworkStatus'
import { listMyPaperRecord } from '../quiz/services/paperQuizHistory'
import { devicePracticeRows, withDeviceRuns } from '../quiz/lib/deviceRuns'
import { takeVisitorWork } from '../../../shared/utils/visitorWork'
import { readsPapersOnly } from '../../../shared/utils/papersOnly'
import { joinLink } from '../../../utils/returnTo'
import { deriveYears, filterPapers, gradeInSearch, resolveArchiveGrade } from '../lib/paperNav'
import {
  ALL, countLine, groupPapers, narrowPapers, readListChoices, sourceOptions, subjectChips, summarizeMyPapers, writeListChoices, yearsLine,
} from '../lib/papersListCore'
import { paperRowName } from '../lib/papersRowCore'
import { carryOnLine, carryOnRun, carryOnRuns } from '../lib/carryOnCore'
import { CARD_KIND, COMPUTER_QUERY, carryOnSubline, paperCard, yearHeading, yearPapers } from '../lib/papersLooksCore'
import { PAPER_SUBJECTS, isPendingLearnerGrade } from '../../../config/curriculum'
import { subjectMeta } from '../lib/paperVisuals'
import '../papersTheme.css'
import '../zStudyPapers.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Logo from '../../../shared/components/Logo'
import SavedCopyNote from '../../../shared/components/SavedCopyNote'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import { readArray, writeJson } from '../../../shared/utils/safeStorage'
import { PAPER_BOOKMARKS_KEY, RECENT_PAPERS_KEY } from '../lib/paperStorageKeys'
import { ChevronDown, ChevronRight, Search, TrophyIcon as Trophy } from '../../../shared/components/icons'
import { weekIdFor } from '../../../shared/utils/lusakaWeek'
import { cardLine } from '../lib/papersBoardCore'
import { getMyPapersEntry, getMyPapersRank } from '../services/papersBoardService'
import '../zStudyPapersBoard.css'

// ── Recently opened (this device) ───────────────────────────────────
// The key lives in ../lib/paperStorageKeys because the viewer writes the same
// list and learner home reads it.
const RECENT_KEY = RECENT_PAPERS_KEY
const NONE = new Set()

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
      className={`lhx-btn lhx-btn-sm ${primary ? 'lhx-btn-primary' : 'lhx-btn-second'} zs-pp-act`}
      aria-label={`${label}: ${card.name}`}
    >
      {label}
    </Link>
  )
}

// Without internet: this one opens.
function OnPhone() {
  return <span className="zs-pp-st is-best">Saved on this phone</span>
}

// Look A, a phone: one row per paper. The name opens the paper (and, through
// its stretched hit area, so does the rest of the row); the button acts. To a
// screen reader the name carries the source too ("Mathematics 2025, ECZ"):
// an ECZ and a PRISCA paper of one subject and year look alike otherwise.
function PaperRow({ card, onOpen, onPhone = false }) {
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
        {onPhone && <OnPhone />}
        {card.text && card.kind !== CARD_KIND.NEW ? <span className={`zs-pp-st is-${card.kind}`}>{card.text}</span> : null}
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
function PaperCover({ card, onOpen, showCover = false, onPhone = false }) {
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
        {onPhone && <OnPhone />}
        {card.text ? (
          <>
            {card.percent != null && (
              <span className={`zs-pp-bar is-${card.kind}`} aria-hidden="true">
                <span style={{ width: `${card.percent}%` }} />
              </span>
            )}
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
  const { currentUser, userProfile, isLearner, isTeacher, isAdmin } = useAuth()
  const papersOnly = readsPapersOnly({ isTeacher, isAdmin })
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
  // The list could not be read and there is nothing to show in its place.
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // 'updating' or 'kept' while the list on screen is the saved one (SavedCopyNote).
  const [saved, setSaved] = useState(() => (cachedOnMount ? 'updating' : null))

  // The grade, like every other choice on this page, is read from the address.
  const { grade, showGradeToggle } = resolveArchiveGrade({
    urlGrade: searchParams.get('grade'),
    profileGrade: userProfile?.grade,
    isLearner,
    grades: PAPER_GRADES,
    comingSoon: isPendingLearnerGrade(userProfile?.grade),
    ownPapers: loaded.some((p) => String(p.grade) === String(userProfile?.grade)),
  })

  const gradePapers = useMemo(() => loaded.filter((p) => String(p.grade) === grade), [loaded, grade])
  const years = useMemo(() => deriveYears(gradePapers), [gradePapers])
  const sources = useMemo(() => sourceOptions(gradePapers), [gradePapers])
  const chips = useMemo(() => subjectChips(gradePapers, { subjectOrder: SUBJECT_ORDER, labelOf: subjectLabel }), [gradePapers])

  const { year, source, subject, saved: savedOnly, query: urlQuery } = readListChoices(searchParams, loaded.length
    ? { sources: sources.map((o) => o.id), subjects: chips.map((c) => c.id) }
    : undefined)
  // Replaced, never pushed: choosing filters must not fill the Back button.
  const choose = (patch) => setSearchParams(writeListChoices(searchParams, patch), { replace: true })
  const chooseGrade = (g) => choose({ grade: g, year: ALL, subject: ALL })

  // What is typed shows at once; the address follows a moment after the last key.
  const [query, setQuery] = useState(urlQuery)
  const debouncedQuery = useDebouncedValue(query, 200)
  const wroteQuery = useRef(urlQuery)
  useEffect(() => {
    const next = debouncedQuery.trim()
    if (next === wroteQuery.current) return
    wroteQuery.current = next
    // "grade 12" typed while Grade 7 is showing means the other list.
    const typed = showGradeToggle ? gradeInSearch(next, PAPER_GRADES) : null
    choose({ query: next, ...(typed && typed !== grade && { grade: typed, year: ALL, subject: ALL }) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new word is written; `choose` is made afresh every render
  }, [debouncedQuery])
  // Changed from outside: the Papers tab tapped again clears the address.
  useEffect(() => {
    if (urlQuery === wroteQuery.current) return
    wroteQuery.current = urlQuery
    setQuery(urlQuery)
  }, [urlQuery])
  const savedIds = useMemo(() => new Set(readArray(PAPER_BOOKMARKS_KEY)), [])

  const online = useNetworkStatus()
  const [onPhone, setOnPhone] = useState(NONE)
  useEffect(() => {
    if (online) { setOnPhone(NONE); return undefined }
    let cancelled = false
    savedPaperIds().then((ids) => { if (!cancelled) setOnPhone(ids) })
    return () => { cancelled = true }
  }, [online])

  useEffect(() => {
    let cancelled = false
    const hadCache = Boolean(getCachedPublishedPapers())
    if (!hadCache) setLoading(true)
    setLoadFailed(false)
    setSaved(hadCache ? 'updating' : null)
    whenAppCheckReady()
      .then(() => loadPublishedPapersWithSource())
      .then(({ papers: rows, fromCache }) => {
        if (cancelled) return
        const visible = rows.filter((p) => PAPER_GRADES.includes(String(p.grade)))
        if (visible.length) setLoaded(visible)
        else if (!hadCache) setLoadFailed(true)
        setSaved(fromCache || (hadCache && !visible.length) ? 'kept' : null)
      })
      .catch((err) => {
        console.warn('[PastPapersHub] list failed', err)
        if (cancelled) return
        if (hadCache) setSaved('kept')
        else setLoadFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [loadAttempt])

  // Back from a paper keeps the subject, so its chip has to be in view: the row
  // is wider than a phone. Only the row moves, never the page.
  const subjectsRef = useRef(null)
  useLayoutEffect(() => {
    const row = subjectsRef.current
    const chip = row?.querySelector('[aria-pressed="true"]')
    if (!chip) return
    const left = chip.offsetLeft - row.offsetLeft
    if (left < row.scrollLeft || left + chip.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = left - 16
  }, [subject, loading])

  // Try again without a tap when the device reports its connection is back.
  // A layout effect, so the page is listening before the notice is on screen.
  const wantsRetry = loadFailed || saved === 'kept'
  useLayoutEffect(() => {
    if (!wantsRetry) return undefined
    const retry = () => setLoadAttempt((n) => n + 1)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [wantsRetry])

  // The learner's own record on each paper, for each card ("Best 68%",
  // "Question 12 of 50"): three reads of the learner's own lists, made once
  // for the whole page, never one per paper. A signed-out visitor makes no
  // read: their record is what this phone keeps. The same record feeds the
  // Carry on card and each card's Carry on button (`carryOnRuns`).
  const uid = currentUser?.uid || null
  const [record, setRecord] = useState(null)
  // Practice kept on this phone: all a visitor has, and what they bring with
  // them when they join. No read.
  const [deviceRows, setDeviceRows] = useState([])
  useLayoutEffect(() => {
    takeVisitorWork(currentUser)
    setDeviceRows(devicePracticeRows(uid))
  }, [currentUser, uid])
  useEffect(() => {
    if (!uid || papersOnly) { setRecord(null); return undefined }
    let cancelled = false
    whenAppCheckReady()
      .then(() => listMyPaperRecord(uid))
      .then((r) => { if (!cancelled) setRecord(r) })
      .catch(() => { if (!cancelled) setRecord(null) })
    return () => { cancelled = true }
  }, [uid, papersOnly])
  const known = useMemo(
    () => (!papersOnly && (record || deviceRows.length) ? withDeviceRuns(record, deviceRows) : null),
    [record, deviceRows, papersOnly],
  )
  const mine = useMemo(() => (known ? summarizeMyPapers(known) : null), [known])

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
  const unlocked = hasPremiumAccess(userProfile)
  const carryOn = useMemo(() => carryOnRun(known, gradePapers, Date.now(), { unlocked }), [known, gradePapers, unlocked])
  const runs = useMemo(() => carryOnRuns(known, gradePapers, Date.now(), { unlocked }), [known, gradePapers, unlocked])
  // A saved list can be on screen before the learner's own record has loaded.
  // Until it has, no card claims "Not started".
  const recordPending = Boolean(uid) && !record
  const cardsFor = (g) => yearPapers(g).map((e) => {
    const c = paperCard(e, { best: mine?.best, practised: mine?.practised, practising: mine?.practising, runs, unlocked, papersOnly })
    return recordPending && c.kind === CARD_KIND.NEW ? { ...c, text: '' } : c
  })
  const filtered = source !== ALL || year !== ALL || subject !== ALL || savedOnly || searching
  const showAll = () => {
    wroteQuery.current = ''
    setQuery('')
    choose({ source: ALL, saved: false, subject: ALL, year: ALL, query: '' })
  }

  // A phone folds the year chips and the source switch behind one button; it
  // opens by itself while either is chosen, so a choice is never out of sight.
  // (null until the button is pressed; after that the learner's own choice.)
  const [moreOpen, setMoreOpen] = useState(null)
  const hasSources = sources.length > 2
  const hasMore = years.length > 0 || hasSources
  const moreChosen = [
    year !== ALL ? String(year) : null,
    source !== ALL ? (sources.find((o) => o.id === source)?.label || null) : null,
  ].filter(Boolean)
  const showMore = computer || (moreOpen ?? moreChosen.length > 0)
  // "Year, source", or the one there is ("Year" / "Source").
  const moreLabel = years.length > 0 ? (hasSources ? 'Year, source' : 'Year') : 'Source'

  const searchBox = (
    <label className="zs-pp-search">
      <Search size={18} strokeWidth={2.2} aria-hidden="true" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={computer ? 'Search, for example Maths 2023' : 'Maths 2023'}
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

      {/* Phones only (zStudyPapers.css): from 1000px the shell's sidebar carries
          the logo. A visitor has the shell's own row, with Sign in on it. */}
      {currentUser && !reachedAsTab && (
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
            {/* One line under the title: the grade and, once the list is in,
                how many papers the choices leave. */}
            {loading || loadFailed
              ? <p className="zs-pp-lead">{`Grade ${grade}`}</p>
              : <p className="zs-pp-lead" role="status">{countLine(shown.length, grade)}</p>}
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
                  <span className="zs-pp-carry-k sr-only">Carry on where you left off</span>
                  <span className="zs-pp-carry-v">
                    {subjectLabel(carryOn.paper.subject)} · {paperRowName(carryOn.paper)}
                  </span>
                  <span className="zs-pp-carry-sub">{carryOnSubline(carryOnLine(carryOn), carryOn.at)}</span>
                </span>
                <span className="lhx-btn lhx-btn-sm lhx-btn-primary">Carry on</span>
              </Link>
            )}

            {boardGrade && (
              <Link to="/papers/leaderboard" className="zs-pp-board">
                <span className="zs-pp-board-ic" aria-hidden="true"><Trophy size={20} strokeWidth={2} /></span>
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
          {!computer && (
            <div className="zs-pp-find">
              {searchBox}
              {hasMore && (
                <button
                  type="button"
                  className={`zs-pp-more${moreChosen.length ? ' is-on' : ''}`}
                  aria-expanded={showMore}
                  aria-controls="zs-pp-more-panel"
                  aria-label={moreChosen.length ? `${moreLabel}: ${moreChosen.join(', ')}` : moreLabel}
                  onClick={() => setMoreOpen(!showMore)}
                >
                  <span>{moreChosen.length ? moreChosen.join(', ') : moreLabel}</span>
                  <ChevronDown size={16} strokeWidth={2.6} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {showMore && hasMore && (
            <div className="zs-pp-more-panel" id="zs-pp-more-panel">
            {years.length > 0 && (
              <div className="zs-pp-chips zs-pp-years" role="group" aria-label="Year">
                <button type="button" aria-pressed={year === ALL} onClick={() => choose({ year: ALL })}>All years</button>
                {years.map((y) => (
                  <button key={y} type="button" aria-pressed={year === y} onClick={() => choose({ year: y })}>
                    {y}
                  </button>
                ))}
              </div>
            )}
            {hasSources && (
              <div className="zs-pp-from">
                <span className="zs-pp-from-k">Papers from</span>
                <div className="zs-pp-seg" role="group" aria-label="Papers from">
                  {sources.map((o) => (
                    <button key={o.id} type="button" aria-pressed={source === o.id} onClick={() => choose({ source: o.id })}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            </div>
          )}
          {(chips.length > 1 || savedCount > 0) && (
            <div className="zs-pp-chips" role="group" aria-label="Subject" ref={subjectsRef}>
              {savedCount > 0 && (
                <button type="button" aria-pressed={savedOnly} onClick={() => choose({ saved: !savedOnly })}>
                  Saved ({savedCount})
                </button>
              )}
              <button type="button" aria-pressed={subject === ALL} onClick={() => choose({ subject: ALL })}>All subjects</button>
              {chips.map((c) => (
                <button key={c.id} type="button" aria-pressed={subject === c.id} onClick={() => choose({ subject: c.id })}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <LearnerLoading shape="list" label="Loading the papers…" onRetry={() => setLoadAttempt((n) => n + 1)} />
        ) : loadFailed ? (
          <div className="zs-pp-empty" role="alert">
            <p>We couldn&apos;t load the papers. Check your internet connection and try again.</p>
            <button type="button" className="lhx-btn lhx-btn-second" onClick={() => setLoadAttempt((n) => n + 1)}>Try again</button>
          </div>
        ) : (
          <>
            <SavedCopyNote state={saved} updating="Checking for new papers…" />
            {groups.length === 0 ? (
              <div className="zs-pp-empty">
                <p>
                  {gradePapers.length === 0
                    ? `There are no Grade ${grade} papers here yet.`
                    : searching
                      ? `Nothing found for “${debouncedQuery.trim()}”. ${yearsLine(years)}`
                      : `No papers for this choice. ${yearsLine(years)}`}
                </p>
                {gradePapers.length > 0 && filtered && <button type="button" className="lhx-btn lhx-btn-second" onClick={showAll}>Show all papers</button>}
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
                        {cards.map((c) => <PaperCover key={c.id} card={c} onOpen={recordOpen} showCover={Boolean(currentUser)} onPhone={onPhone.has(c.id)} />)}
                      </ul>
                    ) : (
                      <ul className="zs-pp-rows">
                        {cards.map((c) => <PaperRow key={c.id} card={c} onOpen={recordOpen} onPhone={onPhone.has(c.id)} />)}
                      </ul>
                    )}
                  </section>
                )
              })
            )}
          </>
        )}

        <nav className="zs-pp-quiet" aria-label="More">
          {!papersOnly && <Link to={currentUser ? '/my-papers' : joinLink('/login', '/my-papers')}>My attempts ›</Link>}
          <Link to="/timetable">ECZ exam timetable ›</Link>
          {!papersOnly && <Link to="/topics">Quiz by topic ›</Link>}
        </nav>
      </main>
    </div>
  )
}
