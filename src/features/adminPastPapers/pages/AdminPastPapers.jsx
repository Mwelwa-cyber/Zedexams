/**
 * /admin/papers — admin list of every past paper across statuses
 * (draft / published / archived). Admin-only per Firestore rules.
 *
 * One search box and three filters, all kept in the address (`?q=&status=…`,
 * replaced, never pushed), so opening a paper and coming back finds the same
 * list. What they mean is in `lib/papersListCore.js`.
 */

import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  PAPER_STATUSES,
  listAllPapersForAdmin,
  updatePaper,
} from '../../../utils/pastPapers'
import {
  QUIZ_PENDING_COPY,
  QUIZ_STATUSES,
} from '../../../utils/pastPaperQuizStatus'
import { resolveExamSpec } from '../../../utils/paperExamSpec'
import {
  SOURCE_CONFIDENCE,
  isOfficialSource,
  listPaperSources,
  paperNumberLabel,
  paperSourceLabel,
} from '../../../config/paperSources'
import { PaperSourceBadge } from '../../../features/papers'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import ShowMore from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { filterPapers, hasFile, hasNoSource, needsQuiz, needsSource, subjectName } from '../lib/papersListCore'
import { offlineMessage } from '../lib/plainError'
import { paperIdsWithQuiz } from '../services/paperQuizLinks'
import PaperOpenCheck from '../components/PaperOpenCheck'
import PaperCoverMaker from '../components/PaperCoverMaker'

const STATUS_LABEL = {
  [PAPER_STATUSES.DRAFT]:     { label: 'Draft',     cls: 'bg-amber-100 text-amber-800' },
  [PAPER_STATUSES.PUBLISHED]: { label: 'Published', cls: 'bg-emerald-100 text-emerald-800' },
  [PAPER_STATUSES.ARCHIVED]:  { label: 'Archived',  cls: 'bg-slate-200 text-slate-700' },
}

function formatDate(ts) {
  if (!ts) return '—'
  const d = ts?.toDate?.() ?? new Date(ts)
  if (Number.isNaN(d?.getTime?.())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

// The most papers one read brings, newest change first.
const LIST_LIMIT = 500
const PAGE_SIZE = 50
const MAX_BULK = 10

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Three filters and not one: a paper has a publish status AND a quiz status
// AND a source, and "published with no quiz" is the list people work through.
// `hint` is a count of everything loaded, not of what the other filters keep:
// it is the size of a job, and must not change because a chip was pressed.
const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  ...Object.entries(STATUS_LABEL).map(([id, meta]) => ({ id, label: meta.label })),
]
const QUIZ_FILTERS = [
  { id: 'all', label: 'All' },
  { id: QUIZ_STATUSES.PENDING, label: QUIZ_PENDING_COPY.adminBadge },
  { id: QUIZ_STATUSES.ATTACHED, label: 'Has a quiz' },
]
const SOURCE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unknown', label: 'No source' },
  { id: 'official', label: 'ECZ' },
  { id: 'mock', label: 'Mocks' },
]

/** One filter: a name and its chips. */
function FilterRow({ name, options, value, counts = {}, onPick }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={name}>
      <span className="text-[11px] font-black theme-text-muted uppercase tracking-widest mr-1 min-w-[3.5rem]">{name}</span>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={value === opt.id}
          onClick={() => onPick(opt.id)}
          className={`rounded-full border-2 px-3 min-h-[36px] text-xs font-bold transition-colors ${
            value === opt.id
              ? 'theme-accent-fill theme-on-accent border-transparent'
              : 'theme-border theme-text-muted hover:theme-text'
          }`}
        >
          {opt.label}
          {counts[opt.id] > 0 && ` (${counts[opt.id]})`}
        </button>
      ))}
    </div>
  )
}

/** Why a paper could not be turned into a quiz, without the technical half. */
function convertProblem(err) {
  const message = String(err?.message || '')
  if (/no questions/.test(message)) {
    return 'No questions were found in the PDF. If it is a scan, press Add quiz and use “Import with AI” instead.'
  }
  if (/HTTP|parse|fetch|network/i.test(message) || err?.code || !message) return 'The PDF could not be read.'
  return message
}

/**
 * May this paper be bulk-converted? Only one with a PDF and no quiz, linked or
 * still being written, or every press would convert the same papers again.
 */
function canBulkConvert(paper, withQuiz) {
  return Boolean(paper?.pdfPath) && !paper.quizId && !paper.pendingQuizId && !withQuiz.has(paper.id)
}

export default function AdminPastPapers() {
  const [papers, setPapers] = useState([])
  const [loading, setLoading] = useState(true)
  // A list that could not be read is not a list with nothing in it.
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  const [params, setParams] = useSearchParams()
  // The box holds its own words: an input drawn straight from the address drops
  // letters on a slow phone. The address follows, for coming back.
  const [search, setSearch] = useState(() => params.get('q') || '')
  const filters = {
    q: search,
    status: params.get('status') || 'all',
    quiz: params.get('quiz') || 'all',
    source: params.get('source') || 'all',
  }
  const filtering = Boolean(filters.q) || [filters.status, filters.quiz, filters.source].some((f) => f !== 'all')
  const showing = Math.max(PAGE_SIZE, Number(params.get('show')) || 0)
  function setParam(key, value) {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (!value || value === 'all') next.delete(key)
      else next.set(key, String(value))
      // A new search starts from the top of its own list.
      if (key !== 'show') next.delete('show')
      return next
    }, { replace: true })
  }
  /** Drops the search and every filter, except the one asked for. */
  function clearFilters(keep = {}) {
    setSearch('')
    setParams(keep, { replace: true })
  }
  const toast = useToast()
  // Per-row inline source selector — the labelling queue's whole workflow:
  // choose a source on the row, save, move to the next. `labelling` holds the
  // id of the row currently writing so only one spinner shows at a time.
  const [labelling, setLabelling] = useState(null)
  // Per-row "Convert to quiz draft" state. converting holds the
  // current paper id so only one row spins at a time; `progress` is the step
  // that row, or the bulk button, is on.
  const [converting, setConverting] = useState(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  // Papers a quiz was already made from. The paper itself does not say so
  // (see paperQuizLinks), so it is read from the quizzes and added to here.
  const [withQuiz, setWithQuiz] = useState(() => new Set())
  const markConverted = (ids) => setWithQuiz((prev) => new Set([...prev, ...ids]))
  const [progress, setProgress] = useState('')
  // Papers the last bulk run could not convert. Stays until the next one.
  const [bulkFailures, setBulkFailures] = useState([])
  const { currentUser } = useAuth()
  const { createQuiz, saveQuestions } = useFirestore()
  const navigate = useNavigate()

  /** The converter brings the whole PDF reader, so it loads only when it is used. */
  async function convertPaper(paper, onProgress) {
    const { convertPaperToQuizDraft } = await import('../../../utils/paperToQuizConverter')
    return convertPaperToQuizDraft({ paper, uid: currentUser?.uid, createQuiz, saveQuestions, onProgress })
  }

  async function handleConvert(paper) {
    if (converting || bulkBusy) return
    if (offlineMessage()) { toast.error(offlineMessage()); return }
    setConverting(paper.id)
    setProgress('Starting…')
    try {
      const result = await convertPaper(paper, ({ step }) => setProgress(step))
      markConverted([paper.id])
      toast.success(`Draft quiz made with ${plural(result.questionCount, 'question')}. Check the answers before you publish it.`, { duration: 7000 })
      navigate(`/admin/quizzes/${result.quizId}/edit`)
    } catch (err) {
      console.error('[AdminPastPapers] convert failed', err)
      toast.error(`No quiz was made from ${paper.title || 'this paper'}. ${convertProblem(err)}`, { duration: 10000 })
    } finally {
      setConverting(null)
      setProgress('')
    }
  }

  // Bulk variant — converts up to MAX_BULK papers from the current filter
  // that have a PDF and no quiz yet (canBulkConvert), so a runaway press can't
  // chew through the whole archive (press again for the next batch).
  async function handleBulkConvert() {
    if (converting || bulkBusy) return
    if (offlineMessage()) { toast.error(offlineMessage()); return }
    setBulkBusy(true)
    setBulkFailures([])
    setProgress('Checking…')
    // Asked again at the press: a quiz may have been made in another tab, and
    // converting without knowing is how the same papers were converted twice.
    let known
    try {
      const candidates = filtered.filter((p) => canBulkConvert(p, withQuiz))
      known = new Set([...withQuiz, ...await paperIdsWithQuiz(candidates.map((p) => p.id))])
    } catch (err) {
      console.error('[AdminPastPapers] quiz check failed', err)
      setBulkBusy(false)
      toast.error('We could not check which papers already have a quiz, so nothing was made. Check your connection and try again.')
      return
    }
    setWithQuiz(known)
    const eligible = filtered.filter((p) => canBulkConvert(p, known)).slice(0, MAX_BULK)
    if (eligible.length === 0) {
      setBulkBusy(false)
      toast.info('Every paper with a PDF in this list already has a quiz.')
      return
    }
    const failed = []
    let saved = 0
    for (let i = 0; i < eligible.length; i++) {
      const p = eligible[i]
      setProgress(`Making quiz ${i + 1} of ${eligible.length}…`)
      try {
        await convertPaper(p, () => { /* the count is the progress in bulk mode */ })
        markConverted([p.id])
        saved += 1
      } catch (err) {
        console.error('[AdminPastPapers] convert failed', p.id, err)
        failed.push({ id: p.id, title: p.title || 'A paper with no name', problem: convertProblem(err) })
      }
    }
    setBulkBusy(false)
    setBulkFailures(failed)
    if (saved) toast.success(`${saved === 1 ? '1 draft quiz' : `${saved} draft quizzes`} made. Check the answers before you publish them.`, { duration: 7000 })
    if (!failed.length) navigate('/admin/content')
  }

  /**
   * Label one paper from its row.
   *
   * Writes `sourceConfidence: 'explicit'` alongside the source, because a
   * human chose it — that is the difference between this and what the
   * migration could write. `updatePaper` re-derives `isOfficial`, `paperKey` and `title`, so
   * this row hands over one field and the pipeline does the rest.
   */
  async function handleLabel(paper, source) {
    if (!source || labelling) return
    if (offlineMessage()) { toast.error(offlineMessage()); return }
    setLabelling(paper.id)
    try {
      await updatePaper(paper.id, {
        grade: paper.grade,
        subject: paper.subject,
        year: paper.year,
        paperNumber: paper.paperNumber ?? null,
        source,
        sourceConfidence: SOURCE_CONFIDENCE.EXPLICIT,
      })
      // Patch the row in place rather than refetching the whole list: the
      // point of this queue is working straight down it, and a reload would
      // move every row the operator is aiming at.
      setPapers((rows) => rows.map((r) => (r.id === paper.id
        ? { ...r, source, isOfficial: isOfficialSource(source), sourceConfidence: SOURCE_CONFIDENCE.EXPLICIT }
        : r)))
      toast.success(`Saved. ${paper.title || 'This paper'} now says ${paperSourceLabel(source)}.`)
    } catch (err) {
      console.error('[AdminPastPapers] labelling failed', err)
      toast.error(`The source for ${paper.title || 'this paper'} was not saved. Check your connection and choose it again.`)
    } finally {
      setLabelling(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadFailed(false)
    async function loadList() {
      let rows = []
      try {
        rows = await listAllPapersForAdmin({ limit: LIST_LIMIT })
        // With no connection the answer comes from this device, which may hold
        // nothing. That is "could not look", not "no papers".
        if (!rows.length && offlineMessage()) throw new Error('offline')
        if (!cancelled) setPapers(rows)
      } catch (err) {
        console.warn('[AdminPastPapers] list failed', err)
        if (!cancelled) setLoadFailed(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
      const candidates = rows.filter((p) => canBulkConvert(p, new Set()))
      if (cancelled || !candidates.length) return
      try {
        // Only makes the button's number right; the press checks again.
        const ids = await paperIdsWithQuiz(candidates.map((p) => p.id))
        if (!cancelled) markConverted(ids)
      } catch (err) {
        console.warn('[AdminPastPapers] quiz check failed', err)
      }
    }
    loadList()
    return () => { cancelled = true }
  }, [loadTry])

  const filtered = filterPapers(papers, filters)
  const shown = filtered.slice(0, showing)

  const convertibleCount = filtered.filter((p) => canBulkConvert(p, withQuiz)).length
  const noSourceCount = papers.filter(needsSource).length
  const pendingQuizCount = papers.filter(needsQuiz).length

  return (
    <div className="space-y-5">
      <SeoHelmet title="Past papers" path="/admin/papers" noIndex />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black theme-text-muted uppercase tracking-widest">Content</p>
          <h1 className="theme-text font-display font-black text-2xl sm:text-3xl">
            Past papers
            {pendingQuizCount > 0 && (
              <span className="ml-2 align-middle text-sm font-bold text-amber-700">
                ({pendingQuizCount} without a quiz)
              </span>
            )}
          </h1>
          <p className="theme-text-muted text-sm mt-1">
            Every paper uploaded here: live, draft and archived.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Bulk convert — only shows when there's at least one filtered
              paper with a PDF and no quiz yet. Caps internally at 10
              per click. */}
          {(convertibleCount > 0 || bulkBusy) && (
            <button
              type="button"
              onClick={handleBulkConvert}
              disabled={bulkBusy || converting !== null}
              className="rounded-full bg-violet-600 px-3 py-2 text-xs font-black text-white hover:bg-violet-700 disabled:opacity-50"
              title="Makes a draft quiz from each paper in this list that has a PDF and no quiz yet, up to 10 at a time"
            >
              {bulkBusy
                ? (progress || 'Working…')
                : `✨ Make draft quizzes (${Math.min(convertibleCount, MAX_BULK)})`}
            </button>
          )}
          <Link
            to="/admin/quizzes/new?mode=import"
            className="rounded-full border-2 theme-border theme-text px-3 py-2 text-xs font-black hover:opacity-80"
            title="Make a quiz from a PDF or Word file"
          >
            Quiz from a file
          </Link>
          <Link
            to="/admin/papers/new"
            className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 text-sm font-black hover:opacity-90"
          >
            + New paper
          </Link>
        </div>
      </div>

      {bulkFailures.length > 0 && (
        <div role="alert" className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <p className="font-black">{plural(bulkFailures.length, 'paper')} could not be made into a quiz</p>
          <ul className="mt-1 space-y-0.5">
            {bulkFailures.map((f) => <li key={f.id}>{f.title}: {f.problem}</li>)}
          </ul>
        </div>
      )}

      {noSourceCount > 0 && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-black">
            {plural(noSourceCount, 'live paper')} {noSourceCount === 1 ? 'does' : 'do'} not say where {noSourceCount === 1 ? 'it comes' : 'they come'} from
          </p>
          <p className="mt-1 text-xs">
            Learners cannot tell if these are ECZ papers or mocks. Choose a source for each.
          </p>
          {filters.source !== 'unknown' && (
            <button
              type="button"
              onClick={() => clearFilters({ source: 'unknown' })}
              className="mt-2 rounded-full border-2 border-amber-400 px-3 min-h-[36px] text-xs font-black text-amber-900 hover:bg-amber-100"
            >
              Show only these
            </button>
          )}
        </div>
      )}

      {!loadFailed && (
        <div className="space-y-2.5">
          <input
            type="search"
            value={filters.q}
            onChange={(e) => { setSearch(e.target.value); setParam('q', e.target.value) }}
            placeholder="Search by subject, year or source"
            aria-label="Search papers"
            className="w-full sm:max-w-md rounded-xl border-2 theme-border theme-input px-3 min-h-[44px] text-base sm:text-sm focus:outline-none"
          />
          <FilterRow name="Status" options={STATUS_FILTERS} value={filters.status} onPick={(v) => setParam('status', v)} />
          <FilterRow
            name="Source"
            options={SOURCE_FILTERS}
            value={filters.source}
            counts={{ unknown: noSourceCount }}
            onPick={(v) => setParam('source', v)}
          />
          <FilterRow
            name="Quiz"
            options={QUIZ_FILTERS}
            value={filters.quiz}
            counts={{ [QUIZ_STATUSES.PENDING]: pendingQuizCount }}
            onPick={(v) => setParam('quiz', v)}
          />
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-radius-md" />)}
        </div>
      ) : loadFailed ? (
        <ContentLoadError
          title="The papers could not be loaded"
          message="Your papers are safe. Check your connection and try again."
          onRetry={() => setLoadTry((n) => n + 1)}
        />
      ) : papers.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-8 text-center text-sm theme-text-muted">
          No papers yet. Press <span className="theme-text font-bold">New paper</span> to upload the first one.
        </div>
      ) : filtered.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-8 text-center text-sm theme-text-muted">
          <p className="theme-text font-black">No papers match.</p>
          <button
            type="button"
            onClick={() => clearFilters()}
            className="mt-3 rounded-full border-2 theme-border theme-text px-4 min-h-[40px] text-xs font-black hover:opacity-80"
          >
            Clear search and filters
          </button>
        </div>
      ) : (
        <>
        <p className="theme-text-muted text-xs" role="status">
          {filtering ? `${filtered.length} of ${plural(papers.length, 'paper')}` : plural(papers.length, 'paper')}
          {papers.length >= LIST_LIMIT && `. Only the ${LIST_LIMIT} changed most recently are listed.`}
        </p>
        <ul className="theme-card border theme-border rounded-radius-md divide-y divide-[var(--border)] overflow-hidden">
          {shown.map((p) => {
            const status = STATUS_LABEL[p.status] || STATUS_LABEL.draft
            // Derived, so papers uploaded before quizStatus existed read
            // correctly instead of every one of them claiming to be pending.
            const quizPending = needsQuiz(p)
            const noFile = !hasFile(p)
            const unlabelled = hasNoSource(p)
            // A paper whose exam length nobody knows: learners can sit it, but
            // the clock is an approximation (the official subject length, or an
            // estimate from the questions) and the quiz says "about". The chip
            // makes that a worklist the way "Quiz pending" does — a paper with
            // no quiz has no clock to be wrong about, so it is not flagged.
            const timeUnknown = !noFile && !quizPending && !resolveExamSpec({ paper: p }).exact
            return (
              <li key={p.id} className="p-4 flex flex-wrap sm:flex-nowrap items-start gap-3">
                <div className="min-w-0 basis-full sm:basis-0 sm:grow">
                  <p className="theme-text font-black text-sm break-words">{p.title}</p>
                  <p className="theme-text-muted text-xs mt-1">
                    Grade {p.grade} · {subjectName(p)} · {p.year}
                    {paperNumberLabel(p.paperNumber) ? ` · ${paperNumberLabel(p.paperNumber)}` : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${status.cls}`}>
                      {status.label}
                    </span>
                    {noFile && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                        No file yet
                      </span>
                    )}
                    {quizPending && (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        {QUIZ_PENDING_COPY.adminBadge}
                      </span>
                    )}
                    {timeUnknown && (
                      <Link
                        to={`/admin/papers/${p.id}/edit?step=details`}
                        className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 hover:bg-sky-200"
                        title="This paper has no time allowed. Open its details to add it."
                      >
                        No exam time
                      </Link>
                    )}
                  </div>
                  <div className="mt-1.5">
                    {unlabelled ? (
                      /* The queue's whole workflow, on the row: pick a source
                         and it saves. No wizard round-trip —
                         the migration can leave hundreds of these and a
                         four-step wizard per paper is why a backlog never
                         gets worked. */
                      <label className="inline-flex items-center gap-2 text-xs">
                        <span className="font-black text-amber-800">No source</span>
                        <select
                          defaultValue=""
                          disabled={labelling === p.id}
                          onChange={(e) => handleLabel(p, e.target.value)}
                          className="rounded-full border-2 border-amber-300 bg-white px-2 min-h-[36px] text-xs font-bold text-amber-900 disabled:opacity-50"
                          aria-label={`Set the source for ${p.title || 'this paper'}`}
                        >
                          <option value="">{labelling === p.id ? 'Saving…' : 'Choose a source…'}</option>
                          {listPaperSources().map((s) => (
                            <option key={s.id} value={s.id}>{s.label}</option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <PaperSourceBadge
                        label={paperSourceLabel(p.source)}
                        isOfficial={isOfficialSource(p.source)}
                        size="sm"
                      />
                    )}
                  </div>
                  <p className="theme-text-muted text-[11px] mt-1">
                    Updated {formatDate(p.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:flex-shrink-0">
                  {quizPending && (
                    <Link
                      to={`/admin/papers/${p.id}/edit?step=quiz`}
                      className="inline-flex items-center text-xs font-bold rounded-full px-3 min-h-[36px] border-2 border-amber-300 text-amber-800 hover:bg-amber-50"
                      title="Opens this paper at its quiz step"
                    >
                      {QUIZ_PENDING_COPY.adminAction}
                    </Link>
                  )}
                  {p.pdfPath && (
                    <button
                      type="button"
                      onClick={() => handleConvert(p)}
                      disabled={converting !== null || bulkBusy}
                      className="text-xs font-bold rounded-full px-3 min-h-[36px] border-2 border-violet-300 text-violet-700 hover:bg-violet-50 disabled:opacity-50"
                      title="Makes a draft quiz from this PDF. You check it before learners see it."
                    >
                      {converting === p.id ? (progress || 'Working…') : '✨ Make a draft quiz'}
                    </button>
                  )}
                  <Link
                    to={`/admin/papers/${p.id}/edit`}
                    aria-label={`Edit ${p.title || 'this paper'}`}
                    className="inline-flex items-center text-xs font-black rounded-full px-4 min-h-[36px] border-2 theme-border theme-text hover:opacity-80"
                  >
                    Edit
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
        <ShowMore left={Math.max(0, filtered.length - showing)} step={PAGE_SIZE} onMore={() => setParam('show', showing + PAGE_SIZE)} />
        </>
      )}

      {/* Two jobs run now and then, so they sit under the list, not above it. */}
      {!loadFailed && papers.length > 0 && (
        <div className="space-y-4 pt-4 border-t theme-border">
          {/* On-demand, read-only check: which published papers or quizzes would
              fail to open for a learner, and why. Runs only when pressed. */}
          <PaperOpenCheck papers={papers} disabled={loading} />

          {/* On-demand: cut the top of each published paper's front page into the
              picture the Papers list shows on a computer. */}
          <PaperCoverMaker
            papers={papers}
            disabled={loading}
            onMade={(id, coverTop) => setPapers((rows) => rows.map((r) => (r.id === id ? { ...r, coverTop } : r)))}
          />
        </div>
      )}

      {/* `space-y` gives its children a top margin, which pushes a full-screen
          box down and leaves a strip of the page uncovered. `contents` has no box. */}
      <div className="contents">
        <LeaveGuard
          when={bulkBusy || converting !== null}
          title="Stop making quizzes?"
          message="A quiz is still being made from a paper. If you leave now it may not be finished."
        />
      </div>
    </div>
  )
}
