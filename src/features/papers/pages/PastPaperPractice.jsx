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
 *   - Top bar: Leave + the clock (hideable) + Finish, the paper's title under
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
import '../../../shared/styles/learnerTheme.css'
import '../papersTheme.css'
import '../zStudyPaperPage.css'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { isNativePlatform } from '../../../utils/runtime'
import {
  abandonPaperAttempt,
  getPaper,
  resolvePaperUrl,
  startPaperAttempt,
  submitPaperAttempt,
} from '../../../utils/pastPapers'
import { fetchPaperFile, paperFileOnPhone } from '../lib/paperFiles'
import KeptImage from '../../../shared/components/KeptImage'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus'
import { resolveExamSpec } from '../../../utils/paperExamSpec'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import FinishCard from '../../../shared/components/FinishCard'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import PaperOutline from '../components/viewer/PaperOutline'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useBackTo, useGoBack } from '../../../shared/hooks/useGoBack'

// Timed practice reads the paper the same way the viewer does: one
// continuous vertical stack, whatever the file format.
const PdfPageStream = lazy(() => import('../../../shared/components/PdfPageStream'))

/** A copy on this phone first (no network), else the live address. */
async function paperFileUrl(paperId, path) {
  const saved = await paperFileOnPhone(paperId, path)
  if (saved) return saved
  // Storage would go on trying for minutes with no internet.
  if (navigator.onLine === false) throw new Error('not saved on this phone')
  return fetchPaperFile(path)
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
  const [loadError, setLoadError] = useState('')
  const [loadTry, setLoadTry] = useState(0)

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
    setLoadError('')
    ;(async () => {
      try {
        const row = await getPaper(paperId)
        if (cancelled) return
        if (!row || row.status !== 'published') {
          setLoadError('gone')
          return
        }
        setPaper(row)
      } catch (err) {
        console.warn('[PastPaperPractice] load failed', err)
        if (!cancelled) setLoadError('failed')
      }
    })()
    return () => { cancelled = true }
  }, [paperId, loadTry])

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

  // ── Back while the clock runs asks first ───────────────────────
  // Leaving ends the run: the unmount below files the attempt as abandoned.
  // The Leave button, the phone's Back and the browser's Back all ask the same
  // question; closing the tab is the beforeunload guard above.
  const [showLeave, setShowLeave] = useState(false)
  const leaveRun = useGoBack(paperId ? `/papers/${paperId}` : '/papers')
  useBackHandler(Boolean(startedAtMs) && !done && !submitting, () => { setShowLeave(true) }, { web: true })
  const back = useBackTo(paperId ? `/papers/${paperId}` : '/papers')
  const navigate = useNavigate()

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
      // Without internet it is kept on the phone and goes by itself later.
      await sendOrQueue(submitPaperAttempt({
        attemptId,
        elapsedSeconds: Math.max(0, elapsedSeconds),
        reflection: reflection || (auto ? '(auto-submitted at time-up)' : ''),
        paperGrade: paper?.grade ?? null,
        paperSubject: paper?.subject ?? null,
      }), { onLateError: (err) => console.warn('[PastPaperPractice] submit refused later', err) })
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

  const topRow = (
    <div className="flex items-center justify-between gap-3">
      <LearnerBackButton label={back.label} onClick={back.go} />
      <HomeButton to="/" />
    </div>
  )

  if (loadError || !paper) {
    return (
      <div className="papers-proto zs-paper safe-top min-h-screen theme-bg">
        <div className="max-w-3xl mx-auto px-4 py-3">
          {topRow}
          {!loadError ? (
            <LearnerLoading className="pt-5" label="Opening the paper…" onRetry={() => setLoadTry((n) => n + 1)} />
          ) : (
            <div className="zs-paper-gone">
              <h1>{loadError === 'gone' ? 'Paper not available' : "Couldn't load this paper"}</h1>
              <p>
                {loadError === 'gone'
                  ? 'This paper may have been moved or unpublished.'
                  : 'Check your connection and try again.'}
              </p>
              <div className="lhx-btn-stack">
                {loadError === 'failed' && (
                  <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => setLoadTry((n) => n + 1)}>
                    Try again
                  </button>
                )}
                <Link to="/papers" replace className={`lhx-btn ${loadError === 'gone' ? 'lhx-btn-primary' : 'lhx-btn-second'} lhx-btn-block`}>
                  See all past papers
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  // Done: the time, then the way to have the answers marked.
  if (done) {
    const quiz = paperQuizIsAttached(paper) ? { label: 'Take the quiz', to: `/papers/${paperId}/quiz`, replace: true } : null
    const toPaper = { label: 'Read this paper', onClick: leaveRun }
    const answers = paper.markSchemePath
      ? {
        label: 'See the answers',
        onClick: async () => {
          // No tabs in the Android app: the paper's own page shows its answers.
          if (isNativePlatform()) { navigate(`/papers/${paperId}`, { replace: true, state: { showAnswers: true } }); return }
          const url = await resolvePaperUrl(paper.markSchemePath)
          if (url) window.open(url, '_blank', 'noopener,noreferrer')
        },
      }
      : null
    const choices = [quiz, answers, toPaper].filter(Boolean)
    return (
      <div className="papers-proto zs-paper safe-top min-h-screen theme-bg">
        <SeoHelmet title="Practice complete" path={`/papers/${paperId}/practice`} noIndex />
        <div className="max-w-xl mx-auto px-4 py-3">
          {topRow}
          <FinishCard
            className="mt-5"
            headingLevel={1}
            focusTitle
            title="Time recorded"
            result={fmtClock(elapsedSeconds)}
            line={`You finished ${paper.title}.`}
            facts={[`The paper gives ${examSpec.exact ? '' : 'about '}${durationMinutes} min`]}
            next={choices[0]}
            more={choices.slice(1)}
            home={{ label: 'See all past papers', to: '/papers', replace: true }}
          >
            {quiz && <p className="zs-paper-card-p mt-3">The quiz marks your answers for this paper.</p>}
          </FinishCard>
        </div>
      </div>
    )
  }

  return (
    <div className="papers-proto zs-paper min-h-screen theme-bg flex flex-col">
      <SeoHelmet title={`${paper.title} — practice`} path={`/papers/${paperId}/practice`} noIndex />

      {/* Top bar — fixed so the timer + Finish are always visible while
          the learner scrolls through the paper, and above the app-wide
          strips (z 46): nothing may cover Leave, the clock or Finish. */}
      <header
        ref={headerRef}
        className="fixed top-0 inset-x-0 z-[47] theme-card border-b theme-border px-3 pb-1.5 pt-[calc(6px+env(safe-area-inset-top,0px))]"
      >
        {!startedAtMs ? topRow : (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLeave(true)}
                disabled={submitting}
                className="lhx-btn lhx-btn-second lhx-btn-sm mr-auto"
              >
                Leave
              </button>
              {/* Calm, and hideable. The low-time state is amber rather than a
                  pulsing red: a learner who panics in the last five minutes
                  loses the marks the clock was meant to protect. */}
              {showClock ? (
                <button
                  type="button"
                  onClick={() => setShowClock(false)}
                  aria-label={`${fmtClock(remainingSeconds)} left — hide the clock`}
                  title="Hide the clock"
                  className={`min-h-[44px] tabular-nums font-black text-2xl px-3 rounded-xl flex-shrink-0 ${
                    lowTime ? 'bg-amber-100 text-amber-900' : 'theme-bg-subtle theme-text'
                  }`}
                >
                  {fmtClock(remainingSeconds)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowClock(true)}
                  className="min-h-[44px] theme-bg-subtle theme-text rounded-xl px-3 text-[13px] font-black flex-shrink-0"
                >
                  Show clock
                </button>
              )}
              <button
                type="button"
                onClick={() => setAskFinish(true)}
                disabled={submitting || !attemptId}
                aria-busy={submitting || undefined}
                className="lhx-btn lhx-btn-primary lhx-btn-sm"
              >
                {submitting ? 'Saving…' : 'Finish'}
              </button>
            </div>
            <p className="theme-text font-black text-[13px] truncate pt-1">{paper.title}</p>
          </>
        )}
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
            <p className="theme-text-muted text-sm font-bold mt-1">{paper.title}</p>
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
              aria-busy={starting || undefined}
              className="lhx-btn lhx-btn-primary lhx-btn-block mt-5"
            >
              {starting ? 'Starting…' : 'Start'}
            </button>
            <button type="button" onClick={leaveRun} className="lhx-btn lhx-btn-quiet lhx-btn-block mt-2">
              Read it without the timer
            </button>
          </div>
        </section>
      ) : (<>
      {/* Reflection input — short, optional, surfaces on the same screen
          so the learner can jot down "the trapezium question hurt"
          without leaving the runner. */}
      {startedAtMs && <div className="px-4 pt-3">
        <label className="block text-[13px] font-black theme-text-muted mb-1.5">
          Anything to remember? <span className="font-normal opacity-70 normal-case">(optional)</span>
        </label>
        <input
          type="text"
          value={reflection}
          onChange={(e) => setReflection(e.target.value)}
          placeholder="For example: Section B was hard"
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
        emphasis="cancel"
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
          className="lhx-btn lhx-btn-primary"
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
      path: asset.path,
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
              <KeptImage
                src={page.url}
                keepAs={page.path}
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
