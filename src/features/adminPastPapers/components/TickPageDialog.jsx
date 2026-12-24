/**
 * Tick-on-the-paper authoring (Past Paper Studio → Quiz step).
 *
 * For papers that are mostly pictures (ECZ Special Papers), the learner answers
 * on the page exactly as printed: a ring over each printed option letter. This
 * dialog is where an admin sets that up — pick a page, click each printed
 * letter in order (A, B, C, …), say which one is right, add the question. The
 * page image is uploaded once and every question on it shares it.
 *
 * Nothing here marks anything: a saved question is an ordinary multiple-choice
 * question (options A–D, `correctAnswer` = the index) that also carries its
 * ring positions. See src/utils/tickPageCore.js for why.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import useFocusTrap from '../../../hooks/useFocusTrap'
import {
  TICK_DEFAULT_ZONES, TICK_DEFAULT_ZONE_SIZE, TICK_MAX_ZONES, TICK_MIN_ZONES,
  alignAxis, snapPoint, tickDraftProblems, tickLetter, tidyZones,
} from '../../../utils/tickPageCore'
import { openPaperPages } from '../lib/paperFigureAttach'
import { appendTickQuestions, existingTickPageUrls, tickPageKey, uploadTickPage } from '../services/tickPageService'

const btn = 'rounded-full px-4 py-2 text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed'
const btnPrimary = `${btn} theme-accent-fill theme-on-accent hover:opacity-90`
const btnGhost = `${btn} theme-card border-2 theme-border theme-text hover:theme-bg-subtle`

/** A finger has no Alt key and does not click, so the words follow the device. */
const hasMouse = () => typeof window !== 'undefined'
  && Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches)

const questions = (n) => (n === 1 ? '1 question' : `${n} questions`)

export default function TickPageDialog({ paperId, quizId, uid, assets, localFiles, onClose, onSaved }) {
  const [source, setSource] = useState(null)        // { numPages, render }
  const [loadError, setLoadError] = useState('')
  const [page, setPage] = useState(1)
  const [pageUrl, setPageUrl] = useState('')
  const [rendering, setRendering] = useState(false)
  const blobs = useRef({})                          // page → Blob, kept for the single upload
  const imgRef = useRef(null)

  const [count, setCount] = useState(TICK_DEFAULT_ZONES)
  const [zones, setZones] = useState([])
  const [correctIndex, setCorrectIndex] = useState(null)
  const [zoneSize, setZoneSize] = useState(TICK_DEFAULT_ZONE_SIZE)
  const [showLetters, setShowLetters] = useState(false)   // off: the marks sit on the page with nothing written beside them
  const [zoneShape, setZoneShape] = useState('box')   // a small box beside the letter hides nothing
  const [number, setNumber] = useState('')
  const [topic, setTopic] = useState('')            // kept between questions — a page is usually one topic
  const [guide, setGuide] = useState(null)             // { x, y } fractions while a snap is showing
  const drag = useRef(null)
  const [drafts, setDrafts] = useState([])          // [{ number, page, zones, zoneSize, correctIndex }]
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [zoomed, setZoomed] = useState(false)
  // What the open question is about: 'close', or { page } to go to.
  const [asking, setAsking] = useState(null)
  const [mouse] = useState(hasMouse)
  const tap = mouse ? 'Click' : 'Tap'
  const panelRef = useRef(null)

  // Marks on the page that were not added yet are a question somebody started.
  const unsaved = drafts.length + (zones.length ? 1 : 0)
  function askClose() {
    if (saving) return
    if (unsaved) setAsking('close')
    else onClose()
  }
  function goToPage(next) {
    setPage(next)
    setZones([])
    setCorrectIndex(null)
  }
  // Escape is also what the Android back button sends to an open dialog.
  useFocusTrap(panelRef, { active: !asking, onEscape: askClose })

  // Open the paper's pages once.
  useEffect(() => {
    let live = true
    openPaperPages({ assets, localFiles, paperId })
      .then((s) => {
        if (!live) return
        if (!s.numPages) setLoadError('This paper has no question pages uploaded yet.')
        else setSource(s)
      })
      .catch((err) => {
        console.error('[TickPageDialog] opening the paper failed', err)
        if (live) setLoadError('The paper could not be opened. Close this, check your connection and try again.')
      })
    return () => { live = false }
  }, [assets, localFiles, paperId])

  // Render the chosen page (cached as a Blob so the upload reuses it).
  useEffect(() => {
    if (!source) return undefined
    let live = true
    let objectUrl = ''
    // Take the last page off the screen at once, so a letter is never placed on
    // one page and saved against another.
    setPageUrl('')
    setRendering(true)
    setError('')
    ;(async () => {
      try {
        const cache = blobs.current
        let blob = cache[page]
        if (!blob) {
          blob = await source.render(page)
          cache[page] = blob
        }
        if (!live) return
        objectUrl = URL.createObjectURL(blob)
        setPageUrl(objectUrl)
      } catch (err) {
        console.error('[TickPageDialog] drawing the page failed', page, err)
        if (live) setError(`Page ${page} could not be shown. Choose another page, or close this and try again.`)
      } finally {
        if (live) setRendering(false)
      }
    })()
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [source, page])

  const problems = useMemo(
    () => tickDraftProblems({ placed: zones.length, count, correctIndex }),
    [zones.length, count, correctIndex],
  )
  // Letters can go down only once the chosen page is the one on screen.
  const pageReady = Boolean(pageUrl) && !rendering
  const onThisPage = drafts.filter((d) => d.page === page)

  /** The pointer's place on the page as 0–1 fractions, plus the page's shape. */
  function pageFraction(e) {
    const img = imgRef.current
    if (!img) return null
    const r = img.getBoundingClientRect()
    if (!r.width || !r.height) return null
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
      inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom,
      aspect: r.width / r.height,
    }
  }

  // Marks fall into line with the ones already placed. Hold Alt to place freely.
  function snapped(pt, others, e) {
    if (e.altKey) return { x: pt.x, y: pt.y, snappedX: false, snappedY: false }
    return snapPoint(pt, others, { aspect: pt.aspect, axis: alignAxis(others, pt.aspect) })
  }

  function placeCircle(e) {
    if (!pageReady || zones.length >= count) return
    const pt = pageFraction(e)
    if (!pt || !pt.inside) return
    const sn = snapped(pt, zones, e)
    setZones((z) => [...z, { x: sn.x, y: sn.y }])
  }

  function startDrag(e, index) {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { index }
  }
  function moveDrag(e) {
    if (!drag.current) return
    const pt = pageFraction(e)
    if (!pt) return
    const { index } = drag.current
    const sn = snapped(pt, zones.filter((_, k) => k !== index), e)
    setZones((z) => z.map((m, k) => (k === index ? { x: sn.x, y: sn.y } : m)))
    setGuide({ x: sn.snappedX ? sn.x : null, y: sn.snappedY ? sn.y : null })
  }
  function endDrag() {
    drag.current = null
    setGuide(null)
  }
  function tidyUp() {
    const r = imgRef.current?.getBoundingClientRect()
    setZones((z) => tidyZones(z, r?.width && r?.height ? r.width / r.height : 1))
  }

  function changeCount(n) {
    setCount(n)
    setZones((z) => z.slice(0, n))
    setCorrectIndex((c) => (c != null && c >= n ? null : c))
  }

  function addQuestion() {
    if (problems.length || !pageReady) return
    const n = Number(number)
    setDrafts((d) => [...d, {
      number: Number.isInteger(n) && n >= 1 ? n : null,
      page, zones, zoneSize, zoneShape, correctIndex,
      topic: topic.trim(),
    }])
    setZones([])
    setCorrectIndex(null)
    setNumber(Number.isInteger(n) && n >= 1 ? String(n + 1) : '')
  }

  async function saveAll() {
    if (!drafts.length || saving) return
    setSaving(true)
    setError('')
    try {
      const known = await existingTickPageUrls(quizId).catch(() => ({}))
      const urls = {}
      for (const p of [...new Set(drafts.map((d) => d.page))]) {
        // Already uploaded for this quiz, from this same file: use that one.
        const uploaded = known[tickPageKey(source.sourcePath(p), p)]
          || await uploadTickPage({ uid, paperId, page: p, blob: blobs.current[p] || await source.render(p) })
        Object.assign(urls, { [p]: uploaded })
      }
      const res = await appendTickQuestions({
        quizId,
        drafts: drafts.map((d) => ({
          ...d,
          imageUrl: urls[d.page],
          sourcePath: source.sourcePath(d.page),
          imageAlt: `Page ${d.page} of the paper`,
        })),
      })
      onSaved?.(res)
      onClose()
    } catch (err) {
      console.error('[TickPageDialog] save failed', err)
      setError('The questions were not saved. They are still here: check your connection and press Save again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    // Above the site header (60) and the phone dock (70), below the questions it asks (100).
    <div className="fixed inset-0 z-[95] bg-black/60 flex items-start justify-center overflow-y-auto p-3" role="dialog" aria-modal="true" aria-label="Tick on the paper questions">
      <div ref={panelRef} tabIndex={-1} className="theme-card border theme-border rounded-radius-md w-full max-w-4xl my-4 p-4 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <p className="theme-accent-text font-black text-xs uppercase tracking-widest">Tick on the paper</p>
            <p className="theme-text-muted text-sm">
              Learners tick their answer on the printed page. {tap} beside each
              printed letter in order, A first, then choose the correct one.
            </p>
          </div>
          <button type="button" onClick={askClose} className={btnGhost} disabled={saving}>Close</button>
        </div>

        {loadError && <p className="text-sm font-bold text-red-700">{loadError}</p>}
        {!source && !loadError && <p className="theme-text-muted text-sm">Opening the paper…</p>}

        {source && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-black theme-text">
                Page
                <select
                  value={page}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    if (zones.length) setAsking({ page: next })
                    else goToPage(next)
                  }}
                  className="block mt-1 rounded-lg border theme-border theme-card px-2 py-2 text-sm"
                >
                  {Array.from({ length: source.numPages }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>Page {n}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-black theme-text">
                Topic (optional)
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value.slice(0, 80))}
                  placeholder="e.g. Patterns"
                  className="block mt-1 w-40 rounded-lg border theme-border theme-card px-2 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-black theme-text">
                Question number
                <input
                  value={number}
                  onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  inputMode="numeric"
                  placeholder="e.g. 8"
                  className="block mt-1 w-24 rounded-lg border theme-border theme-card px-2 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-black theme-text">
                Options
                <select
                  value={count}
                  onChange={(e) => changeCount(Number(e.target.value))}
                  className="block mt-1 rounded-lg border theme-border theme-card px-2 py-2 text-sm"
                >
                  {Array.from({ length: TICK_MAX_ZONES - TICK_MIN_ZONES + 1 }, (_, i) => TICK_MIN_ZONES + i).map((n) => (
                    <option key={n} value={n}>{n} ({tickLetter(0)}–{tickLetter(n - 1)})</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-black theme-text">
                Mark shape
                <select
                  value={zoneShape}
                  onChange={(e) => setZoneShape(e.target.value)}
                  className="block mt-1 rounded-lg border theme-border theme-card px-2 py-2 text-sm"
                >
                  <option value="box">Small box (beside the letter)</option>
                  <option value="circle">Circle</option>
                </select>
              </label>
              <label className="text-xs font-black theme-text flex items-center gap-2 pb-2">
                <input type="checkbox" checked={showLetters} onChange={(e) => setShowLetters(e.target.checked)} />
                Show A/B/C/D beside marks
              </label>
              <label className="text-xs font-black theme-text">
                Mark size
                <input
                  type="range" min="1.5" max="14" step="0.5"
                  value={Math.round(zoneSize * 1000) / 10}
                  onChange={(e) => setZoneSize(Number(e.target.value) / 100)}
                  className="block mt-2"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button type="button" className={btnGhost} aria-pressed={zoomed} onClick={() => setZoomed((z) => !z)} disabled={!pageUrl}>
                {zoomed ? 'Make the page smaller' : 'Make the page bigger'}
              </button>
            </div>
            <div className={`rounded-lg border theme-border bg-white ${zoomed ? 'overflow-auto max-h-[65vh]' : 'overflow-hidden'}`}>
              <div className="relative select-none" style={{ width: zoomed ? '200%' : '100%', cursor: zones.length < count ? 'crosshair' : 'default' }}>
                {pageUrl && (
                  <img
                    ref={imgRef}
                    src={pageUrl}
                    alt={`Page ${page}`}
                    draggable={false}
                    onClick={placeCircle}
                    className="block w-full h-auto"
                  />
                )}
                {/* Already-added questions on this page, faint, so you can see what is done. */}
                {onThisPage.flatMap((d, di) => d.zones.map((z, i) => (
                  <Ring key={`d${di}-${i}`} z={z} size={d.zoneSize} shape={d.zoneShape} letter="" tone={i === d.correctIndex ? 'done-right' : 'done'} />
                )))}
                {guide?.x != null && (
                  <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: `${guide.x * 100}%`, borderLeft: '1px dashed #7c3aed', pointerEvents: 'none' }} />
                )}
                {guide?.y != null && (
                  <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: `${guide.y * 100}%`, borderTop: '1px dashed #7c3aed', pointerEvents: 'none' }} />
                )}
                {zones.map((z, i) => (
                  <Ring
                    key={i} z={z} size={zoneSize} shape={zoneShape}
                    letter={showLetters ? tickLetter(i) : ''}
                    tone={i === correctIndex ? 'right' : 'draft'}
                    grab={{ onDown: (e) => startDrag(e, i), onMove: moveDrag, onUp: endDrag }}
                  />
                ))}
              </div>
              {rendering && <p className="p-2 text-xs text-gray-600">Opening the page…</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black theme-text mr-1">Correct answer:</span>
              {Array.from({ length: count }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={correctIndex === i}
                  onClick={() => setCorrectIndex(i)}
                  className={`${btn} border-2 ${correctIndex === i ? 'bg-green-600 border-green-600 text-white' : 'theme-card theme-border theme-text'}`}
                >
                  {tickLetter(i)}
                </button>
              ))}
              <span className="flex-1" />
              <button type="button" className={btnGhost} onClick={tidyUp} disabled={zones.length < 2} title="Make the marks perfectly straight and evenly spaced">Tidy up</button>
              <button type="button" className={btnGhost} onClick={() => setZones((z) => z.slice(0, -1))} disabled={!zones.length}>Undo last mark</button>
              <button type="button" className={btnGhost} onClick={() => { setZones([]); setCorrectIndex(null) }} disabled={!zones.length}>Clear</button>
              <button type="button" className={btnPrimary} onClick={addQuestion} disabled={problems.length > 0 || !pageReady}>Add question</button>
            </div>
            {problems.length > 0 && zones.length > 0 && (
              <p className="text-xs font-bold text-amber-700">{problems[0]}</p>
            )}
            {zones.length > 0 && (
              <p className="text-xs theme-text-muted">
                Drag a mark to move it. It lines up with the others by itself{mouse ? ' (hold Alt to place it freely)' : ''}.
              </p>
            )}
            {!zones.length && (
              <p className="text-xs theme-text-muted">
                {tap} just beside the printed letter “{tickLetter(0)}” to put its mark there, then the next
                letter in order. The marks line up by themselves{mouse ? ' (hold Alt to place one freely)' : ''}.
                “Tidy up” makes them all straight and evenly spaced.
              </p>
            )}

            {drafts.length > 0 && (
              <div className="rounded-lg border theme-border p-3 space-y-2">
                <p className="text-xs font-black theme-text">Ready to save ({drafts.length})</p>
                <ul className="space-y-1">
                  {drafts.map((d, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm theme-text">
                      <span className="font-black">{d.number ? `Question ${d.number}` : 'Question'}</span>
                      <span className="theme-text-muted">· page {d.page} · {d.zones.length} options · answer {tickLetter(d.correctIndex)}</span>
                      <button
                        type="button"
                        className="ml-auto text-xs font-bold text-red-700"
                        onClick={() => setDrafts((all) => all.filter((_, k) => k !== i))}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-xs theme-text-muted">
                  They go after the questions the quiz already has, in number order.
                  You can move them in the quiz editor.
                </p>
              </div>
            )}
          </>
        )}

        {error && <p className="text-sm font-bold text-red-700" role="alert">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={askClose} disabled={saving}>Cancel</button>
          <button type="button" className={btnPrimary} onClick={saveAll} disabled={!drafts.length || saving}>
            {saving ? 'Saving…' : drafts.length ? `Save ${questions(drafts.length)}` : 'Save questions'}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={asking === 'close'}
        title={`Leave without saving ${questions(unsaved)}?`}
        message="The marks you placed are lost if you leave now."
        confirmLabel="Leave"
        cancelLabel="Stay here"
        emphasis="cancel"
        onConfirm={onClose}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={Boolean(asking?.page)}
        title={`Go to page ${asking?.page}?`}
        message={`The marks on page ${page} are not a question yet, so they are cleared. To keep them, stay and press “Add question” first.`}
        confirmLabel={`Go to page ${asking?.page}`}
        cancelLabel="Stay on this page"
        emphasis="cancel"
        onConfirm={() => { goToPage(asking.page); setAsking(null) }}
        onCancel={() => setAsking(null)}
      />
      <LeaveGuard
        when={unsaved > 0 && !saving}
        up="/admin/papers"
        title={`Leave without saving ${questions(unsaved)}?`}
        message="The marks you placed are lost if you leave now."
      />
    </div>
  )
}

function Ring({ z, size, shape = 'circle', letter, tone, grab = null }) {
  const palette = {
    draft: { border: '#7c3aed', bg: 'rgba(124,58,237,.12)', ink: '#7c3aed' },
    right: { border: '#0a7d4b', bg: 'rgba(10,125,75,.25)', ink: '#0a7d4b' },
    done: { border: 'rgba(100,100,100,.5)', bg: 'rgba(100,100,100,.08)', ink: '#666' },
    'done-right': { border: 'rgba(10,125,75,.55)', bg: 'rgba(10,125,75,.12)', ink: '#0a7d4b' },
  }[tone]
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'absolute', left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${size * 100}%`,
        aspectRatio: '1', transform: 'translate(-50%, -50%)', borderRadius: shape === 'box' ? 3 : '50%', pointerEvents: 'none',
        minWidth: 8, border: `2px solid ${palette.border}`, background: 'transparent',
      }}
    >
      {grab && (
        <span
          onPointerDown={grab.onDown}
          onPointerMove={grab.onMove}
          onPointerUp={grab.onUp}
          onPointerCancel={grab.onUp}
          style={{ position: 'absolute', inset: -9, cursor: 'grab', pointerEvents: 'auto', touchAction: 'none' }}
        />
      )}
      {letter ? <span style={{ position: 'absolute', top: -15, left: '100%', marginLeft: 1, font: '700 10px system-ui', color: palette.ink, background: '#fff', padding: '0 3px', borderRadius: 3 }}>
        {letter}
      </span> : null}
    </span>
  )
}
