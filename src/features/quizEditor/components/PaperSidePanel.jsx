/**
 * PaperSidePanel — the source paper, shown beside the questions.
 *
 * Typing a past paper in by hand means reading the paper for every question.
 * Before this the paper only opened as a PDF in another tab. This panel draws
 * one page at a time with the same page provider "Crop from page" uses
 * (lib/paperPageProvider.js), so the paper is downloaded once for both.
 *
 * Layout:
 *   - from 1280px (xl) it is docked on the right; the editor makes room for
 *     it with the `--quiz-paper-panel-w` variable EditQuizV2 sets;
 *   - below that there is no room for two columns, so it covers the screen
 *     and Close (or Escape) returns to the questions.
 * Either way it starts under the shell's own top bar, which is measured
 * (lib/topChrome.js) so the bar's search and menu stay reachable.
 *
 * Controlled: the page and the zoom live in the editor, so they survive the
 * panel being closed and reopened. Nothing here is saved on the quiz, and the
 * panel never changes a question. Rules: lib/paperPanel.js.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  canStepPaperPage,
  canStepPaperZoom,
  clampPaperPage,
  normalizePaperZoom,
  paperPageLabel,
  paperZoomLabel,
  stepPaperPage,
  stepPaperZoom,
  PAPER_ZOOM_FIT,
} from '../lib/paperPanel.js'
import { measureTopChrome } from '../lib/topChrome.js'

// Docked width from xl up is min(42vw, 640px): the `xl:w-[…]` class below and
// the `--quiz-paper-panel-w` variable EditQuizV2 sets must stay the same value.

const TOOL_BUTTON = 'theme-card theme-border theme-text flex h-10 min-w-10 items-center justify-center rounded-xl border px-2 text-sm font-black hover:bg-black/5 disabled:pointer-events-none disabled:opacity-40'

export default function PaperSidePanel({
  open,
  // () => Promise<provider>; the editor's shared paper page provider.
  getProvider,
  page = 1,
  zoom = PAPER_ZOOM_FIT,
  onPageChange,
  onZoomChange,
  onClose,
}) {
  const [pageCount, setPageCount] = useState(null)
  // { page, status: 'ready' | 'error', url?, message? } for the last page that
  // finished loading. A different `page` in it means "still loading".
  const [loaded, setLoaded] = useState(null)
  const [retry, setRetry] = useState(0)
  const scrollRef = useRef(null)
  const panelRef = useRef(null)

  const [topOffset, setTopOffset] = useState(0)

  // Start below the shell's top bar; re-measure when the window changes.
  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return undefined
    const update = () => setTopOffset(measureTopChrome(panelRef.current))
    update()
    window.addEventListener('resize', update, { passive: true })
    return () => window.removeEventListener('resize', update)
  }, [open])

  const shownPage = clampPaperPage(page, pageCount)
  const shownZoom = normalizePaperZoom(zoom)

  // The page count, once per opening. A failed count only costs the "of 12".
  useEffect(() => {
    if (!open || pageCount != null) return undefined
    let cancelled = false
    Promise.resolve()
      .then(() => getProvider())
      .then(provider => provider.getPageCount())
      .then((count) => {
        if (!cancelled && Number.isInteger(count) && count >= 1) setPageCount(count)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [open, pageCount, getProvider])

  // The page image. The provider caches each page, so going back is instant.
  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    Promise.resolve()
      .then(() => getProvider())
      .then(provider => provider.getPageImage(shownPage))
      .then((url) => {
        if (cancelled) return
        setLoaded({ page: shownPage, status: 'ready', url })
        scrollRef.current?.scrollTo?.({ top: 0, left: 0 })
      })
      .catch((error) => {
        if (cancelled) return
        setLoaded({ page: shownPage, status: 'error', message: error?.message || 'The page could not be loaded.' })
      })
    return () => { cancelled = true }
  }, [open, shownPage, retry, getProvider])

  if (!open) return null

  const current = loaded?.page === shownPage ? loaded : null
  const go = delta => onPageChange?.(stepPaperPage(shownPage, delta, pageCount))
  const setZoom = direction => onZoomChange?.(stepPaperZoom(shownZoom, direction))

  // Escape closes only from inside the panel, so it never steals the key from
  // a question box the admin is typing in.
  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose?.()
    }
  }

  return (
    <aside
      ref={panelRef}
      aria-label="Source paper"
      onKeyDown={handleKeyDown}
      // Above the editor's own bars (z-30/40), below its dialogs (z-50). From
      // xl those bars move left of the panel instead of sitting under it.
      className="quiz-paper-panel theme-card theme-text theme-border fixed inset-x-0 bottom-0 z-[45] flex flex-col xl:left-auto xl:w-[min(42vw,640px)] xl:border-l"
      // margin 0: the page's `space-y-*` gives every child a top margin, which
      // on a fixed element pushes it down by that much.
      style={{ top: topOffset, margin: 0 }}
    >
      <div className="theme-border flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
        <h2 className="mr-auto text-sm font-black">📄 Paper</h2>

        <button type="button" className={TOOL_BUTTON} onClick={() => go(-1)} disabled={!canStepPaperPage(shownPage, -1, pageCount)} aria-label="Previous page" title="Previous page">‹</button>
        <span className="min-w-[5.5rem] text-center text-xs font-black tabular-nums" aria-live="polite">
          {paperPageLabel(shownPage, pageCount)}
        </span>
        <button type="button" className={TOOL_BUTTON} onClick={() => go(1)} disabled={!canStepPaperPage(shownPage, 1, pageCount)} aria-label="Next page" title="Next page">›</button>

        <span className="theme-border mx-1 hidden h-6 border-l sm:block" aria-hidden="true" />

        <button type="button" className={TOOL_BUTTON} onClick={() => setZoom(-1)} disabled={!canStepPaperZoom(shownZoom, -1)} aria-label="Zoom out" title="Zoom out">−</button>
        <span className="w-11 text-center text-xs font-black tabular-nums">{paperZoomLabel(shownZoom)}</span>
        <button type="button" className={TOOL_BUTTON} onClick={() => setZoom(1)} disabled={!canStepPaperZoom(shownZoom, 1)} aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" className={TOOL_BUTTON} onClick={() => onZoomChange?.(PAPER_ZOOM_FIT)} disabled={shownZoom === PAPER_ZOOM_FIT} title="Fit the page to the panel's width">Fit</button>

        <button type="button" className={`${TOOL_BUTTON} ml-1`} onClick={() => onClose?.()} aria-label="Close paper" title="Close paper">
          <span aria-hidden="true">✕</span>
          <span className="ml-1 xl:hidden">Close</span>
        </button>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto overscroll-contain bg-black/5 p-2" tabIndex={0} aria-label="Paper page">
        {!current && (
          <p className="theme-text-muted px-3 py-10 text-center text-sm font-bold" role="status">
            Loading page {shownPage}…
          </p>
        )}
        {current?.status === 'error' && (
          <div className="mx-auto max-w-sm px-3 py-10 text-center" role="alert">
            <p className="text-sm font-black">Page {shownPage} could not be shown.</p>
            <p className="theme-text-muted mt-1 text-xs font-bold">{current.message}</p>
            <button type="button" className={`${TOOL_BUTTON} mx-auto mt-3`} onClick={() => setRetry(n => n + 1)}>Try again</button>
          </div>
        )}
        {current?.status === 'ready' && (
          <img
            src={current.url}
            alt={`Paper, page ${shownPage}`}
            draggable={false}
            onError={() => setLoaded({ page: shownPage, status: 'error', message: 'The page picture did not load.' })}
            className="block max-w-none bg-white shadow"
            style={{ width: `${shownZoom * 100}%` }}
          />
        )}
      </div>
    </aside>
  )
}
