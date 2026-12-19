/**
 * PaperSheetFrame — one printed sheet, shown on screen at the width it has.
 *
 * Takes a sheet from the export service (`{ html, geometry }`) and draws it in
 * an iframe scaled to fit the column, so no app or theme CSS can leak in and
 * flatter it: what is on the sheet is what comes out of the printer. The same
 * approach as the paper preview under the Register Grid, without that panel's
 * open/close and debounce, which Print & Export does not need.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export default function PaperSheetFrame({ sheet, title = 'Paper preview' }) {
  const frameRef = useRef(null)
  const wrapRef = useRef(null)
  const [wrapWidth, setWrapWidth] = useState(0)
  const [sheetHeight, setSheetHeight] = useState(0)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return undefined
    const measure = () => setWrapWidth(el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The sheet grows with the roster; read its real height so the frame is as
  // tall as the paper (the iframe has no scrollbar of its own).
  function measureSheet() {
    try {
      const body = frameRef.current?.contentDocument?.body
      if (body) setSheetHeight(body.scrollHeight)
    } catch {
      // cross-origin (never for srcDoc) — the A4 height stands in
    }
  }
  useEffect(() => { measureSheet() }, [sheet])

  const geo = sheet?.geometry
  const scale = !geo || !wrapWidth ? 1 : Math.min(1, wrapWidth / geo.widthPx)
  const pageHeight = Math.max(sheetHeight, geo?.heightPx || 0)
  // Until the column has been measured there is no honest scale to draw at,
  // and drawing the sheet at full paper width would stretch the column itself.
  const ready = Boolean(sheet) && wrapWidth > 0

  return (
    <div ref={wrapRef} className="w-full min-w-0 overflow-hidden">
      {ready ? (
        <div style={{ width: geo.widthPx * scale, height: pageHeight * scale }} className="mx-auto">
          <iframe
            ref={frameRef}
            title={title}
            srcDoc={sheet.html}
            sandbox="allow-same-origin"
            onLoad={measureSheet}
            style={{
              width: geo.widthPx,
              height: pageHeight,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              border: 0,
              display: 'block',
              boxShadow: '0 1px 6px rgba(15, 23, 42, 0.25)',
              background: '#fff',
            }}
          />
        </div>
      ) : (
        <div className="h-48 rounded-radius-md bg-white/60" aria-hidden="true" />
      )}
    </div>
  )
}
