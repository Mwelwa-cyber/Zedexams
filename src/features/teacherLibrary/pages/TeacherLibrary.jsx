import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useStudioAvailability } from '../../../hooks/useStudioAvailability'
import {
  GENERATIONS_PAGE_SIZE,
  listMyGenerations,
  listMyGenerationsFromDevice,
  listOlderGenerations,
  titleForGeneration,
  toolLabel,
  bucketIntoTree,
  librarySectionForGeneration,
  libraryTypeForGeneration,
  moveLibraryDocument,
} from '../../../utils/teacherLibraryService'
import MoveToFolderDialog from '../components/MoveToFolderDialog'
import {
  LIBRARY_SECTION_BY_ID,
  LIBRARY_TYPES,
  SYLLABUS_OPTIONS,
  TERMS,
  getActiveGradeForms,
  getSubjectsForGradeForm,
  getAssessmentTypesForGradeForm,
} from '../../../config/library'
// The library home grid, the Create menu and the folder filter chips all render
// from ONE registry — label, icon, tint, route and hierarchy. Adding a studio
// there surfaces its card here with no change to this file.
import { STUDIOS, STUDIO_BY_ID, creatableStudios } from '../../../lib/library/studios'
import { NEUTRAL_TINT, studioIcon, studioTint } from '../lib/studioPresentation'
import { assessmentLibraryGrade, classifyForLibrary, resolveFiledLibrary } from '../../../utils/libraryClassification'
import { isAssessmentDeleted } from '../../../utils/assessmentDeletion'
import { cardMetaLine, classSubjectLabel, numberedTitles, toMillis } from '../lib/libraryCardLabels'
import { searchLibrary } from '../lib/librarySearch'
import { countLeaves, skipSingleSteps } from '../lib/folderSteps'
import { getCachedLibrary, refileCachedItem, setCachedLibrary, withOlderDocuments } from '../lib/libraryCache'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Icon from '../../../shared/components/Icon'
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BeakerIcon,
  BookOpen,
  Calculator,
  CalendarDays,
  ChevronRight,
  ClipboardCheckList,
  ClipboardList,
  Clock,
  ComputerDesktop,
  DocumentTextIcon,
  FileText,
  FolderOpen,
  Globe,
  GraduationCap,
  Language,
  Layers,
  ListChecks,
  Loader2,
  MusicalNote,
  Palette,
  PencilLine,
  Plus,
  Search,
  SlidersHorizontal,
  Sprout,
  Target,
  TrophyIcon,
} from '../../../shared/components/icons'

/**
 * Hierarchical Library Browser.
 *
 * Step-by-step flow (mobile-first):
 *   1. Library Type   (Schemes / Forecasts / Syllabi / Lesson Plans / Notes / Assessments)
 *   2. Syllabus       (CBC / OBC)
 *   3. Grade / Form
 *   4. Term           (skipped for Syllabi)
 *   5. Subject
 *   6. Assessment Type   (Assessments only)
 *   7. Documents
 *
 * Selections are reflected in the URL so back/forward works and links
 * are deep-shareable. Typing in the search bar overlays a flat result
 * list across the whole library without disturbing the URL selection.
 */

const PARAM_KEYS = ['type', 'syllabus', 'grade', 'term', 'subject', 'assess']

// Every one of these is spent as an inline `style` prop, which no stylesheet
// can reach past — so the literals they used to hold were the reason this page
// stayed at full brightness on Night while the shell around it went dark. They
// are the workspace tokens now, which means the page follows all four themes
// rather than gaining one. The accent comes in three parts, as everywhere in the
// workspace: the fill, the ink that sits on it, and the accent used as text.
const COLORS = {
  paper:    'var(--zt-surface)',
  ink:      'var(--zt-text)',
  inkSoft:  'var(--zt-text-muted)',
  faint:    'var(--zt-text-muted)',
  border:   'var(--zt-line)',
  card:     'var(--zt-card)',
  accent:     'var(--zt-accent)',
  accentText: 'var(--zt-accent-text)',
  onAccent:   'var(--zt-on-accent)',
  // The folder tiles below are painted from SECTION_PALETTE, which is a set of
  // pastels that stay light in every theme — they are the page's identity, and
  // a coloured folder on a dark page reads as a folder. Their ink therefore
  // must NOT follow --zt-text, or it goes near-white on a near-white tile. Same
  // reason the active filter chip fills from the sidebar token: that surface is
  // dark in all four themes, so white text on it is right in all four.
  onPastel:      '#0e2a32',
  onPastelSoft:  '#566f76',
  onPastelFaint: '#7c8c93',
  fill:          'var(--zt-sidebar-bg)',
  onFill:        'var(--zt-on-dark)',
}

/* ── Folder palettes + per-tile icons ──────────────────────────── */
// Both now come from the studio registry's `tint` and `icon` tokens, resolved
// by studioPresentation.js — the same twelve pastels and icons as before, with
// one place to add the thirteenth. Distinct SVG icons make folder choices
// scannable without relying on platform-specific emoji rendering.

const NEUTRAL_PALETTE = NEUTRAL_TINT

function paletteFor(studioId) {
  const studio = STUDIO_BY_ID[studioId]
  return studio ? studioTint(studio.tint) : NEUTRAL_PALETTE
}

function iconFor(studioId) {
  const studio = STUDIO_BY_ID[studioId]
  return studio ? studioIcon(studio.icon) : FolderOpen
}

const TOOL_ICON = {
  lesson_plan:     PencilLine,
  scheme_of_work:  BookOpen,
  weekly_forecast: CalendarDays,
  record_of_work:  ClipboardList,
  mark_schedule:   ListChecks,
  worksheet:       FileText,
  flashcards:      Layers,
  rubric:          ClipboardCheckList,
  notes:           DocumentTextIcon,
  assessment:      BarChart3,
  assessments:     BarChart3,
  quiz:            ClipboardList,
}

const SYLLABUS_ICON = {
  CBC:       Sprout,
  OBC:       DocumentTextIcon,
  Secondary: GraduationCap,
}

const TERM_ICON = {
  'Term 1': CalendarDays,
  'Term 2': Clock,
  'Term 3': Target,
}

const ASSESSMENT_ICON = {
  topic:       Target,
  monthly:     CalendarDays,
  midterm:     BarChart3,
  end_of_term: TrophyIcon,
}

function gradeFormIcon(value) {
  return /form/i.test(String(value)) ? GraduationCap : BookOpen
}

const SUBJECT_ICON = {
  'Mathematics':                                     Calculator,
  'Additional Mathematics':                          Calculator,
  'Mathematics and Science':                         Calculator,
  'English Language':                                BookOpen,
  'Literacy and Language':                           Language,
  'Zambian Language':                                Language,
  'Integrated Science':                              BeakerIcon,
  'Science':                                         BeakerIcon,
  'Biology':                                         Sprout,
  'Social Studies':                                  Globe,
  'History':                                         Clock,
  'Geography':                                       Globe,
  'Civic Education':                                 Globe,
  'Religious Education':                             BookOpen,
  'Technology Studies':                              ComputerDesktop,
  'Computer Studies':                                ComputerDesktop,
  'Design and Technology':                           ComputerDesktop,
  'Creative and Technology Studies':                 Palette,
  'Art and Design':                                  Palette,
  'Home Economics':                                  FileText,
  'Home Management':                                 FileText,
  'Food and Nutrition':                              FileText,
  'Expressive Arts':                                 MusicalNote,
  'Physical Education':                              Target,
  'Agricultural Science':                            Sprout,
  'Physics':                                         BeakerIcon,
  'Chemistry':                                       BeakerIcon,
  'Business Studies':                                BarChart3,
  'Commerce':                                        BarChart3,
  'Principles of Accounts':                          BarChart3,
  'Principles of Accounting':                        BarChart3,
  'Information and Communication Technology (ICT)':  ComputerDesktop,
}

function subjectIcon(value) {
  return SUBJECT_ICON[value] || BookOpen
}

function singularLabel(label) {
  if (label === 'Schemes of Work') return 'Scheme of Work'
  return String(label).replace(/s$/, '')
}

// Folder grids: 2 compact columns on phones, 3 when there's room.
const FOLDER_GRID_CLASS = 'grid grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5'

export default function TeacherLibrary() {
  const { currentUser } = useAuth()
  const { getMyAssessments, getMyAssessmentsFromDevice } = useFirestore()
  const [searchParams, setSearchParams] = useSearchParams()

  const sel = useMemo(() => ({
    type:     searchParams.get('type')     || '',
    syllabus: searchParams.get('syllabus') || '',
    grade:    searchParams.get('grade')    || '',
    term:     searchParams.get('term')     || '',
    subject:  searchParams.get('subject')  || '',
    assess:   searchParams.get('assess')   || '',
  }), [searchParams])

  // Seed from the last result for this teacher so a return visit paints the
  // library at once and refreshes quietly (stale-while-revalidate) instead of
  // sitting on a skeleton for two Firestore round trips every time.
  const seeded = currentUser ? getCachedLibrary(currentUser.uid) : null
  const [generations, setGenerations] = useState(() => seeded?.generations || [])
  const [assessments, setAssessments] = useState(() => seeded?.assessments || [])
  const [status, setStatus] = useState(() => (seeded ? 'ready' : 'loading'))
  const [errorMessage, setErrorMessage] = useState('')
  // What the page is showing while it is not the live answer yet:
  //   ''        — the live answer (or nothing shown yet);
  //   'device'  — the copy saved on this device, live read still running;
  //   'offline' — that copy, and the live read failed.
  const [interimSource, setInterimSource] = useState('')
  // The list holds the newest documents only; true while there may be more.
  const [hasOlder, setHasOlder] = useState(() => Boolean(seeded?.hasOlder))
  const [olderStatus, setOlderStatus] = useState('idle') // idle | loading | error
  // Bumped by the Retry button — re-triggers the data-load effect.
  const [reloadKey, setReloadKey] = useState(0)

  // The global search in TeacherTopBar lands here as /teacher/library?q=…
  // Seed the search box from the URL and re-sync whenever the param
  // changes (e.g. a second top-bar search while already on this page).
  const urlQuery = searchParams.get('q') || ''
  const [query, setQuery] = useState(urlQuery)
  const lastUrlQuery = useRef(urlQuery)
  useEffect(() => {
    if (urlQuery === lastUrlQuery.current) return
    lastUrlQuery.current = urlQuery
    setQuery(urlQuery)
  }, [urlQuery])

  const [filtersOpen, setFiltersOpen] = useState(false)
  const [typeFilter, setTypeFilter] = useState('')

  /* ── Move a document to a different folder ─────────────────── */
  // { row, section } while the dialog is open, null otherwise.
  const [moving, setMoving] = useState(null)

  // Re-file locally once the write lands, rather than re-reading the whole
  // library: the tree, the counts and the folder the teacher is standing in
  // all derive from these two arrays, so patching the moved row's `library`
  // moves the document out of this folder and into its new one immediately.
  // A full reload would cost two Firestore round-trips to arrive at exactly
  // the state we already know.
  async function handleMove(library) {
    const { row } = moving
    await moveLibraryDocument(row, library)
    const patch = (list) => list.map((d) => (d.id === row.id ? { ...d, library } : d))
    refileCachedItem(currentUser?.uid, row.id, library)
    if (row.tool === 'assessment') setAssessments(patch)
    else setGenerations(patch)
    setMoving(null)
  }

  /* ── Data load ─────────────────────────────────────────────── */
  useEffect(() => {
    if (!currentUser) return
    let cancelled = false
    const cached = getCachedLibrary(currentUser.uid)
    // Set when the copy saved on THIS DEVICE (Firestore's own offline cache)
    // has been painted while the live read is still on its way.
    let paintedFromDevice = false
    let liveSettled = false
    setInterimSource('')
    if (cached) {
      setGenerations(cached.generations)
      setAssessments(cached.assessments)
      setHasOlder(Boolean(cached.hasOlder))
      setStatus('ready')
    } else {
      setStatus('loading')
      // First visit this session: the two live reads below can take many
      // seconds on a slow connection (the assessments read returns whole
      // papers), and the teacher used to stare at a near-blank page for all
      // of it. Firestore already keeps a copy of these documents on the
      // device, so paint that at once — milliseconds, no network — and let
      // the live answer replace it. Skipped when the device has nothing, and
      // never treated as complete: it can lack a plan saved a minute ago, so
      // the "Checking for new items" line stays up until the live read lands.
      const fromDevice = typeof getMyAssessmentsFromDevice === 'function'
        ? getMyAssessmentsFromDevice(currentUser.uid)
        : Promise.resolve([])
      Promise.all([listMyGenerationsFromDevice(currentUser.uid), fromDevice])
        .then(([gens, asmts]) => {
          if (cancelled || liveSettled) return
          if (!gens.length && !asmts.length) return
          paintedFromDevice = true
          setGenerations(gens)
          setAssessments(asmts)
          setInterimSource('device')
          setStatus('ready')
        })
        .catch(() => { /* no device copy — keep the loading state */ })
    }
    // Both reads must succeed — if either throws (network blip, permission
    // failure) the entire library cannot be trusted to be complete, so we
    // show an error with retry rather than a silently incomplete view.
    Promise.all([
      listMyGenerations({ uid: currentUser.uid }),
      getMyAssessments(currentUser.uid),
    ])
      .then(([newest, asmts]) => {
        liveSettled = true
        // Older documents already loaded this session stay in the list.
        const { generations: gens, hasOlder: older } = withOlderDocuments(
          newest, getCachedLibrary(currentUser.uid), GENERATIONS_PAGE_SIZE,
        )
        setCachedLibrary(currentUser.uid, { generations: gens, assessments: asmts, hasOlder: older })
        if (cancelled) return
        setGenerations(gens)
        setAssessments(asmts)
        setHasOlder(older)
        setInterimSource('')
        setStatus('ready')
      })
      .catch((err) => {
        liveSettled = true
        if (cancelled) return
        // A failed background refresh must not wipe a library we already show.
        // What is on screen is an earlier copy: keep it, but say plainly that it
        // may be missing newer items, with a way to try again — the library
        // "cannot be trusted to be complete" rule above, without taking away
        // what the teacher can already open.
        if (paintedFromDevice || getCachedLibrary(currentUser.uid)) {
          setInterimSource('offline')
          return
        }
        setErrorMessage(err?.message || 'Could not load your library.')
        setStatus('error')
      })
    return () => { cancelled = true }
  // reloadKey lets the Retry button re-trigger this effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, reloadKey])

  /* ── Older documents ───────────────────────────────────────── */
  async function loadOlder() {
    if (olderStatus === 'loading') return
    const uid = currentUser?.uid
    setOlderStatus('loading')
    try {
      const { rows, hasMore } = await listOlderGenerations(uid, generations)
      // Added to whatever is held now: a document can be moved while this runs.
      const append = (list) => {
        const held = new Set(list.map((d) => d.id))
        return [...list, ...rows.filter((d) => !held.has(d.id))]
      }
      const remembered = getCachedLibrary(uid)
      if (remembered) {
        setCachedLibrary(uid, { ...remembered, generations: append(remembered.generations), hasOlder: hasMore })
      }
      setGenerations(append)
      setHasOlder(hasMore)
      setOlderStatus('idle')
    } catch {
      setOlderStatus('error')
    }
  }

  /* ── Selection helpers ─────────────────────────────────────── */
  // Open a folder. A following step that holds only one filled folder is
  // opened too, so a teacher with one class is not asked five times.
  function setStep(picked) {
    const chosen = { ...sel, ...picked }
    const updates = skipSingleSteps(tree, chosen, LIBRARY_SECTION_BY_ID[chosen.type])
    const next = new URLSearchParams(searchParams)
    for (const k of Object.keys(updates)) {
      const v = updates[k]
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setSearchParams(next, { replace: false })
  }

  function backTo(level) {
    // Clear everything below the given level (inclusive of `level`).
    const order = ['type', 'syllabus', 'grade', 'term', 'subject', 'assess']
    const idx = order.indexOf(level)
    if (idx < 0) return setStep(Object.fromEntries(PARAM_KEYS.map(k => [k, ''])))
    const next = new URLSearchParams(searchParams)
    for (let i = idx; i < order.length; i++) next.delete(order[i])
    setSearchParams(next, { replace: false })
  }

  /* ── Index legacy rows (no library coords) into the tree ──── */
  // Backfill on the fly so old generations still show up in the right
  // folder.
  const indexedGenerations = useMemo(() => {
    return generations.map((g) => {
      if (g.library?.libraryType) return g
      const section = librarySectionForGeneration(g)
      if (!section) return g
      const lib = classifyForLibrary({
        libraryType: section.id,
        grade:       g.inputs?.grade || g.meta?.klass,
        term:        g.inputs?.term  || (() => {
          const tw = String(g.meta?.termWeek || '')
          const m = tw.match(/Term\s*(\d)/i)
          return m ? `Term ${m[1]}` : null
        })(),
        subject:     g.inputs?.subject || g.meta?.subject,
      })
      return { ...g, library: lib }
    })
  }, [generations])

  // Treat each saved assessment as a library row so they appear in the
  // Assessments folder alongside generated drafts.
  const assessmentRows = useMemo(() => {
    // A paper deleted on the Assessments page may still be in the remembered
    // copy; the live reads already leave it out.
    return assessments.filter((a) => !isAssessmentDeleted(a.id)).map((a) => ({
      id:        a.id,
      ownerUid:  a.createdBy,
      tool:      'assessment',
      output:    a,
      inputs:    { grade: a.grade, subject: a.subject, term: a.term },
      createdAt: a.createdAt,
      library:   a.library || classifyForLibrary({
        libraryType:    LIBRARY_TYPES.ASSESSMENTS,
        ...assessmentLibraryGrade(a.grade, a.framework),
        term:           a.term,
        subject:        a.subject,
        assessmentType: a.assessmentType,
      }),
      __linkTo:  `/teacher/assessment-papers/${a.id}/edit`,
      __title:   a.title || `${a.subject || 'Assessment'} ${a.assessmentType || ''}`.trim(),
    }))
  }, [assessments])

  // Every row carries the coords it FILES under, not just the ones it was
  // saved with: resolveFiledLibrary repairs a subject stored under a raw
  // syllabus key and a missing term when the row is read. Doing it here, once,
  // keeps the folder tree, the search, the path printed on each card and the
  // Move dialog's starting point in agreement. Nothing is written back.
  const allRows = useMemo(
    () => [...indexedGenerations, ...assessmentRows].map((row) => {
      const filed = resolveFiledLibrary(row, librarySectionForGeneration(row))
      return filed && filed !== row.library ? { ...row, library: filed } : row
    }),
    [indexedGenerations, assessmentRows],
  )

  const tree = useMemo(() => bucketIntoTree(allRows), [allRows])

  const totalSaved = allRows.length

  // The newest documents of every type, for the list above the folders.
  const latest = useMemo(
    () => [...allRows].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)).slice(0, LATEST_COUNT),
    [allRows],
  )

  /* ── Search across the whole library ───────────────────────── */
  const debouncedQuery = useDebouncedValue(query, 200)
  const trimmedQuery = debouncedQuery.trim()
  const searchRows = useMemo(() => {
    if (!trimmedQuery) return []
    const inFolder = typeFilter ? allRows.filter((r) => libraryTypeForGeneration(r) === typeFilter) : allRows
    return searchLibrary(inFolder, trimmedQuery, {
      title: (r) => r.__title || titleForGeneration(r),
      about: (r) => [
        toolLabel(r.tool), librarySectionForGeneration(r)?.label, classSubjectLabel(r),
        r.inputs?.grade, r.inputs?.topic, r.inputs?.subtopic, r.output?.header?.className,
        r.output?.header?.topic, r.output?.header?.subtopic, r.meta?.topic, r.meta?.subtopic,
        r.library?.gradeForm, r.library?.subject, r.library?.term, r.library?.path,
      ],
      time: (r) => toMillis(r.createdAt),
    })
  }, [trimmedQuery, typeFilter, allRows])

  // Keep the settled search in the address (no new history entry), so coming
  // back from a document shows the same results.
  useEffect(() => {
    if (trimmedQuery === urlQuery.trim()) return
    lastUrlQuery.current = trimmedQuery
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (trimmedQuery) next.set('q', trimmedQuery)
      else next.delete('q')
      return next
    }, { replace: true })
  // Only a change in what was typed writes the address.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmedQuery])

  function clearSearch() {
    setQuery('')
    setTypeFilter('')
  }

  /* ── Resolve the current step into a body + heading ────────── */
  const crumbs = status === 'ready' ? buildCrumbs(sel) : []
  const section = sel.type ? LIBRARY_SECTION_BY_ID[sel.type] : null
  const palette = section ? paletteFor(section.id) : NEUTRAL_PALETTE

  let body = null
  let subtitle = ''

  if (status === 'loading') {
    body = <LoadingState />
  } else if (status === 'error') {
    body = <ErrorState message={errorMessage} onRetry={() => setReloadKey((k) => k + 1)} />
  } else if (trimmedQuery) {
    subtitle = `${searchRows.length} result${searchRows.length === 1 ? '' : 's'} for “${trimmedQuery}”`
    body = <SearchResults rows={searchRows} onClear={clearSearch} onMove={(row, sec) => setMoving({ row, section: sec })} />
  } else if (!sel.type) {
    subtitle = hasOlder
      ? `Your newest ${totalSaved} saved items across all studios`
      : `${totalSaved} saved item${totalSaved === 1 ? '' : 's'} across all studios`
    body = (
      <>
        {latest.length > 0 && <LatestDocuments items={latest} />}
        <SectionPicker tree={tree} onPick={(t) => setStep({ type: t })} />
      </>
    )
  } else if (!section) {
    body = <ErrorState message={`Unknown library section: ${sel.type}`} />
  } else {
    const step = currentStep(tree, sel, section)
    subtitle = [section.label, sel.syllabus, sel.grade, section.hasTerm && sel.term, sel.subject, section.hasAssessmentType && labelForAssessment(sel.syllabus, sel.grade, sel.assess)]
      .filter(Boolean).join(' · ')
    body = step ? (
      <FolderStep
        key={subtitle}
        options={step.options}
        branch={step.branch}
        palette={palette}
        onPick={(value) => setStep({ [step.key]: value })}
        emptyText={section.emptyHint || 'Nothing saved here yet.'}
      />
    ) : (
      <DocumentList
        items={readLeaf(tree, sel)}
        section={section}
        onMove={(row, sec) => setMoving({ row, section: sec })}
      />
    )
  }

  const showChrome = status === 'ready' && !trimmedQuery

  return (
    <Shell>
      <TopBar
        query={query}
        onQueryChange={setQuery}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen((v) => !v)}
        typeFilter={typeFilter}
        onTypeFilter={setTypeFilter}
      />
      <PageHeading
        subtitle={subtitle}
        crumbs={showChrome ? crumbs : null}
        onCrumb={backTo}
        section={showChrome ? section : null}
      />
      {status === 'ready' && interimSource && (
        <InterimNotice
          source={interimSource}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      )}
      {body}
      {status === 'ready' && !interimSource && hasOlder && (
        <OlderDocumentsNotice status={olderStatus} onLoad={loadOlder} />
      )}
      {moving && (
        <MoveToFolderDialog
          row={moving.row}
          section={moving.section}
          onCancel={() => setMoving(null)}
          onMove={handleMove}
        />
      )}
    </Shell>
  )
}

/* ── Layout chrome ─────────────────────────────────────────────── */

function Shell({ children }) {
  // Generous bottom padding so the last folder row clears the fixed
  // bottom navigation on phones/tablets (TeacherLayout adds pb-24 too).
  return (
    <div className="min-h-screen p-4 pb-10 sm:p-6 lg:p-8" style={{ background: COLORS.paper }}>
      <SeoHelmet title="Teacher library" noIndex />
      <div className="w-full">{children}</div>
    </div>
  )
}

function TopBar({ query, onQueryChange, filtersOpen, onToggleFilters, typeFilter, onTypeFilter }) {
  const filterActive = filtersOpen || Boolean(typeFilter)
  return (
    <div className="mb-5">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="relative flex-1 min-w-0">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: COLORS.faint }}>
            <Icon as={Search} size="sm" />
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search, for example: grade 5 fractions"
            aria-label="Search your library"
            className="w-full rounded-full outline-none transition-shadow focus:shadow-md"
            style={{
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              boxShadow: '0 2px 8px rgba(14,42,50,.04)',
              padding: '11px 44px 11px 42px',
              fontSize: 14,
              color: COLORS.ink,
            }}
          />
          <button
            type="button"
            onClick={onToggleFilters}
            aria-label="Filter by folder"
            aria-expanded={filtersOpen}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 grid place-items-center rounded-full cursor-pointer transition-colors"
            style={{
              width: 34,
              height: 34,
              border: 'none',
              background: filterActive ? 'var(--zt-accent-tint)' : 'transparent',
              color: filterActive ? COLORS.accentText : COLORS.inkSoft,
            }}
          >
            <Icon as={SlidersHorizontal} size="sm" />
          </button>
        </div>
        <CreateMenu />
      </div>
      {filtersOpen && (
        <div className="flex flex-wrap items-center gap-2 mt-3" role="group" aria-label="Filter search results by folder">
          <FilterChip label="All folders" active={!typeFilter} onClick={() => onTypeFilter('')} />
          {STUDIOS.map((studio) => (
            <FilterChip
              key={studio.id}
              label={studio.label}
              active={typeFilter === studio.id}
              onClick={() => onTypeFilter(typeFilter === studio.id ? '' : studio.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function FilterChip({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer transition-colors"
      style={active
        ? { background: COLORS.fill, border: `1px solid ${COLORS.fill}`, color: COLORS.onFill }
        : { background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.inkSoft }}
    >
      {label}
    </button>
  )
}

function CreateMenu() {
  const [open, setOpen] = useState(false)
  // Saved notes stay in the library, but the tool that made them is gone.
  const { filterEntries } = useStudioAvailability()
  const options = filterEntries(creatableStudios(), 'createRoute')
  // Escape closes it, and so does the phone's Back button.
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <div className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-full font-bold cursor-pointer transition-transform hover:-translate-y-0.5"
        style={{
          background: COLORS.accent,
          color: COLORS.onAccent,
          border: 'none',
          padding: '11px 16px',
          fontSize: 13.5,
          boxShadow: '0 6px 14px rgba(9,97,113,.28)',
        }}
      >
        <Icon as={Plus} size="sm" strokeWidth={2.5} />
        Create
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden />
          <div
            role="menu"
            className="absolute right-0 mt-2 z-40 rounded-2xl overflow-hidden"
            style={{
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              boxShadow: '0 16px 40px rgba(14,42,50,.16)',
              minWidth: 232,
              padding: 6,
            }}
          >
            {options.map((s) => {
              const SectionIcon = iconFor(s.id)
              const pal = paletteFor(s.id)
              return (
                <Link
                  key={s.id}
                  role="menuitem"
                  to={s.createRoute}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 no-underline transition-colors hover:bg-stone-50"
                  style={{ color: COLORS.ink }}
                >
                  <span
                    className="grid place-items-center flex-shrink-0"
                    style={{ width: 32, height: 32, borderRadius: 10, background: pal.to, color: COLORS.onPastel }}
                  >
                    <Icon as={SectionIcon} size="sm" />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>New {singularLabel(s.label)}</span>
                </Link>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

function PageHeading({ subtitle, crumbs, onCrumb, section }) {
  const { isRouteAvailable } = useStudioAvailability()
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            to="/teacher"
            className="inline-flex items-center gap-1.5 mb-3 no-underline font-bold rounded-full transition-colors"
            style={{
              border: `1px solid ${COLORS.border}`,
              color: COLORS.ink,
              background: COLORS.card,
              boxShadow: '0 2px 6px rgba(14,42,50,.04)',
              padding: '7px 14px',
              fontSize: 13,
            }}
          >
            ← Home
          </Link>
          <h1 style={{ fontFamily: 'var(--zx-font-title)', fontWeight: 800, fontSize: 32, color: COLORS.ink, margin: 0, letterSpacing: '-.3px' }}>
            Library
          </h1>
          {subtitle && (
            <p style={{ fontSize: 13, color: COLORS.inkSoft, margin: '4px 0 0' }}>
              {subtitle}
            </p>
          )}
        </div>
        {section?.createTo && isRouteAvailable(section.createTo) && (
          <Link
            to={section.createTo}
            className="inline-flex items-center gap-1.5 rounded-full font-bold no-underline transition-transform hover:-translate-y-0.5"
            style={{
              background: COLORS.accent,
              color: COLORS.onAccent,
              padding: '10px 16px',
              fontSize: 13,
              boxShadow: '0 6px 14px rgba(9,97,113,.28)',
            }}
          >
            + New {singularLabel(section.label)}
          </Link>
        )}
      </div>
      {crumbs && crumbs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button
            type="button"
            onClick={() => onCrumb && onCrumb('type')}
            className="text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer transition-colors"
            style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.inkSoft }}
          >
            Library
          </button>
          {crumbs.map((c) => (
            <span key={c.level} className="flex items-center gap-2">
              <span style={{ color: COLORS.faint, fontSize: 12 }}>›</span>
              <button
                type="button"
                onClick={() => onCrumb && onCrumb(c.level)}
                className="text-xs font-bold rounded-full px-3 py-1.5 cursor-pointer transition-colors"
                style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.ink }}
              >
                {c.label}
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/* ── Latest documents ──────────────────────────────────────────── */

const LATEST_COUNT = 10
const LATEST_ON_PHONE = 5

function LatestDocuments({ items }) {
  const [all, setAll] = useState(false)
  const titles = numberedTitles(items, (item) => item.__title || titleForGeneration(item))
  return (
    <section aria-labelledby="library-latest" className="mb-7">
      <h2 id="library-latest" style={{ fontSize: 16, fontWeight: 800, color: COLORS.ink, margin: '0 0 8px' }}>
        Latest documents
      </h2>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 list-none m-0 p-0">
        {items.map((item, i) => {
          const meta = [toolLabel(item.tool), cardMetaLine(item)].filter(Boolean).join(' · ')
          return (
            <li key={item.id} className={!all && i >= LATEST_ON_PHONE ? 'hidden md:block' : ''}>
              <Link
                to={item.__linkTo || `/teacher/library/${item.id}`}
                className="flex min-h-[52px] items-center gap-3 rounded-xl px-3 py-2 no-underline"
                style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.ink }}
              >
                <span
                  className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-full"
                  style={{ background: paletteFor(libraryTypeForGeneration(item)).to, color: COLORS.onPastel }}
                >
                  <Icon as={TOOL_ICON[item.tool] || iconFor(libraryTypeForGeneration(item))} size="sm" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{titles.get(item.id)}</span>
                  <span className="block truncate" style={{ fontSize: 12, color: COLORS.inkSoft }}>{meta}</span>
                </span>
                <Icon as={ChevronRight} size="sm" style={{ color: COLORS.faint, flexShrink: 0 }} />
              </Link>
            </li>
          )
        })}
      </ul>
      {items.length > LATEST_ON_PHONE && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="md:hidden min-h-[44px] px-1 text-sm font-bold underline"
          style={{ color: COLORS.ink, background: 'none', border: 'none' }}
        >
          {all ? 'Show fewer' : `Show ${items.length - LATEST_ON_PHONE} more`}
        </button>
      )}
    </section>
  )
}

/* ── Step pickers ──────────────────────────────────────────────── */

function SectionPicker({ tree, onPick }) {
  // One card per registry entry — no parallel list. A studio added to STUDIOS
  // appears here with its label, icon, tint and count, and nothing in this file
  // has to know it exists.
  return (
    <div className={FOLDER_GRID_CLASS}>
      {STUDIOS.map((s) => {
        const branch = tree[s.id] || {}
        const count = countLeaves(branch)
        return (
          <FolderCard
            key={s.id}
            icon={iconFor(s.id)}
            palette={paletteFor(s.id)}
            title={s.label}
            subtitle={`${count} saved ${count === 1 ? 'item' : 'items'}`}
            onClick={() => onPick(s.id)}
          />
        )
      })}
    </div>
  )
}

/**
 * One folder step: the folders that hold something, then (behind a button) the
 * empty ones. `key` it by the step's place so the button starts again.
 */
function FolderStep({ options, branch, palette, onPick, emptyText }) {
  const [showAll, setShowAll] = useState(false)
  const folders = options.map((o) => ({ ...o, count: countLeaves(branch[o.value]) }))
  const extras = extraKeys(branch, options.map((o) => o.value))
  const empty = folders.filter((f) => f.count === 0).length
  const shown = showAll ? folders : folders.filter((f) => f.count > 0)
  return (
    <>
      {shown.length + extras.length === 0
        ? <EmptyHint text={emptyText} />
        : (
          <div className={FOLDER_GRID_CLASS}>
            {shown.map((f) => (
              <FolderCard
                key={f.value}
                icon={f.icon}
                palette={palette}
                title={f.label}
                subtitle={f.count > 0 ? `${f.count} item${f.count === 1 ? '' : 's'}` : 'Empty'}
                onClick={() => onPick(f.value)}
              />
            ))}
            {extras.map((k) => (
              <OrphanFolder key={k} label={k} count={countLeaves(branch[k])} onClick={() => onPick(k)} />
            ))}
          </div>
        )}
      {empty > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-4 min-h-[44px] rounded-full px-4 text-sm font-bold"
          style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.ink }}
        >
          {showAll ? 'Hide empty folders' : 'Show all folders'}
        </button>
      )}
    </>
  )
}

/* ── Documents (leaf) ──────────────────────────────────────────── */

function DocumentList({ items, section, onMove }) {
  if (!items || items.length === 0) {
    return <EmptyHint text={section.emptyHint} />
  }
  const titles = numberedTitles(items, (item) => item.__title || titleForGeneration(item))
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
      {items.map((item) => (
        <DocumentCard key={item.id} item={item} section={section} onMove={onMove} displayTitle={titles.get(item.id)} />
      ))}
    </div>
  )
}

function DocumentCard({ item, section, onMove, displayTitle }) {
  const title = displayTitle || item.__title || titleForGeneration(item)
  const metaLine = cardMetaLine(item)
  const linkTo = item.__linkTo || `/teacher/library/${item.id}`
  const itemIcon = TOOL_ICON[item.tool] || iconFor(section.id) || DocumentTextIcon
  const pal = paletteFor(section.id)
  return (
    // The lift-on-hover sits on the wrapper rather than the link so the Move
    // button rides with the card instead of staying behind as it moves.
    <div className="relative transition-transform hover:-translate-y-0.5">
    <Link
      to={linkTo}
      className="block no-underline rounded-2xl p-4"
      style={{
        background: COLORS.card,
        border: `1px solid ${COLORS.border}`,
        boxShadow: '0 4px 12px rgba(14,42,50,.05)',
        minHeight: 140,
        color: COLORS.ink,
      }}
    >
      <div
        className="grid place-items-center"
        style={{ width: 40, height: 40, borderRadius: 999, background: pal.to, marginBottom: 10, flexShrink: 0 }}
      >
        <Icon as={itemIcon} size="md" />
      </div>
      <p style={{ fontFamily: 'var(--zx-font-title)', fontWeight: 800, fontSize: 15, color: COLORS.ink, margin: '0 0 4px', lineHeight: 1.25 }} className="line-clamp-2">
        {title}
      </p>
      {metaLine && (
        <p style={{ fontSize: 12, color: COLORS.inkSoft, margin: '0 0 4px', fontWeight: 600 }}>
          {metaLine}
        </p>
      )}
      <p style={{ fontSize: 11, color: COLORS.faint, margin: 0 }}>
        {item.library?.path || ''}
      </p>
    </Link>
    {/* A SIBLING of the link, never a child: a button inside an anchor is
        invalid and leaves keyboard and screen-reader users unable to reach
        one of the two actions. */}
    {onMove && (
      <button
        type="button"
        onClick={() => onMove(item, section)}
        aria-label={`Move ${title} to a different folder`}
        title="Move to folder"
        className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full transition-colors"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.inkSoft }}
      >
        <Icon as={FolderOpen} size="sm" />
      </button>
    )}
    </div>
  )
}

/* ── Search results ────────────────────────────────────────────── */

function SearchResults({ rows, onMove, onClear }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="text-center">
        <EmptyHint text="Nothing you saved has all of those words. Try fewer words." />
        <button
          type="button"
          onClick={onClear}
          className="mt-4 min-h-[44px] rounded-full px-5 text-sm font-bold"
          style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, color: COLORS.ink }}
        >
          Clear search
        </button>
      </div>
    )
  }
  const titles = numberedTitles(rows, (item) => item.__title || titleForGeneration(item))
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
      {rows.map((item) => {
        const section = librarySectionForGeneration(item) || LIBRARY_SECTION_BY_ID[LIBRARY_TYPES.NOTES]
        return <DocumentCard key={item.id} item={item} section={section} onMove={onMove} displayTitle={titles.get(item.id)} />
      })}
    </div>
  )
}

/* ── Folder card ───────────────────────────────────────────────── */
// Windows-style folder: a small tab pokes above the top-left corner of
// a soft gradient body. The whole thing lifts slightly on hover.
//
// The palette hexes are handed to CSS as `--folder-tint-*` custom properties
// and everything paints from the derived `--folder-*` set (see the
// `.zx-folder-card` rules in index.css): light themes pass the tints through
// unchanged, Night derives a dark-appropriate wash of the same hue and swaps
// the on-pastel ink for theme ink. The JSX carries no theme knowledge.

function FolderCard({ icon, palette, title, subtitle, onClick }) {
  const IconComponent = icon
  return (
    <button
      type="button"
      onClick={onClick}
      className="zx-folder-card relative block w-full text-left cursor-pointer transition-transform hover:-translate-y-0.5"
      style={{
        '--folder-tint-from': palette.from,
        '--folder-tint-to': palette.to,
        '--folder-tint-border': palette.border,
        '--folder-tint-tab': palette.tab,
        background: 'transparent',
        border: 'none',
        padding: '10px 0 0',
        margin: 0,
      }}
    >
      {/* Folder tab */}
      <span
        aria-hidden
        className="absolute"
        style={{
          top: 0,
          left: 16,
          width: 64,
          height: 24,
          borderRadius: '10px 10px 0 0',
          background: 'var(--folder-tab)',
          border: '1px solid var(--folder-border)',
          borderBottom: 'none',
        }}
      />
      {/* Folder body */}
      <span
        className="relative flex items-start justify-between gap-2"
        style={{
          background: 'linear-gradient(140deg, var(--folder-from) 0%, var(--folder-to) 100%)',
          border: '1px solid var(--folder-border)',
          borderRadius: 16,
          boxShadow: '0 5px 14px rgba(14,42,50,.06)',
          padding: '16px 14px 12px',
          minHeight: 118,
        }}
      >
        <span className="flex flex-col min-w-0 flex-1 self-stretch">
          <span
            className="line-clamp-2"
            style={{ fontFamily: 'var(--zx-font-title)', fontWeight: 800, fontSize: 'clamp(15px, 2.2vw, 17px)', color: 'var(--folder-ink)', lineHeight: 1.2 }}
          >
            {title}
          </span>
          <span style={{ fontSize: 12, color: 'var(--folder-ink-soft)', fontWeight: 600, marginTop: 4 }}>
            {subtitle}
          </span>
          <span
            className="inline-flex items-center gap-1"
            style={{ fontSize: 11.5, color: 'var(--folder-ink-faint)', fontWeight: 700, marginTop: 'auto', paddingTop: 10 }}
          >
            Open <Icon as={ArrowRight} size={12} />
          </span>
        </span>
        {/* On a phone it sits below the words, or a long name is cut. */}
        <span
          className="absolute bottom-2 right-3 grid place-items-center flex-shrink-0 rounded-full sm:static"
          style={{
            width: 38,
            height: 38,
            background: 'var(--folder-chip)',
            border: '1px solid var(--folder-border)',
            color: 'var(--folder-ink)',
          }}
        >
          <Icon as={IconComponent} size="sm" />
        </span>
      </span>
    </button>
  )
}

// Folder for a key that exists in the saved data but isn't in the
// static taxonomy (e.g. "Unsorted", a legacy subject, or an inactive
// grade). Without this the item is counted at the parent but unreachable.
function OrphanFolder({ label, count, onClick }) {
  return (
    <FolderCard
      icon={FolderOpen}
      palette={NEUTRAL_PALETTE}
      title={label}
      subtitle={count > 0 ? `${count} item${count === 1 ? '' : 's'}` : 'Empty'}
      onClick={onClick}
    />
  )
}

/* ── States ────────────────────────────────────────────────────── */

function EmptyHint({ text }) {
  return (
    <div className="rounded-2xl border border-dashed py-10 px-4 text-center" style={{ background: COLORS.card, borderColor: COLORS.border }}>
      <p style={{ fontSize: 13, color: COLORS.faint, margin: 0 }}>{text}</p>
    </div>
  )
}

// After this long, the loading state says why it is still loading, so a slow
// connection doesn't read as a broken page.
const LIBRARY_SLOW_MS = 4000

function LoadingState() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), LIBRARY_SLOW_MS)
    return () => clearTimeout(t)
  }, [])
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <div className="mb-5 flex items-center gap-2.5" style={{ color: COLORS.ink }}>
        <span style={{ color: COLORS.accentText, display: 'inline-flex' }}>
          <Icon as={Loader2} size="md" className="animate-spin" />
        </span>
        <span style={{ fontSize: 15, fontWeight: 700 }}>Loading your library…</span>
      </div>
      {slow && (
        <p style={{ fontSize: 13, color: COLORS.inkSoft, margin: '-8px 0 16px' }}>
          This is taking longer than usual, probably a slow connection. Your documents are safe.
        </p>
      )}
      {/* Placeholder folders in the shape of the real grid, so the page
          has a clear outline instead of reading as empty. */}
      <div className={FOLDER_GRID_CLASS} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="rounded-2xl animate-pulse"
            style={{ height: 112, background: COLORS.card, border: `1px solid ${COLORS.border}` }}
          />
        ))}
      </div>
    </div>
  )
}

/** The list stops at the newest documents: say so, and offer the rest. */
function OlderDocumentsNotice({ status, onLoad }) {
  const loading = status === 'loading'
  return (
    <div
      role="status"
      className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3"
      style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, fontSize: 13, color: COLORS.inkSoft }}
    >
      <span>
        {status === 'error'
          ? 'Could not load your older documents. Check your connection and try again.'
          : 'Only your newest documents are listed. Older ones are not in the folders or search yet.'}
      </span>
      <button
        type="button"
        onClick={onLoad}
        disabled={loading}
        className="font-bold underline-offset-2 hover:underline"
        style={{ color: COLORS.ink }}
      >
        {loading ? 'Loading…' : 'Load older documents'}
      </button>
    </div>
  )
}

/** One line above the grid while the page shows the copy saved on this device. */
function InterimNotice({ source, onRetry }) {
  if (source === 'offline') {
    return (
      <div
        role="status"
        className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-2.5"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, fontSize: 13, color: COLORS.inkSoft }}
      >
        <span>Showing the copy saved on this device. Newer items may be missing because we couldn't reach ZedExams.</span>
        <button
          type="button"
          onClick={onRetry}
          className="font-bold underline-offset-2 hover:underline"
          style={{ color: COLORS.ink }}
        >
          Try again
        </button>
      </div>
    )
  }
  return (
    <p role="status" aria-live="polite" className="mb-4 flex items-center gap-2" style={{ fontSize: 13, color: COLORS.inkSoft, margin: '0 0 16px' }}>
      <span style={{ color: COLORS.accentText, display: 'inline-flex' }}>
        <Icon as={Loader2} size="sm" className="animate-spin" />
      </span>
      Checking for new items…
    </p>
  )
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="rounded-2xl border border-dashed p-12 text-center" style={{ background: COLORS.card, borderColor: COLORS.border }}>
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full" style={{ background: '#fee2e2', color: '#b91c1c' }}>
        <Icon as={AlertTriangle} size="lg" />
      </div>
      <p style={{ fontFamily: 'var(--zx-font-title)', fontWeight: 800, fontSize: 16, color: COLORS.ink, marginBottom: 6 }}>
        Could not load your library
      </p>
      <p style={{ fontSize: 13, color: COLORS.faint, margin: 0 }}>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          style={{ marginTop: 12, fontSize: 13, color: COLORS.ink, background: 'none', border: `1px solid ${COLORS.border}`, borderRadius: 6, padding: '4px 12px', cursor: 'pointer' }}
        >
          Try again
        </button>
      )}
    </div>
  )
}

/* ── Tree utilities ────────────────────────────────────────────── */

// Keys present in a tree branch that the static taxonomy doesn't offer.
// These hold real items (e.g. "Unsorted", or a subject/grade that no
// longer matches the config) and must still be navigable, otherwise the
// parent count includes rows that no child tile can reach.
function extraKeys(branch, knownValues) {
  if (!branch || typeof branch !== 'object') return []
  const known = new Set(knownValues)
  return Object.keys(branch)
    .filter((k) => !known.has(k) && countLeaves(branch[k]) > 0)
    .sort((a, b) => {
      if (a === 'Unsorted') return 1
      if (b === 'Unsorted') return -1
      return a.localeCompare(b)
    })
}

// The folder step the selection stops at — its key, its folders and what is
// under them — or null once every step is chosen.
function currentStep(tree, sel, section) {
  const { syllabus, grade } = sel
  let branch = tree[section.id] || {}
  if (!syllabus) {
    return { key: 'syllabus', branch, options: SYLLABUS_OPTIONS.map((o) => ({ ...o, icon: SYLLABUS_ICON[o.value] || BookOpen })) }
  }
  branch = branch[syllabus] || {}
  if (!grade) {
    return { key: 'grade', branch, options: getActiveGradeForms(syllabus).map((g) => ({ ...g, icon: gradeFormIcon(g.value) })) }
  }
  branch = branch[grade] || {}
  if (section.hasTerm) {
    if (!sel.term) return { key: 'term', branch, options: TERMS.map((t) => ({ ...t, icon: TERM_ICON[t.value] || CalendarDays })) }
    branch = branch[sel.term] || {}
  }
  if (!sel.subject) {
    return { key: 'subject', branch, options: getSubjectsForGradeForm(syllabus, grade).map((v) => ({ value: v, label: v, icon: subjectIcon(v) })) }
  }
  branch = branch[sel.subject] || {}
  if (section.hasAssessmentType && !sel.assess) {
    return { key: 'assess', branch, options: getAssessmentTypesForGradeForm(syllabus, grade).map((t) => ({ ...t, icon: ASSESSMENT_ICON[t.value] || ClipboardList })) }
  }
  return null
}

function readLeaf(tree, sel) {
  const section = LIBRARY_SECTION_BY_ID[sel.type]
  if (!section) return []
  let cursor = tree[sel.type]
  if (!cursor) return []
  cursor = cursor[sel.syllabus]; if (!cursor) return []
  cursor = cursor[sel.grade];    if (!cursor) return []
  if (section.hasTerm) {
    cursor = cursor[sel.term];   if (!cursor) return []
  }
  cursor = cursor[sel.subject];  if (!cursor) return []
  if (section.hasAssessmentType) {
    cursor = cursor[sel.assess]; if (!cursor) return []
  }
  return Array.isArray(cursor) ? cursor : []
}

function buildCrumbs(sel) {
  const out = []
  if (sel.type) {
    const s = LIBRARY_SECTION_BY_ID[sel.type]
    out.push({ level: 'syllabus', label: s?.label || sel.type })
  }
  if (sel.syllabus) out.push({ level: 'grade',  label: sel.syllabus })
  if (sel.grade)    out.push({ level: 'term',   label: sel.grade })
  if (sel.term)     out.push({ level: 'subject', label: sel.term })
  if (sel.subject)  out.push({ level: 'assess',  label: sel.subject })
  return out
}

function labelForAssessment(syllabus, gradeForm, value) {
  if (!value) return ''
  const found = getAssessmentTypesForGradeForm(syllabus, gradeForm).find((t) => t.value === value)
  return found?.label || value
}
