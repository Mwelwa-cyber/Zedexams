/**
 * /papers/:paperId/practice — timed practice runner (audit A2 PR 3).
 *
 * The audit's leverage point on past papers: practising under timed
 * pressure is the #1 thing that improves performance on the real
 * exam.
 *
 * THIS IS THE ONE LEARNER SURFACE THAT KEEPS A CLOCK, and it keeps it for a
 * reason the solo games and the daily quiz cannot claim: it is an explicitly
 * opt-in simulation of a real ECZ paper, run against that paper's own
 * official duration, and the untimed reader is one tap away at
 * /papers/:paperId. The rules for a clock that stays apply here in full —
 * it is shown CALMLY (no red flash, no pulse, no ticking), the learner can
 * hide it outright, and running out saves the attempt rather than
 * discarding it. We don't auto-grade — past papers are PDFs and the mark
 * scheme is the teacher / parent step — but we DO record the
 * attempt so the learner can see "your second attempt was 12
 * minutes faster" later.
 *
 * The clock starts when the learner taps Start, and Finish asks "Finish
 * now?" first, because the run ends for good.
 *
 * Layout:
 *   - Top bar: paper title + the clock (hideable) + Finish button
 *   - Body: PDF.js viewer (re-uses #319) so the paper stays
 *     scrollable + zoomable
 *   - On submit / time-up: brief reflection prompt + "Save" → toast
 *     → bounce back to /papers/:id with the success message.
 *
 * Defence-in-depth:
 *   - `beforeunload` warning while the timer is running so a tab-
 *     close prompts the user.
 *   - On unmount before submit, we mark the attempt 'abandoned' so
 *     the analytics layer can tell the difference between a real
 *     submit and a ghost.
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../papersTheme.css'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import {
  abandonPaperAttempt,
  getPaper,
  resolvePaperUrl,
  startPaperAttempt,
  submitPaperAttempt,
} from '../../../utils/pastPapers'
import { getPaperFileUrl } from '../lib/paperOfflineStore'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus'
import { resolveExamSpec } from '../../../utils/paperExamSpec'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Logo from '../../../shared/components/Logo'
import Skeleton from '../../../shared/components/Skeleton'
import PaperOutline from '../components/viewer/PaperOutline'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useGoBack } from '../../../shared/hooks/useGoBack'

// Timed practice reads the paper the same way the viewer does: one
// continuous vertical stack, whatever the file format.
const PdfPageStream = lazy(() => import('../../../shared/components/PdfPageStream'))

/** A copy saved with "Save offline" first (no network), else the live address. */
async function paperFileUrl(paperId, path) {
  return (await getPaperFileUrl(paperId, path)) || resolvePaperUrl(path)
}

function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const mm = Math.floor(s / 60).toString().padStart(2, '0')
  const ss = (s % 60).toString().padStart(2, '0')
  return `${mm}:${ss}`
}

/** "12 minutes left", or "less than a minute left". */
function timeLeftWords(seconds) {
  const m = Math.floor(Math.max(0, seconds) / 60)
  if (m < 1) return 'less than a minute left'
  return `${m} ${m === 1 ? 'minute' : 'minutes'} left`
}

/**
 * Pick the right preview source for the runner — PDF if there is one,
 * otherwise the image-asset stack used by scanned ECZ papers. Mirrors
 * the same picker in PastPaperViewer so a paper that displays as
 * stacked images on the viewer also runs as stacked images here.
 */
function pickPreviewSource(paper) {
  if (!paper) return null
  if (paper.pdfPath) return { kind: 'pdf', path: paper.pdfPath }
  const paperAssets = Array.isArray(paper.assets)
    ? paper.assets.filter((a) => a.role !== 'mark-scheme')
    : []
  if (paperAssets.length === 0) return null
  const pdfAsset = paperAssets.find((a) => a.contentType === 'application/pdf')
  if (pdfAsset) return { kind: 'pdf', path: pdfAsset.path }
  const images = paperAssets.filter((a) => a.contentType?.startsWith('image/'))
  if (images.length) return { kind: 'images', assets: images }
  return null
}

export default function PastPaperPractice() {
  const { paperId } = useParams()
  const { currentUser, loading: authLoading, authReady } = useAuth()

  const [paper, setPaper] = useState(null)
  const [paperUrl, setPaperUrl] = useState(null)
  // One slot per scanned page; '' is a page whose address could not be had.
  const [imageAssetUrls, setImageAssetUrls] = useState([])
  // The paper's own file could not be reached: shown with a Try again.
  const [filesError, setFilesError] = useState(false)
  const [filesAttempt, setFilesAttempt] = useState(0)
  const [loadError, setLoadError] = useState(false)

  const [attemptId, setAttemptId] = useState(null)
  const [startedAtMs, setStartedAtMs] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [starting, setStarting] = useState(false)
  const [askFinish, setAskFinish] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [reflection, setReflection] = useState('')
  const [submitError, setSubmitError] = useState('')
  // A learner may hide the clock. Seeing it is a choice, not a condition of
  // practising under exam conditions — some learners work better without it.
  const [showClock, setShowClock] = useState(true)

  // Track whether we already finalised the attempt so the unmount
  // cleanup doesn't flip a successful submit into 'abandoned'.
  const finalisedRef = useRef(false)

  // Keep the timer + Finish bar pinned to the top. A plain `sticky`
  // header was scrolling out of view on some devices (learners had to
  // scroll back up to see the clock or submit), so we pin it with
  // `position: fixed` — which is immune to the flex/overflow quirks
  // that silently break sticky — and reserve its measured height with a
  // spacer below so the paper body never hides underneath it.
  const headerRef = useRef(null)
  const [headerHeight, setHeaderHeight] = useState(0)

  // ── Load the paper ─────────────────────────────────────────────
  useEffect(() => {
    if (!paperId) return
    let cancelled = false
    ;(async () => {
      try {
        const row = await getPaper(paperId)
        if (cancelled) return
        if (!row || row.status !== 'published') {
          setLoadError(true)
          return
        }
        setPaper(row)
      } catch (err) {
        console.warn('[PastPaperPractice] load failed', err)
        if (!cancelled) setLoadError(true)
      }
    })()
    return () => { cancelled = true }
  }, [paperId])

  const previewSource = useMemo(() => pickPreviewSource(paper), [paper])

  // ── Then its file address(es) ──────────────────────────────────
  useEffect(() => {
    if (!previewSource) return undefined
    let cancelled = false
    setFilesError(false)
    setPaperUrl(null)
    setImageAssetUrls([])
    ;(async () => {
      try {
        if (previewSource.kind === 'pdf') {
          const url = await paperFileUrl(paperId, previewSource.path)
          if (!cancelled) setPaperUrl(url)
          return
        }
        const urls = await Promise.all(previewSource.assets.map((a) =>
          paperFileUrl(paperId, a.path).catch((err) => {
            console.warn('[PastPaperPractice] image url failed', a.path, err)
            return ''
          }),
        ))
        if (cancelled) return
        if (urls.some(Boolean)) setImageAssetUrls(urls)
        else setFilesError(true)
      } catch (err) {
        console.warn('[PastPaperPractice] pdf url failed', err)
        if (!cancelled) setFilesError(true)
      }
    })()
    return () => { cancelled = true }
  }, [previewSource, paperId, filesAttempt])

  const setPageUrl = useCallback((idx, url) => {
    setImageAssetUrls((prev) => prev.map((old, i) => (i === idx ? url : old)))
  }, [])

  // The clock must not run while there is nothing to read.
  const paperReady = Boolean(paper) && (!previewSource || Boolean(paperUrl) || imageAssetUrls.length > 0)

  // ── The learner starts the clock ───────────────────────────────
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const startRun = useCallback(async () => {
    if (!paperReady || !currentUser || attemptId || starting) return
    // The run is saved as it starts, and with no connection that never answers.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSubmitError('You need the internet to start timed practice. You can still read the paper without the timer.')
      return
    }
    setSubmitError('')
    setStarting(true)
    try {
      const id = await startPaperAttempt({
        uid: currentUser.uid,
        paper,
        durationMinutes: resolveExamSpec({ paper }).durationMinutes,
      })
      // They left while it was starting: close it, or it stays open for ever.
      if (!mountedRef.current) { abandonPaperAttempt(id).catch(() => {}); return }
      setNow(Date.now())
      setStartedAtMs(Date.now())
      setAttemptId(id)
    } catch (err) {
      console.warn('[PastPaperPractice] startAttempt failed', err)
      if (mountedRef.current) setSubmitError('Could not start the timer. Try again.')
    } finally {
      if (mountedRef.current) setStarting(false)
    }
  }, [paper, paperReady, currentUser, attemptId, starting])

  // ── Tick once a second while the timer is running ──────────────
  useEffect(() => {
    if (!startedAtMs || done) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [startedAtMs, done])

  // ── beforeunload guard while running ───────────────────────────
  useEffect(() => {
    if (!startedAtMs || done) return
    function onBeforeUnload(e) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [startedAtMs, done])

  // ── Android back while the clock runs asks first ───────────────
  // The run has no exit button, so back is the only way out, and leaving
  // ends it: the unmount below files the attempt as abandoned. The web's
  // equivalent is the beforeunload guard above.
  const [showLeave, setShowLeave] = useState(false)
  const leaveRun = useGoBack(paperId ? `/papers/${paperId}` : '/papers')
  useBackHandler(Boolean(startedAtMs) && !done && !submitting, () => { setShowLeave(true) })

  // ── Best-effort abandon on unmount before submit ───────────────
  useEffect(() => () => {
    if (attemptId && !finalisedRef.current) {
      abandonPaperAttempt(attemptId).catch(() => {})
    }
  }, [attemptId])

  // "That paper's own official duration", per this file's own promise at the
  // top — resolved by the module the quiz cover and the exam clock share, not
  // by a private 60-minute fallback that made the promise false for every
  // paper whose duration nobody had typed in.
  const examSpec = useMemo(() => resolveExamSpec({ paper }), [paper])
  const durationMinutes = examSpec.durationMinutes
  const elapsedSeconds = startedAtMs ? Math.floor((now - startedAtMs) / 1000) : 0
  const totalSeconds = durationMinutes * 60
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds)
  const timeUp = startedAtMs && remainingSeconds <= 0
  const lowTime = remainingSeconds < 5 * 60

  // ── Auto-submit when time runs out ─────────────────────────────
  useEffect(() => {
    if (timeUp && !done && !submitting && attemptId) {
      void handleSubmit({ auto: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp])

  const handleSubmit = useCallback(async ({ auto = false } = {}) => {
    if (!attemptId || submitting || done) return
    setAskFinish(false)
    setSubmitting(true)
    setSubmitError('')
    try {
      await submitPaperAttempt({
        attemptId,
        elapsedSeconds: Math.max(0, elapsedSeconds),
        reflection: reflection || (auto ? '(auto-submitted at time-up)' : ''),
        paperGrade: paper?.grade ?? null,
        paperSubject: paper?.subject ?? null,
      })
      finalisedRef.current = true
      setDone(true)
    } catch (err) {
      console.warn('[PastPaperPractice] submit failed', err)
      setSubmitError(err?.message || 'Could not save your attempt. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }, [attemptId, submitting, done, elapsedSeconds, reflection, paper?.grade, paper?.subject])

  // Measure the fixed top bar so the spacer below it always matches its
  // height (themes / font scaling / a wrapping title can all change it).
  useEffect(() => {
    const el = headerRef.current
    if (!el) return undefined
    const measure = () => setHeaderHeight(el.offsetHeight)
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [paper])

  // See ProtectedRoute: `authLoading` alone is not enough to conclude "signed
  // out", because the restoration watchdog drops it on a timer.
  if (!authReady || authLoading) return null
  if (!currentUser) {
    return <Navigate to={`/login?next=/papers/${paperId}/practice`} replace />
  }

  if (loadError) {
    return (
      <div className="papers-proto min-h-screen theme-bg flex flex-col items-center justify-center px-4 text-center">
        <div className="text-5xl mb-3">📄</div>
        <h1 className="theme-text font-black text-xl">Paper not available</h1>
        <p className="theme-text-muted text-sm mt-2 max-w-sm">
          This paper may have been moved or unpublished.
        </p>
        <Link
          to="/papers"
          className="mt-6 theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 text-sm font-black"
        >
          ← Back to archive
        </Link>
      </div>
    )
  }

  if (!paper) {
    return (
      <div className="papers-proto min-h-screen theme-bg p-6 max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-10 w-2/3 rounded-md" />
        <Skeleton className="h-12 rounded-md" />
        <Skeleton className="h-96 rounded-radius-md" />
      </div>
    )
  }

  // Done state: success card with link back to mark scheme + papers list.
  if (done) {
    return (
      <div className="papers-proto min-h-screen theme-bg flex flex-col items-center px-4 py-12">
        <SeoHelmet title="Practice complete" path={`/papers/${paperId}/practice`} noIndex />
        <div className="w-full max-w-md theme-card border theme-border rounded-radius-md p-6 text-center">
          <div className="text-5xl mb-2">🎯</div>
          <h1 className="theme-text font-display font-black text-2xl">Time recorded</h1>
          <p className="theme-text-muted text-sm mt-1">
            {paper.title}
          </p>
          <p className="theme-text font-black text-3xl tabular-nums mt-4">
            {fmtClock(elapsedSeconds)}
          </p>
          <p className="theme-text-muted text-xs">
            {examSpec.exact ? '' : 'about '}{durationMinutes} min target · {Math.round((elapsedSeconds / 60) * 10) / 10} min taken
          </p>
          {paperQuizIsAttached(paper) && (
            <p className="theme-text text-sm font-bold mt-4">
              Want your answers marked? Take the quiz for this paper.
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2">
            {paperQuizIsAttached(paper) && (
              <Link
                to={`/papers/${paperId}/quiz`}
                className="theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 min-h-[44px] inline-flex items-center justify-center text-sm font-black hover:opacity-90"
              >
                Take the quiz
              </Link>
            )}
            {paper.markSchemePath && (
              <button
                type="button"
                onClick={async () => {
                  const url = await resolvePaperUrl(paper.markSchemePath)
                  if (url) window.open(url, '_blank', 'noopener,noreferrer')
                }}
                className="theme-card border theme-border theme-text rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:theme-bg-subtle"
              >
                Open mark scheme
              </button>
            )}
            <Link
              to={`/papers/${paperId}`}
              className="theme-card border theme-border rounded-full px-5 py-2.5 text-sm font-black hover:theme-bg-subtle"
            >
              Back to this paper
            </Link>
            <Link
              to="/papers"
              className="text-xs font-bold theme-text-muted hover:theme-text mt-1"
            >
              Browse more papers
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="papers-proto min-h-screen theme-bg flex flex-col">
      <SeoHelmet title={`${paper.title} — practice`} path={`/papers/${paperId}/practice`} noIndex />

      {/* Top bar — fixed so the timer + Finish are always visible while
          the learner scrolls through the paper. */}
      <header
        ref={headerRef}
        className="fixed top-0 inset-x-0 z-30 theme-card border-b theme-border px-4 py-2 flex items-center gap-3 shadow-elev-sm"
      >
        <Logo className="h-5 w-auto flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="theme-text font-black text-sm truncate">{paper.title}</p>
          <p className="theme-text-muted text-[11px]">
            Grade {paper.grade} · {paper.year} · {examSpec.exact ? '' : 'about '}{durationMinutes} min target
          </p>
        </div>
        {/* Calm, and hideable. The low-time state is amber rather than a
            pulsing red: a learner who panics in the last five minutes loses
            the marks the clock was meant to protect. */}
        {!startedAtMs ? null : showClock ? (
          <button
            type="button"
            onClick={() => setShowClock(false)}
            aria-live="polite"
            aria-label={`${fmtClock(remainingSeconds)} left — hide the clock`}
            title="Hide the clock"
            className={`tabular-nums font-black text-2xl px-3 py-1 rounded-xl flex-shrink-0 ${
              lowTime ? 'bg-amber-100 text-amber-900' : 'theme-bg-subtle theme-text'
            }`}
          >
            {fmtClock(remainingSeconds)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowClock(true)}
            aria-label="Show the clock"
            className="theme-bg-subtle theme-text-muted rounded-xl px-3 py-1.5 text-xs font-black flex-shrink-0"
          >
            Show clock
          </button>
        )}
        {startedAtMs && <button
          type="button"
          onClick={() => setAskFinish(true)}
          disabled={submitting || !attemptId}
          className="theme-accent-fill theme-on-accent rounded-full px-3 py-1.5 text-xs font-black hover:opacity-90 disabled:opacity-50 flex-shrink-0"
        >
          {submitting ? 'Saving…' : 'Finish'}
        </button>}
      </header>

      {/* Spacer reserving the fixed header's height so the content below
          (reflection input + paper body) is never hidden underneath it. */}
      <div aria-hidden="true" style={{ height: headerHeight }} />

      {submitError && (
        <p role="alert" className="bg-rose-100 text-rose-800 text-sm font-bold px-4 py-2">
          {submitError}
        </p>
      )}

      {!startedAtMs && paperReady ? (
        <section className="w-full max-w-md mx-auto px-4 py-10">
          <div className="theme-card border theme-border rounded-radius-md p-6 text-center">
            <h1 className="theme-text font-black text-xl">Do this paper with a timer</h1>
            <p className="theme-text text-sm font-bold mt-3">
              {`You have ${examSpec.exact ? '' : 'about '}${durationMinutes} minutes. The clock starts when you tap Start.`}
            </p>
            <p className="theme-text-muted text-sm font-bold mt-2">
              Write your answers in your book. We save your time, but this paper is not marked here.
            </p>
            <button
              type="button"
              onClick={startRun}
              disabled={starting}
              className="mt-5 w-full min-h-[48px] theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 text-base font-black hover:opacity-90 disabled:opacity-60"
            >
              {starting ? 'Starting…' : 'Start'}
            </button>
            <Link to={`/papers/${paperId}`} className="mt-3 min-h-[44px] inline-flex items-center justify-center text-sm font-black theme-accent-text">
              Read it without the timer
            </Link>
          </div>
        </section>
      ) : (<>
      {/* Reflection input — short, optional, surfaces on the same screen
          so the learner can jot down "the trapezium question hurt"
          without leaving the runner. */}
      {startedAtMs && <div className="px-4 pt-3">
        <label className="block text-[11px] font-black theme-text-muted uppercase tracking-widest mb-1.5">
          Anything to remember? <span className="font-normal opacity-70 normal-case">(optional)</span>
        </label>
        <input
          type="text"
          value={reflection}
          onChange={(e) => setReflection(e.target.value)}
          placeholder='e.g. "Section B was hard — review fractions before next attempt"'
          maxLength={1000}
          className="w-full rounded-xl border-2 theme-border theme-input px-3 py-2 text-sm"
        />
      </div>}

      {/* Paper body — same picker as the viewer. PDF papers render
          through PdfPageStream and scanned (image) papers as a vertical
          stack of <img> elements: either way the learner scrolls one
          continuous paper while the timer counts down. */}
      <div className="flex-1 px-4 pt-3 pb-6">
        <PaperBody
          previewSource={previewSource}
          paperUrl={paperUrl}
          imageAssetUrls={imageAssetUrls}
          paperTitle={paper.title}
          error={filesError}
          onRetry={() => setFilesAttempt((n) => n + 1)}
          onPageError={(idx) => setPageUrl(idx, '')}
          onRetryPage={async (idx) => {
            try {
              setPageUrl(idx, await paperFileUrl(paperId, previewSource.assets[idx].path))
            } catch (err) {
              console.warn('[PastPaperPractice] page retry failed', err)
            }
          }}
        />
      </div>
      </>)}

      <ConfirmDialog
        open={askFinish && !done}
        variant="primary"
        title="Finish now?"
        message={`You still have ${timeLeftWords(remainingSeconds)}. If you finish, the timer stops and we save your time.`}
        confirmLabel="Finish"
        cancelLabel="Keep going"
        onConfirm={() => handleSubmit()}
        onCancel={() => setAskFinish(false)}
      />

      <ConfirmDialog
        open={showLeave}
        variant="primary"
        title="Leave this practice run?"
        message="The timer stops and this run is recorded as left early. You can start a new one any time."
        confirmLabel="Leave"
        cancelLabel="Keep going"
        onConfirm={() => { setShowLeave(false); leaveRun() }}
        onCancel={() => setShowLeave(false)}
      />
    </div>
  )
}

function PaperBody({ previewSource, paperUrl, imageAssetUrls, paperTitle, error, onRetry, onPageError, onRetryPage }) {
  if (!previewSource) {
    return (
      <div className="theme-card border theme-border rounded-radius-md h-[70vh] flex items-center justify-center theme-text-muted text-sm">
        No paper file is attached.
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" className="theme-card border theme-border rounded-radius-md h-[40vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="theme-text font-black text-base">Couldn't load this paper</p>
        <p className="theme-text-muted text-sm max-w-sm">
          Check your connection and try again. The clock starts when the paper opens.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:opacity-90"
        >
          Try again
        </button>
      </div>
    )
  }

  if (previewSource.kind === 'pdf') {
    if (!paperUrl) {
      return (
        <PaperOutline />
      )
    }
    return (
      <Suspense fallback={
        <PaperOutline />
      }>
        {/* No dock: the timed runner owns the bottom edge (timer + submit). */}
        <PdfPageStream url={paperUrl} title={paperTitle} showDock={false} />
      </Suspense>
    )
  }

  // images
  const pages = previewSource.assets
    .map((asset, idx) => ({
      key: asset.path || `page-${idx}`,
      pageNumber: idx + 1,
      width: asset.width || null,
      height: asset.height || null,
      url: imageAssetUrls[idx] || null,
    }))

  if (!imageAssetUrls.length) {
    return (
      <PaperOutline />
    )
  }

  const total = previewSource.assets.length
  return (
    <div className="flex flex-col gap-4">
      {pages.map((page) => (
        <article key={page.key} className="w-full">
          <p className="text-center text-xs font-bold theme-text-muted mb-2">
            Page {page.pageNumber} of {total}
          </p>
          <div className="w-full bg-white rounded-radius-md overflow-hidden shadow-elev-sm">
            {page.url ? (
              <img
                src={page.url}
                alt={`Question paper page ${page.pageNumber} of ${total}`}
                loading={page.pageNumber <= 2 ? 'eager' : 'lazy'}
                decoding="async"
                width={page.width || undefined}
                height={page.height || undefined}
                onError={() => onPageError(page.pageNumber - 1)}
                className="block w-full h-auto max-w-[900px] mx-auto"
              />
            ) : (
              <div className="px-4 py-8 text-center bg-rose-50">
                <p className="text-sm font-bold text-[var(--danger-fg)]">
                  Page failed to load. Please check your connection and try again.
                </p>
                <button
                  type="button"
                  onClick={() => onRetryPage(page.pageNumber - 1)}
                  className="mt-3 inline-flex items-center justify-center rounded-full bg-rose-600 text-white px-4 py-2 text-xs font-black hover:bg-rose-700 min-h-[40px]"
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  )
}
