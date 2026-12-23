/**
 * /papers/:paperId — view a single ECZ past paper.
 *
 * Layout — Question Paper / Answers tabs, full-width page images on
 * mobile, action buttons repeated at the top and bottom. Images render
 * with explicit onLoad/onError handlers so a failed page shows a clean
 * learner-friendly message instead of the browser's broken-image icon
 * (which would otherwise render the alt text and a missing-asset glyph,
 * e.g. "Grade 7 mathematics past paper 2023 — page 4").
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useDataSaver } from '../../../contexts/DataSaverContext'
import { whenAppCheckReady } from '../../../firebase/config'
import {
  getPaper,
  listMyPaperAttempts,
  listPublishedPapers,
  recordPaperEvent,
  resolvePaperUrl,
} from '../../../utils/pastPapers'
import { paperQuizIsAttached } from '../../../utils/pastPaperQuizStatus'
import { checkPaperQuiz } from '../services/paperQuizCheck'
import { listPaperAttempts } from '../quiz/services/paperQuizHistory'
import { QUIZ_CHECK, mayStartPaperQuiz, resolvePaperQuizState } from '../lib/paperQuizReady'
import usePaperResumeSync from '../lib/paperResumeSync'
import { readArray, writeJson } from '../../../shared/utils/safeStorage'
import { PAPER_BOOKMARKS_KEY } from '../lib/paperStorageKeys'
import {
  getPaperFileUrl,
  isPaperSavedOffline,
  offlineSaveSupported,
  putPaperFile,
  removePaperOffline,
  sourcePaths,
} from '../lib/paperOfflineStore'
import { siblingPapers } from '../lib/paperNav'
import { carryOnHref, carryOnModeFromSearch } from '../lib/carryOnCore'
import { isOfficialSource, paperNumberLabel, paperSourceLabel } from '../../../config/paperSources'
import { PaperSourceBadge } from '../components/PaperTitle'
import { subjectMeta } from '../lib/paperVisuals'
// The viewer's own presentational pieces. All were declared in this file —
// ~790 lines of components and formatters wrapped around a 900-line page —
// and every one is prop-driven, so the move is a relocation, not a redesign.
import AnswersConfirmDialog from '../components/viewer/AnswersConfirmDialog'
import AnswersPanel from '../components/viewer/AnswersPanel'
import BackToTopFab from '../components/viewer/BackToTopFab'
import FullBleed from '../components/viewer/FullBleed'
import PageImageList from '../components/viewer/PageImageList'
import PaperPanels, { PaperQuizPanel } from '../components/viewer/PaperPanels'
import SubjectNav from '../components/viewer/SubjectNav'
import { formatBytes } from '../components/viewer/paperFormat'
import { PaperReaderOverlay, PdfPageStream } from '../components/viewer/lazyOverlays'

/** Fetch a Storage URL as a Blob. Storage CORS is configured (see CLAUDE.md
 *  `npm run storage:cors`), so cross-origin reads of the bytes succeed.
 *  Stays here rather than moving out with the presentational pieces: it is
 *  this page's own download plumbing and has no other consumer. */
async function fetchAsBlob(url) {
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) throw new Error(`Download fetch failed: ${res.status}`)
  return res.blob()
}
import '../papersTheme.css'
import '../zStudyPaperPage.css'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import PaperOutline from '../components/viewer/PaperOutline'
import {
  ArrowLeft,
  BookmarkSquareIcon,
  ChevronRight,
  Download,
  Maximize2,
  Upload,
} from '../../../shared/components/icons'

// PDF papers now read the way scanned (image) papers always have: one
// continuous vertical stack you scroll. See PdfPageStream for why it
// virtualises that stack instead of rasterising every page up front.

// Keyed by paper: Next subject opens another paper on this same route, and it
// must start fresh — on the question paper, asking before it shows answers.
export default function PastPaperViewer() {
  const { paperId } = useParams()
  return <PaperViewer key={paperId} paperId={paperId} />
}

function PaperViewer({ paperId }) {
  const { currentUser, isAdmin } = useAuth()
  const { dataSaver } = useDataSaver()
  const navigate = useNavigate()
  // Opened from a Carry on button on the Papers list: the quiz card leads
  // back into that run (`?carryOn=exam|practice`, lib/carryOnCore.js).
  const [searchParams] = useSearchParams()
  const carryOnMode = carryOnModeFromSearch(searchParams)
  const quizHref = carryOnMode ? carryOnHref(paperId, carryOnMode) : `/papers/${paperId}/quiz`
  const [paper, setPaper] = useState(null)
  const [loading, setLoading] = useState(true)
  // Kept apart on purpose. `notFound` means the read succeeded and the
  // paper genuinely doesn't exist (or isn't published) — the archive is the
  // right next step. `loadError` means the READ itself failed (permission-
  // denied, offline, a network blip) — the paper may be perfectly fine and
  // the honest next step is to retry, not to tell a learner it was "moved
  // or unpublished" when nobody knows that. PaperQuizPage already keeps
  // these apart for the same paperId lookup; this page used to collapse
  // both into one `errored` flag and show the not-found copy for either.
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // Dashboard "Continue Reading" resume: local mirror + debounced
  // cross-device sync (writes only on leave, never per scroll).
  usePaperResumeSync({ paperId, paper, uid: currentUser?.uid || null })
  const [paperUrl, setPaperUrl] = useState(null)
  const [paperUrlLoading, setPaperUrlLoading] = useState(false)
  // Distinct from `downloadError` (the explicit Download-button action):
  // this is the PREVIEW's own resolve, and a failure here must not leave
  // the reader stuck on "Preparing your paper…" forever with no way out.
  // `getDownloadURL()` is a Storage SDK call — App Check enforcement is on
  // for Cloud Storage, so it can 401 on the same deferred-attestation race
  // the doc-level read above just got a gate for. attestedStorage.js
  // deliberately leaves ordinary reads unwrapped because a failure there
  // usually degrades one decorative image; the primary paper preview is
  // the one read on this page where that trade doesn't hold, so it gets
  // its own bounded readiness wait and its own retry.
  const [paperUrlError, setPaperUrlError] = useState(false)
  const [paperUrlAttempt, setPaperUrlAttempt] = useState(0)
  const [downloadError, setDownloadError] = useState('')
  const [downloadFallbackUrl, setDownloadFallbackUrl] = useState('')
  const [downloading, setDownloading] = useState(false)
  // "Save offline": whether this paper's files are held in the app's own
  // cache, and a counter that re-runs the URL resolution after a save/remove
  // so the viewer switches to (or off) the saved copy.
  const [savedOffline, setSavedOffline] = useState(false)
  const [offlineVersion, setOfflineVersion] = useState(0)
  useEffect(() => {
    let cancelled = false
    isPaperSavedOffline(paperId).then((v) => { if (!cancelled) setSavedOffline(v) }).catch(() => {})
    return () => { cancelled = true }
  }, [paperId])
  const [immersive, setImmersive] = useState(false)
  const [activeTab, setActiveTab] = useState('questionPaper')
  const [answersConfirmOpen, setAnswersConfirmOpen] = useState(false)
  const answersConfirmedRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    setLoadError(false)
    const load = async () => {
      try {
        // A signed-out visitor's App Check attestation is deliberately
        // deferred off the cold-start path (scheduleAppCheckInit in
        // firebase/config.js) so reCAPTCHA doesn't sit on the LCP path —
        // and opening a shared paper link straight from WhatsApp/search is
        // exactly a cold, signed-out load. whenAppCheckReady() never
        // rejects and gives up after a bounded timeout, so this costs at
        // most a beat; without it the very first Firestore read here can
        // race ahead of the first real token and come back
        // permission-denied, which — before this fix — showed as the same
        // "moved or unpublished" message as a paper that never existed.
        await whenAppCheckReady()
        const row = await getPaper(paperId)
        if (cancelled) return
        if (!row || (row.status !== 'published' && !isAdmin)) {
          setNotFound(true)
          return
        }
        setPaper(row)
        // Fire and forget. Never await this: it is a Firestore write, and a
        // write's promise only settles once the server acknowledges it. With
        // no connection that is never, so awaiting it here held `loading` on
        // the skeleton forever and a paper saved with "Save offline" could
        // not be opened offline at all. The write still queues and replays
        // when the connection returns.
        recordPaperEvent(paperId, 'view').catch(() => { /* view telemetry is best-effort */ })
      } catch (err) {
        console.warn('[PastPaperViewer] load failed', err)
        if (!cancelled) setLoadError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load().catch(() => {})
    return () => { cancelled = true }
  }, [paperId, isAdmin, loadAttempt])

  const { previewSource, markSchemeSource } = useMemo(() => {
    const paperAssets = Array.isArray(paper?.assets)
      ? paper.assets.filter((a) => a.role !== 'mark-scheme')
      : []
    const markSchemeAssets = Array.isArray(paper?.assets)
      ? paper.assets.filter((a) => a.role === 'mark-scheme')
      : []

    const buildPreview = () => {
      if (!paper) return null
      if (paper.pdfPath) return { kind: 'pdf', path: paper.pdfPath, size: paper.pdfSize || null }
      if (paperAssets.length === 0) return null
      const pdfAsset = paperAssets.find((a) => a.contentType === 'application/pdf')
      if (pdfAsset) return { kind: 'pdf', path: pdfAsset.path, size: pdfAsset.size || null }
      const images = paperAssets.filter((a) => a.contentType?.startsWith('image/'))
      if (images.length) return { kind: 'images', assets: images }
      return null
    }

    const buildMarkScheme = () => {
      if (!paper) return null
      if (paper.markSchemePath) return { kind: 'pdf', path: paper.markSchemePath, size: null }
      if (!markSchemeAssets.length) return null
      const pdfAsset = markSchemeAssets.find((a) => a.contentType === 'application/pdf')
      if (pdfAsset) return { kind: 'pdf', path: pdfAsset.path, size: pdfAsset.size || null }
      const images = markSchemeAssets.filter((a) => a.contentType?.startsWith('image/'))
      if (images.length) return { kind: 'images', assets: images }
      return null
    }

    return { previewSource: buildPreview(), markSchemeSource: buildMarkScheme() }
  }, [paper])

  const [imageAssetUrls, setImageAssetUrls] = useState([])
  const [imageAssetsLoading, setImageAssetsLoading] = useState(false)
  const [failedPages, setFailedPages] = useState({})
  const [loadedPages, setLoadedPages] = useState({})
  const [retryNonces, setRetryNonces] = useState({})

  useEffect(() => {
    if (!paper || !currentUser || previewSource?.kind !== 'pdf') {
      setPaperUrl(null)
      return
    }
    let cancelled = false
    setPaperUrlLoading(true)
    setPaperUrlError(false)
    setDownloadError('')
    ;(async () => {
      try {
        // Same deferred-App-Check race as the doc read, on Storage instead
        // of Firestore this time: getDownloadURL() needs a genuine token
        // under Storage enforcement, and this is the primary content of
        // the page — worth the same bounded wait rather than eating a 401
        // on the first attempt.
        // A copy saved with "Save offline" is read first: it needs no
        // network and no App Check, which is the point of saving it.
        const saved = await getPaperFileUrl(paperId, previewSource.path)
        if (saved) {
          if (!cancelled) setPaperUrl(saved)
          return
        }
        await whenAppCheckReady()
        const url = await resolvePaperUrl(previewSource.path)
        if (!cancelled) setPaperUrl(url)
      } catch (err) {
        console.warn('[PastPaperViewer] pdf URL failed', err)
        if (!cancelled) setPaperUrlError(true)
      } finally {
        if (!cancelled) setPaperUrlLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [paper, paperId, currentUser, previewSource?.kind, previewSource?.path, paperUrlAttempt, offlineVersion])

  useEffect(() => {
    if (!paper || !currentUser || previewSource?.kind !== 'images') {
      setImageAssetUrls([])
      return
    }
    let cancelled = false
    const { assets } = previewSource
    setImageAssetsLoading(true)
    setDownloadError('')
    setFailedPages({})
    setLoadedPages({})
    setRetryNonces({})
    // Seed a stable, index-aligned slot array so each signed URL can drop
    // into place as it resolves. `validImagePages` filters out the nulls,
    // so pages appear progressively instead of waiting on the slowest one.
    // A page whose URL could not be had becomes '' and stays in the list, with
    // its own error and Retry.
    setImageAssetUrls(new Array(assets.length).fill(null))
    // Resolve every page's download URL independently rather than gating
    // the whole paper on a single Promise.all — a multi-page paper needs
    // one getDownloadURL round-trip per page, and the old code blocked the
    // first page on the last one finishing. Now page 1 paints the moment
    // its URL lands. The full-screen "Loading paper…" gate clears as soon
    // as the first URL resolves successfully, or once every page has
    // settled (so an all-failed paper still surfaces its error state
    // instead of spinning forever).
    let settled = 0
    assets.forEach((a, idx) => {
      getPaperFileUrl(paperId, a.path)
        .then((saved) => saved || resolvePaperUrl(a.path))
        .then((url) => {
          if (cancelled || !url) return
          setImageAssetUrls((prev) => {
            const next = [...prev]
            next[idx] = url
            return next
          })
          setImageAssetsLoading(false)
        })
        .catch((err) => {
          console.warn('[PastPaperViewer] image url failed', a.path, err)
          if (cancelled) return
          setImageAssetUrls((prev) => {
            const next = [...prev]
            next[idx] = ''
            return next
          })
          setFailedPages((prev) => ({ ...prev, [a.path || `page-${idx}`]: true }))
        })
        .finally(() => {
          settled += 1
          if (!cancelled && settled === assets.length) setImageAssetsLoading(false)
        })
    })
    return () => { cancelled = true }
  }, [paper, paperId, currentUser, previewSource, offlineVersion])

  const handleImageLoad = useCallback((pageKey) => {
    setLoadedPages((prev) => ({ ...prev, [pageKey]: true }))
  }, [])

  const handleImageError = useCallback((pageKey, page) => {
    setFailedPages((prev) => ({ ...prev, [pageKey]: true }))
    console.error('[PastPaperViewer] page failed to load', {
      pageKey,
      pageNumber: page?.pageNumber,
      path: page?.path,
    })
  }, [])

  const handleRetryPage = useCallback((pageKey, page) => {
    setFailedPages((prev) => {
      const next = { ...prev }
      delete next[pageKey]
      return next
    })
    setLoadedPages((prev) => {
      const next = { ...prev }
      delete next[pageKey]
      return next
    })
    // If the original signed URL never resolved, refetch one. Otherwise
    // just bump the nonce to bust the browser's failed-fetch cache for
    // the existing URL.
    if (page?.path && (!page.url || retryNonces[pageKey])) {
      getPaperFileUrl(paperId, page.path)
        .then((saved) => saved || resolvePaperUrl(page.path))
        .then((url) => {
          if (!url) return
          setImageAssetUrls((prev) => {
            const next = [...prev]
            const idx = page.pageNumber - 1
            if (idx >= 0 && idx < next.length) next[idx] = url
            return next
          })
        })
        .catch((err) => {
          console.warn('[PastPaperViewer] retry url fetch failed', err)
          setFailedPages((prev) => ({ ...prev, [pageKey]: true }))
        })
    }
    setRetryNonces((prev) => ({ ...prev, [pageKey]: (prev[pageKey] || 0) + 1 }))
  }, [paperId, retryNonces])

  const requestTabChange = useCallback((next) => {
    if (next === 'answers' && !answersConfirmedRef.current) {
      try {
        if (typeof window !== 'undefined' && window.localStorage?.getItem(`paper-answer-revealed:${paperId}`) === '1') {
          answersConfirmedRef.current = true
        }
      } catch { /* localStorage blocked — fall through to modal */ }
    }
    if (next === 'answers' && !answersConfirmedRef.current) {
      setAnswersConfirmOpen(true)
      return
    }
    setActiveTab(next)
  }, [paperId])

  const confirmRevealAnswers = useCallback(() => {
    answersConfirmedRef.current = true
    try {
      window.localStorage?.setItem(`paper-answer-revealed:${paperId}`, '1')
    } catch { /* ignore */ }
    setAnswersConfirmOpen(false)
    setActiveTab('answers')
  }, [paperId])

  // "Save offline" — copies the paper's files into the app's own cache so
  // it opens with no connection. It deliberately does NOT hand the learner a
  // file (no Downloads folder, no share sheet). Tapping it again on a saved
  // paper removes the copy. The mark scheme travels with the paper, so the
  // Answers tab works offline too.
  const toggleSaveOffline = useCallback(async () => {
    if (downloading) return
    setDownloadError('')
    setDownloadFallbackUrl('')
    if (savedOffline) {
      await removePaperOffline(paperId)
      setSavedOffline(false)
      setOfflineVersion((v) => v + 1)
      return
    }
    if (!offlineSaveSupported()) {
      setDownloadError("This browser can't save papers for offline use.")
      return
    }
    setDownloading(true)
    try {
      const paths = [...sourcePaths(previewSource), ...sourcePaths(markSchemeSource)]
      if (!paths.length) throw new Error('No file to save for this paper.')
      for (const path of paths) {
        const url = await resolvePaperUrl(path)
        await putPaperFile(paperId, path, await fetchAsBlob(url))
      }
      setSavedOffline(true)
      setOfflineVersion((v) => v + 1)
      recordPaperEvent(paperId, 'download').catch(() => {})
    } catch (err) {
      console.warn('[PastPaperViewer] save offline failed', err)
      await removePaperOffline(paperId)
      setSavedOffline(false)
      setDownloadError('Could not save this paper for offline use. Check your connection and try again.')
    } finally {
      setDownloading(false)
    }
  }, [paperId, downloading, savedOffline, previewSource, markSchemeSource])

  // Build a clean, validated list of pages for the image renderer.
  // Leaves out pages still waiting for a URL (null) and sorts by page index.
  const validImagePages = useMemo(() => {
    if (previewSource?.kind !== 'images') return []
    return previewSource.assets
      .map((asset, idx) => ({
        key: asset.path || `page-${idx}`,
        pageNumber: idx + 1,
        path: asset.path,
        url: imageAssetUrls[idx] ?? null,
        width: asset.width || null,
        height: asset.height || null,
      }))
      .filter((p) => typeof p.url === 'string')
      .sort((a, b) => a.pageNumber - b.pageNumber)
  }, [previewSource, imageAssetUrls])

  // ── Redesign state: bookmark, siblings, quiz meta, attempts, chrome ─
  const [bookmarked, setBookmarked] = useState(false)
  const [siblings, setSiblings] = useState([])
  // The one read of the linked quiz document, made as this visitor: null
  // while it is in flight, then `{ outcome, isPublished, questionCount }`.
  // See lib/paperQuizReady.js for why "attached" alone is not "available".
  const [quizCheck, setQuizCheck] = useState(null)
  const [quizCheckAttempt, setQuizCheckAttempt] = useState(0)
  const [attempts, setAttempts] = useState([])
  const [shareNote, setShareNote] = useState('')

  // Bookmark state mirrors the hub's `zx_paper_bookmarks` list so a save
  // here shows up as saved back on /papers.
  useEffect(() => {
    setBookmarked(readArray(PAPER_BOOKMARKS_KEY).includes(paperId))
  }, [paperId])

  const toggleBookmark = useCallback(() => {
    setBookmarked((prev) => {
      const next = !prev
      const ids = new Set(readArray(PAPER_BOOKMARKS_KEY))
      if (next) ids.add(paperId)
      else ids.delete(paperId)
      writeJson(PAPER_BOOKMARKS_KEY, [...ids])
      return next
    })
  }, [paperId])

  // Sibling subjects for the same grade+year → prev/next subject nav.
  useEffect(() => {
    if (!paper?.grade || !paper?.year) return
    let cancelled = false
    listPublishedPapers({ grade: paper.grade, year: paper.year })
      .then((rows) => { if (!cancelled) setSiblings(siblingPapers(rows, paper.grade, paper.year)) })
      .catch((err) => console.warn('[PastPaperViewer] siblings failed', err))
    return () => { cancelled = true }
  }, [paper?.grade, paper?.year])

  // Can this visitor open the linked quiz, and how many questions does it
  // hold? Skipped entirely while the quiz is pending — the paper may still
  // carry the id of a quiz that has no questions in it. Until this read
  // settles the page offers no way into the quiz (fail safe).
  useEffect(() => {
    setQuizCheck(null)
    if (!paper || !paperQuizIsAttached(paper)) return undefined
    let cancelled = false
    checkPaperQuiz(paper.quizId)
      .then((result) => { if (!cancelled) setQuizCheck(result) })
      .catch(() => { if (!cancelled) setQuizCheck({ outcome: QUIZ_CHECK.FAILED }) })
    return () => { cancelled = true }
  }, [paper, quizCheckAttempt])
  const retryQuizCheck = useCallback(() => setQuizCheckAttempt((n) => n + 1), [])

  // This learner's timed-practice attempts on this paper (progress panel).
  useEffect(() => {
    if (!currentUser || !paperId) { setAttempts([]); return }
    let cancelled = false
    listMyPaperAttempts(currentUser.uid, { limit: 60 })
      .then((rows) => {
        if (cancelled) return
        setAttempts(rows.filter((a) => a.paperId === paperId && a.status === 'submitted'))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [currentUser, paperId])

  // Has this learner finished this paper's quiz as an exam? The same record
  // the quiz cover's best-score card reads.
  const [quizTaken, setQuizTaken] = useState(false)
  useEffect(() => {
    setQuizTaken(false)
    if (!currentUser || !paperId) return undefined
    let cancelled = false
    listPaperAttempts(currentUser.uid, paperId)
      .then((rows) => { if (!cancelled) setQuizTaken(rows.length > 0) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [currentUser, paperId])

  const handleShare = useCallback(async () => {
    const url = typeof window !== 'undefined' ? window.location.href : `https://zedexams.com/papers/${paperId}`
    const shareData = { title: paper?.title || 'ECZ Past Paper', text: paper?.title, url }
    try {
      if (navigator.share) {
        await navigator.share(shareData)
        return
      }
    } catch { /* user cancelled or share unsupported — fall through to copy */ }
    try {
      await navigator.clipboard.writeText(url)
      setShareNote('Link copied')
      setTimeout(() => setShareNote(''), 2000)
    } catch {
      setShareNote('Could not copy link')
      setTimeout(() => setShareNote(''), 2000)
    }
  }, [paper, paperId])

  // Immersive reading mode is a CSS overlay (see PaperReaderOverlay), not the
  // native Fullscreen API — reliable on iOS Safari + the Capacitor WebView,
  // where element.requestFullscreen() is unsupported or leaves the content
  // frozen and unscrollable.
  const openReader = useCallback(() => setImmersive(true), [])
  const closeReader = useCallback(() => setImmersive(false), [])

  // The loading, error and not-found screens sit on the same papers palette
  // as the paper itself (`papers-proto zs-paper`), so their `theme-*`
  // utilities draw in the learner look instead of the old cream palette.
  if (loading) {
    return (
      <div className="papers-proto zs-paper min-h-screen theme-bg">
        <div className="p-6 max-w-4xl mx-auto space-y-4">
          <Skeleton className="h-10 w-2/3 rounded-md" />
          <Skeleton className="h-6 w-1/3 rounded-md" />
          <Skeleton className="h-96 rounded-radius-md" />
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="papers-proto zs-paper min-h-screen theme-bg flex flex-col items-center justify-center px-4 text-center">
        <div className="text-5xl mb-3">⚠️</div>
        <h1 className="theme-text font-black text-xl">Couldn't load this paper</h1>
        <p className="theme-text-muted text-sm mt-2 max-w-sm">
          Check your connection and try again.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setLoadAttempt((n) => n + 1)}
            className="theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:opacity-90"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => navigate('/papers')}
            className="theme-card border theme-border rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:theme-bg-subtle"
          >
            Back to archive
          </button>
        </div>
      </div>
    )
  }

  if (notFound || !paper) {
    return (
      <div className="papers-proto zs-paper min-h-screen theme-bg flex flex-col items-center justify-center px-4 text-center">
        <div className="text-5xl mb-3">📄</div>
        <h1 className="theme-text font-black text-xl">Paper not found</h1>
        <p className="theme-text-muted text-sm mt-2 max-w-sm">
          This past paper may have been moved or unpublished.
        </p>
        <button
          type="button"
          onClick={() => navigate('/papers')}
          className="mt-6 theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:opacity-90"
        >
          Back to archive
        </button>
      </div>
    )
  }

  const subjectInfo = subjectMeta(paper.subject)
  const subjectLabel = subjectInfo.fullLabel
  const SubjectIcon = subjectInfo.Icon
  // Two questions, in order. Is a quiz attached at all — derived rather than
  // `Boolean(paper.quizId)`, because the Studio's Quiz step is optional and a
  // live paper can carry the id of a quiz marked 'pending' (see
  // pastPaperQuizStatus.js)? And can THIS visitor open it — the quiz may be
  // switched off while it is checked (lib/paperQuizReady.js)? The start
  // button exists only when both are yes.
  const quizState = resolvePaperQuizState({ attached: paperQuizIsAttached(paper), check: quizCheck })
  const quizReady = mayStartPaperQuiz(quizState)
  const timedExamAvailable = Boolean(currentUser)
  const answersAvailable = Boolean(markSchemeSource)

  // Total page count for the info card — image papers count assets, PDF
  // papers fall back to a stored value when present.
  const totalPages = previewSource?.kind === 'images'
    ? previewSource.assets.length
    : (paper.totalPages || null)

  // Prev / next subject within the same grade + year.
  const siblingIndex = siblings.findIndex((s) => s.id === paperId)
  const prevSibling = siblingIndex > 0 ? siblings[siblingIndex - 1] : null
  const nextSibling = siblingIndex >= 0 && siblingIndex < siblings.length - 1 ? siblings[siblingIndex + 1] : null
  const subjectsBackTo = `/papers?grade=${paper.grade}&year=${paper.year}`

  // Progress stats from timed-practice attempts (existing paperAttempts).
  const attemptCount = attempts.length
  const bestTime = attempts.reduce((min, a) => {
    const s = Number(a.elapsedSeconds)
    return Number.isFinite(s) && (min == null || s < min) ? s : min
  }, null)
  const avgTime = attemptCount
    ? Math.round(attempts.reduce((sum, a) => sum + (Number(a.elapsedSeconds) || 0), 0) / attemptCount)
    : null

  // Whether the sticky-bar / tab Download buttons have a file to save.
  const canDownloadPaper = previewSource?.kind === 'pdf'
    || (previewSource?.kind === 'images' && (previewSource.assets?.length || 0) > 0)

  // Whether the floating glass page-navigation dock is on screen — true
  // whenever the visible tab is showing a PDF. Both formats now scroll
  // vertically; the dock survives on PDFs because it is the only way to
  // jump to a page (image papers have no thumbnail sheet).
  const dockActive = Boolean(currentUser) && (
    (activeTab === 'questionPaper' && previewSource?.kind === 'pdf')
    || (activeTab === 'answers' && markSchemeSource?.kind === 'pdf')
  )

  return (
    <div
      // `zs-paper` puts the page on the Z-Study look (zStudyPaperPage.css),
      // and also reserves room at the foot of the page for the WhatsApp help
      // button a signed-out visitor sees in the bottom-right corner.
      className="papers-proto zs-paper min-h-screen theme-bg flex flex-col overflow-x-clip"
      // Reserve space under the content so the fixed dock never permanently
      // covers the panels / footer at the end of the page.
      style={dockActive ? { paddingBottom: 'calc(112px + env(safe-area-inset-bottom))' } : undefined}
    >
      <SeoHelmet
        title={paper.title}
        description={`${paper.examBoard || 'ECZ'} Grade ${paper.grade} ${subjectLabel} ${paper.year} past paper${paper.paperNumber ? `, Paper ${paper.paperNumber}` : ''}.`}
        path={`/papers/${paperId}${paper.slug ? `/${paper.slug}` : ''}`}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'LearningResource',
          name: paper.title,
          educationalLevel: `Grade ${paper.grade}`,
          learningResourceType: 'Exam',
          inLanguage: 'en',
          about: subjectLabel,
          provider: {
            '@type': 'Organization',
            name: paper.examBoard || 'Examinations Council of Zambia',
          },
          publisher: { '@type': 'Organization', name: 'ZedExams' },
          datePublished: paper.year ? `${paper.year}-01-01` : undefined,
          url: `https://zedexams.com/papers/${paperId}`,
        }}
      />

      {/* Sticky top: back + breadcrumb, then a persistent action bar */}
      <div className="sticky top-0 z-20 zs-paper-bar">
        <div className="max-w-6xl mx-auto px-3 sm:px-4">
          <div className="flex items-center gap-1.5 h-12 text-[13px] font-bold theme-text-muted">
            <Link
              to={subjectsBackTo}
              aria-label="Back to subjects"
              className="inline-flex items-center justify-center w-11 h-11 -ml-2 rounded-full hover:theme-bg-subtle theme-text"
            >
              <ArrowLeft size={18} strokeWidth={2.4} />
            </Link>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0">
              <Link to="/papers" className="hover:theme-text whitespace-nowrap">Grade {paper.grade}</Link>
              <ChevronRight size={12} strokeWidth={2.8} className="flex-shrink-0" />
              <Link to={subjectsBackTo} className="hover:theme-text whitespace-nowrap">{paper.year}</Link>
              <ChevronRight size={12} strokeWidth={2.8} className="flex-shrink-0" />
              <span className="theme-text font-black truncate" aria-current="page">{subjectLabel}</span>
            </nav>
          </div>

          {/* Sticky action bar — one row of pills that scrolls sideways on a
              phone, full-bleed with padded ends, and fades at the right edge
              (papers-chiprow) so a pill past the edge reads as "more this
              way" rather than as a pill cut off. The quiz is NOT here: the
              quiz card is the one way in (see PaperQuizPanel). */}
          <div className="papers-chiprow flex items-center gap-2 pb-2 overflow-x-auto no-scrollbar -mx-3 px-3 sm:-mx-4 sm:px-4">
            {canDownloadPaper && (
              <button
                type="button"
                onClick={toggleSaveOffline}
                disabled={downloading}
                aria-pressed={savedOffline}
                className="zs-paper-chip"
              >
                <Download size={16} strokeWidth={2.4} /> {downloading ? 'Saving…' : savedOffline ? 'Saved offline' : 'Save offline'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleBookmark}
              aria-pressed={bookmarked}
              className="zs-paper-chip"
            >
              <BookmarkSquareIcon size={16} strokeWidth={bookmarked ? 2.6 : 2.2} /> {bookmarked ? 'Saved' : 'Bookmark'}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="zs-paper-chip"
            >
              <Upload size={16} strokeWidth={2.4} /> {shareNote || 'Share'}
            </button>
            {previewSource && (
              <button
                type="button"
                onClick={openReader}
                className="zs-paper-chip"
              >
                <Maximize2 size={16} strokeWidth={2.4} /> Fullscreen
              </button>
            )}
          </div>
          {canDownloadPaper && (
            <p className="pb-2 text-[13px] font-bold theme-text-muted">
              Save it to open this paper in the app without internet.
            </p>
          )}
        </div>
      </div>

      <div className="flex-1 theme-bg max-w-6xl w-full mx-auto px-3 sm:px-4 py-4 sm:py-6">
        {/* Title block */}
        <section className="mb-4">
          <div className="flex items-start gap-3">
            <div className={`hidden sm:grid flex-shrink-0 w-14 h-14 rounded-2xl place-items-center ${subjectInfo.tile}`}>
              <SubjectIcon size={28} strokeWidth={2.1} />
            </div>
            <div className="min-w-0">
              <h1 className="theme-text font-display font-black text-2xl sm:text-3xl leading-tight">
                Grade {paper.grade} {subjectLabel}
              </h1>
              {/* The source badge sits with the title, not in a details panel
                  further down: "is this the real exam or a mock?" is the first
                  thing a learner needs from this page, and the answer must not
                  be something they have to scroll for. */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {paperSourceLabel(paper.source) && (
                  <PaperSourceBadge
                    label={paperSourceLabel(paper.source)}
                    isOfficial={isOfficialSource(paper.source)}
                  />
                )}
                <p className="theme-text-muted text-sm font-bold">
                  {[paper.session, paper.year, paperNumberLabel(paper.paperNumber)]
                    .filter(Boolean).join(' · ')}
                </p>
              </div>
              {paper.description && (
                <p className="theme-text text-sm mt-3 leading-relaxed max-w-3xl">{paper.description}</p>
              )}
            </div>
          </div>
        </section>

        {/* Phones and tablets: the quiz card sits right under the title, so
            the page's one start button is on screen when it opens — not
            below every page of the paper, and not a floating button over
            it. Desktop has the same card at the top of the sticky rail. */}
        <div className="lg:hidden mb-4">
          <PaperQuizPanel
            paper={paper}
            paperId={paperId}
            quizState={quizState}
            quizCheck={quizCheck}
            onRetryCheck={retryQuizCheck}
            carryOnMode={carryOnMode}
          />
        </div>

        {downloadError && (
          <p role="alert" className="text-sm font-bold text-[var(--danger-fg)] mb-3">
            {downloadError}
            {downloadFallbackUrl && (
              <>
                {' '}
                <a
                  href={downloadFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline theme-accent-text"
                >
                  Open it in a new tab
                </a>
                {' '}instead.
              </>
            )}
          </p>
        )}

        {/* Three-pane on desktop: viewer ~70% + right rail */}
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:items-start">
          <div className="min-w-0 space-y-4">
        {!currentUser ? (
          <section className="zs-paper-card p-6 text-center">
            <h2 className="theme-text font-black text-base">Sign in to read the paper here</h2>
            <p className="theme-text-muted text-sm mt-2 max-w-md mx-auto">
              Past papers are available to ZedExams members. Creating an
              account is free and takes under a minute.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                to={`/login?next=/papers/${paperId}`}
                className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 min-h-[44px] inline-flex items-center text-sm font-black hover:opacity-90"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="theme-card border theme-border rounded-full px-4 py-2 min-h-[44px] inline-flex items-center text-sm font-black hover:theme-bg-subtle"
              >
                Create free account
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Question Paper / Answers tabs */}
            <div role="tablist" aria-label="Paper sections" className="flex gap-2 border-b theme-border">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'questionPaper'}
                onClick={() => requestTabChange('questionPaper')}
                className={`px-4 py-2.5 text-[15px] font-black rounded-t-md min-h-[44px] transition-colors ${
                  activeTab === 'questionPaper'
                    ? 'theme-text border-b-2 border-current'
                    : 'theme-text-muted hover:theme-text'
                }`}
              >
                Question Paper
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'answers'}
                onClick={() => requestTabChange('answers')}
                className={`px-4 py-2.5 text-[15px] font-black rounded-t-md min-h-[44px] transition-colors inline-flex items-center gap-2 ${
                  activeTab === 'answers'
                    ? 'theme-text border-b-2 border-current'
                    : 'theme-text-muted hover:theme-text'
                }`}
              >
                Answers
                {answersAvailable ? (
                  <span
                    aria-hidden="true"
                    className="inline-block w-2 h-2 rounded-full bg-emerald-500"
                    title="Answers available"
                  />
                ) : (
                  <span className="text-[13px] font-bold bg-[var(--warning-bg)] text-[var(--warning-fg)] rounded-full px-2 py-0.5">
                    Soon
                  </span>
                )}
              </button>
            </div>

            {answersConfirmOpen && (
              <AnswersConfirmDialog
                onCancel={() => setAnswersConfirmOpen(false)}
                onConfirm={confirmRevealAnswers}
              />
            )}

            {activeTab === 'questionPaper' && (
              <section aria-labelledby="question-paper-tab">
                {!previewSource && (
                  <div className="theme-card border theme-border rounded-radius-md p-6 text-center text-sm theme-text-muted">
                    No paper file has been attached yet.
                  </div>
                )}

                {previewSource?.kind === 'pdf' && (
                  paperUrlError ? (
                    <div className="theme-card border theme-border rounded-radius-md h-[70vh] flex flex-col items-center justify-center gap-3 text-center px-4">
                      <div className="text-4xl">⚠️</div>
                      <p className="theme-text font-black text-base">Couldn't load this paper</p>
                      <p className="theme-text-muted text-sm max-w-sm">Check your connection and try again.</p>
                      <button
                        type="button"
                        onClick={() => setPaperUrlAttempt((n) => n + 1)}
                        className="theme-accent-fill theme-on-accent rounded-full px-5 py-2.5 min-h-[44px] text-sm font-black hover:opacity-90"
                      >
                        Try again
                      </button>
                    </div>
                  ) : paperUrlLoading || !paperUrl ? (
                    <div className="theme-card border theme-border rounded-radius-md h-[70vh] flex flex-col items-center justify-center gap-3 theme-text-muted text-sm">
                      <Skeleton className="w-40 h-56 rounded-radius-md" />
                      <span className="font-bold">Preparing your paper…</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={openReader}
                          className="inline-flex items-center gap-1.5 theme-card border theme-border rounded-full px-4 py-2 min-h-[44px] text-[13px] font-black hover:theme-bg-subtle"
                        >
                          <Maximize2 size={14} strokeWidth={2.4} /> Read fullscreen
                        </button>
                        <button
                          type="button"
                          onClick={toggleSaveOffline}
                          disabled={downloading}
                          className="theme-card border theme-border rounded-full px-4 py-2 min-h-[44px] text-[13px] font-black hover:theme-bg-subtle disabled:opacity-60"
                        >
                          {downloading ? '⏳ Saving…' : savedOffline ? '✓ Saved offline' : `Save offline${previewSource.size ? ` (${formatBytes(previewSource.size)})` : ''}`}
                        </button>
                      </div>
                      <FullBleed>
                        <Suspense fallback={<PaperOutline />}>
                          <PdfPageStream
                            url={paperUrl}
                            title={paper.title}
                            storageKey={`paper-pdf-page:${paperId}`}
                            syncHash
                          />
                        </Suspense>
                      </FullBleed>
                    </div>
                  )
                )}

                {previewSource?.kind === 'images' && (
                  <FullBleed>
                    <PageImageList
                      pages={validImagePages}
                      totalPages={previewSource.assets.length}
                      loading={imageAssetsLoading}
                      loadedPages={loadedPages}
                      failedPages={failedPages}
                      retryNonces={retryNonces}
                      dataSaver={dataSaver}
                      syncHash
                      progressKey={`paper-progress:${paperId}`}
                      onLoad={handleImageLoad}
                      onError={handleImageError}
                      onRetry={handleRetryPage}
                    />
                  </FullBleed>
                )}
              </section>
            )}

            {activeTab === 'answers' && (
              <section aria-labelledby="answers-tab">
                {answersAvailable ? (
                  <AnswersPanel
                    source={markSchemeSource}
                    paperId={paperId}
                    offlineVersion={offlineVersion}
                    paperTitle={paper.title}
                    onDownload={toggleSaveOffline}
                    downloading={downloading}
                    saved={savedOffline}
                  />
                ) : (
                  <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
                    <p className="theme-text font-black text-base">Answers coming soon.</p>
                    <p className="theme-text-muted text-sm mt-2">
                      We're still preparing the answer key for this paper. Check back soon.
                    </p>
                  </div>
                )}
              </section>
            )}

          </>
        )}
          </div>

          {/* Right rail — desktop only, sticky */}
          <aside className="hidden lg:block lg:sticky lg:top-28 space-y-4">
            <PaperPanels
              paper={paper}
              paperId={paperId}
              quizState={quizState}
              quizCheck={quizCheck}
              onRetryCheck={retryQuizCheck}
              carryOnMode={carryOnMode}
              subjectLabel={subjectLabel}
              totalPages={totalPages}
              timedExamAvailable={timedExamAvailable}
              attemptCount={attemptCount}
              bestTime={bestTime}
              avgTime={avgTime}
              quizTaken={quizTaken}
            />
          </aside>
        </div>

        {/* Panels stacked below the viewer on phone / tablet */}
        <div className="lg:hidden mt-5 space-y-4">
          {/* The quiz card is already under the title on these widths. */}
          <PaperPanels
            paper={paper}
            paperId={paperId}
            showQuiz={false}
            quizState={quizState}
            quizCheck={quizCheck}
            subjectLabel={subjectLabel}
            totalPages={totalPages}
            timedExamAvailable={timedExamAvailable}
            attemptCount={attemptCount}
            bestTime={bestTime}
            avgTime={avgTime}
            quizTaken={quizTaken}
          />
        </div>

        {/* Subject navigation — Prev / Back to subjects / Next */}
        <SubjectNav prev={prevSibling} next={nextSibling} backTo={subjectsBackTo} />
      </div>

      {/* The dock owns the bottom edge in PDF mode; back-to-top is only
          needed for the long vertical scroll of image papers. */}
      {!dockActive && <BackToTopFab />}

      {/* Immersive reading mode — a CSS overlay (not the native Fullscreen
          API) so it scrolls + exits reliably on iOS and the Capacitor app.
          Shows the question paper, whose URLs are already resolved above. */}
      {immersive && previewSource && (
        <Suspense fallback={null}>
          <PaperReaderOverlay
            title={`Grade ${paper.grade} ${subjectLabel} · ${paper.year}`}
            subtitle={[paperSourceLabel(paper.source), paper.examBoard || 'ECZ'].filter(Boolean).join(' · ')}
            onClose={closeReader}
            onDownload={canDownloadPaper ? toggleSaveOffline : null}
            downloading={downloading}
            saved={savedOffline}
            /* The quiz takes the place of the reader's own history entry, so
               back from the quiz is the paper and nothing is left behind. */
            onStartQuiz={quizReady ? () => {
              navigate(quizHref, { replace: Boolean(window.history.state?.paperReader) })
            } : null}
            startQuizLabel={carryOnMode ? 'Carry on quiz' : 'Start Quiz'}
          >
            {previewSource.kind === 'pdf' && (
              paperUrlError ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center px-4">
                  <p className="theme-text-muted text-sm">Couldn't load this paper. Check your connection and try again.</p>
                  <button
                    type="button"
                    onClick={() => setPaperUrlAttempt((n) => n + 1)}
                    className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 min-h-[44px] text-[13px] font-black hover:opacity-90"
                  >
                    Try again
                  </button>
                </div>
              ) : paperUrl ? (
                // Same flow container the image stack uses below: the
                // reader overlay owns the scrolling, the stream just flows.
                <div className="mx-auto max-w-[1100px] w-full px-1 sm:px-3 py-4">
                  <PdfPageStream
                    url={paperUrl}
                    title={paper.title}
                    storageKey={`paper-pdf-page:${paperId}`}
                    overlay
                  />
                </div>
              ) : (
                <PaperOutline />
              )
            )}
            {previewSource.kind === 'images' && (
              <div className="mx-auto max-w-[1100px] w-full px-1 sm:px-3 py-4">
                <PageImageList
                  pages={validImagePages}
                  totalPages={previewSource.assets.length}
                  loading={imageAssetsLoading}
                  loadedPages={loadedPages}
                  failedPages={failedPages}
                  retryNonces={retryNonces}
                  dataSaver={dataSaver}
                  progressKey={`paper-progress:${paperId}`}
                  onLoad={handleImageLoad}
                  onError={handleImageError}
                  onRetry={handleRetryPage}
                  /* Inside the reader overlay (z-60) — lifts the zoom pill
                     above it, exactly as PdfPageStream's `overlay` does. */
                  overlay
                />
              </div>
            )}
          </PaperReaderOverlay>
        </Suspense>
      )}
    </div>
  )
}

