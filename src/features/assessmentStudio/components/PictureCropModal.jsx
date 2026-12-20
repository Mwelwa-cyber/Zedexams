/**
 * PictureCropModal — the crop step between choosing a picture and adding it.
 *
 * When a teacher picks a picture from their phone gallery or computer for a
 * question, an answer option or a passage, it opens here first instead of
 * going straight onto the paper. They drag a box over the part they want
 * (Free, or Square), then "Use picture" hands the cropped picture to the same
 * upload path the file picker always used. Cancel adds nothing.
 *
 *   • Drag inside the box to move it, drag a corner (or, for Free, an edge) to
 *     resize it, or drag across the picture to draw a new box.
 *   • Keyboard: with the box focused, arrow keys move it (Shift for bigger
 *     steps) and + / − change its size.
 *   • The box opens on the whole picture, and "Use picture" on the whole
 *     picture passes the ORIGINAL file on untouched — no second JPEG pass.
 *   • A crop is saved as a JPEG no larger than 1600px on its longest side
 *     (pictureCrop.outputSize). The upload path then shrinks it again for the
 *     paper, as it does for every picture.
 *   • A picture this browser cannot draw (an iPhone HEIC on a computer, a
 *     damaged file) can still be added as it is.
 *
 * Rendered into document.body, inside its own `.studio-v2` wrapper, so the
 * studio's colours (and the Night theme, which keys off <html data-theme>)
 * apply, and no transformed or clipped ancestor in the builder can trap the
 * fixed overlay. React still bubbles events from a portal up the component
 * tree, so clicks are stopped at the overlay: an option row marks itself
 * correct on click, and a tap in here must not change the answer key.
 *
 * Geometry is pure in ../lib/pictureCrop.js (npm run test:picture-crop).
 *
 * Props:
 *   file      — the File the teacher picked
 *   subject   — optional words for the title, e.g. "option B"
 *   onUse(file) — called with the picture to add (cropped, or the original)
 *   onCancel()  — close without adding anything
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './studioIcons'
import useFocusTrap from '../../../hooks/useFocusTrap'
import {
  WHOLE_PICTURE,
  handlesFor,
  normaliseRect,
  moveRect,
  drawRect,
  resizeRect,
  scaleRect,
  isWholePicture,
  rectToPixels,
  outputSize,
  croppedFileName,
  rectToPercentStyle,
} from '../lib/pictureCrop'
import '../styles/pictureCrop.css'

// Object URLs are minted here from the picked File, so the <img src> only ever
// accepts the blob: scheme — the same anchored check CameraCaptureModal uses,
// for the same reason (CodeQL js/xss-through-dom reads it as a barrier where a
// startsWith() test is not).
const BLOB_URL = /^blob:[^\s"'<>]+$/
function blobUrlOnly(url) {
  return typeof url === 'string' && BLOB_URL.test(url) ? encodeURI(url) : undefined
}

// A drag shorter than this (in screen pixels) is a tap, not a new box.
const DRAW_THRESHOLD_PX = 6
const NUDGE = 0.02
const NUDGE_BIG = 0.1
const JPEG_QUALITY = 0.9

export default function PictureCropModal({ file, subject = '', onUse, onCancel }) {
  const panelRef = useRef(null)
  const layerRef = useRef(null)
  const imgRef = useRef(null)
  // Active drag: { pointerId, mode: 'draw'|'move'|'resize', handle?, start, startRect, startClient, drawn }
  const dragRef = useRef(null)
  // Did the press that ended in this click start on the dim backdrop?
  const backdropPressRef = useRef(false)
  const mountedRef = useRef(true)

  const [url, setUrl] = useState(null)
  const [natural, setNatural] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [shape, setShape] = useState('free')
  const [rect, setRect] = useState(WHOLE_PICTURE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const aspect = natural ? natural.w / natural.h : 1
  const ready = Boolean(natural) && !loadFailed
  const whole = shape === 'free' && isWholePicture(rect)

  useEffect(() => () => { mountedRef.current = false }, [])

  useEffect(() => {
    if (!file) return undefined
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    setNatural(null)
    setLoadFailed(false)
    setShape('free')
    setRect(WHOLE_PICTURE)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  useFocusTrap(panelRef, { onEscape: () => { if (!busy) onCancel?.() } })

  function onImageLoad(e) {
    const img = e.currentTarget
    const w = img.naturalWidth || img.width
    const h = img.naturalHeight || img.height
    if (!w || !h) { setLoadFailed(true); return }
    setNatural({ w, h })
  }

  function chooseShape(next) {
    if (next === shape) return
    setShape(next)
    // Free → Square keeps the middle of the current box; Square → Free keeps
    // the square as it is, ready to be stretched.
    if (next === 'square') setRect((r) => normaliseRect(r, 'square', aspect))
  }

  function resetToWhole() {
    setShape('free')
    setRect(WHOLE_PICTURE)
  }

  /* ---------- pointer handling: fractions of the drawn picture ---------- */
  function pointFrom(e) {
    const box = layerRef.current?.getBoundingClientRect()
    if (!box || !box.width || !box.height) return { x: 0, y: 0 }
    return {
      x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
    }
  }

  function beginDrag(mode, handle) {
    return (e) => {
      if (!ready || busy) return
      // One finger at a time: a second touch while dragging is ignored.
      if (dragRef.current) return
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      e.stopPropagation()
      backdropPressRef.current = false
      layerRef.current?.setPointerCapture?.(e.pointerId)
      dragRef.current = {
        pointerId: e.pointerId,
        mode,
        handle,
        start: pointFrom(e),
        startRect: rect,
        startClient: { x: e.clientX, y: e.clientY },
        drawn: false,
      }
    }
  }

  function onPointerMove(e) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const p = pointFrom(e)
    if (d.mode === 'move') {
      setRect(moveRect(d.startRect, p.x - d.start.x, p.y - d.start.y))
    } else if (d.mode === 'resize') {
      setRect(resizeRect(d.startRect, d.handle, p, shape, aspect))
    } else if (d.mode === 'draw') {
      if (!d.drawn) {
        const moved = Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y)
        if (moved < DRAW_THRESHOLD_PX) return
        d.drawn = true
      }
      setRect(drawRect(d.start, p, shape, aspect))
    }
  }

  function endDrag(e) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dragRef.current = null
    layerRef.current?.releasePointerCapture?.(e.pointerId)
  }

  function onBoxKeyDown(e) {
    if (!ready || busy) return
    const step = e.shiftKey ? NUDGE_BIG : NUDGE
    let next = null
    if (e.key === 'ArrowLeft') next = moveRect(rect, -step, 0)
    else if (e.key === 'ArrowRight') next = moveRect(rect, step, 0)
    else if (e.key === 'ArrowUp') next = moveRect(rect, 0, -step)
    else if (e.key === 'ArrowDown') next = moveRect(rect, 0, step)
    else if (e.key === '+' || e.key === '=') next = scaleRect(rect, step, shape, aspect)
    else if (e.key === '-' || e.key === '_') next = scaleRect(rect, -step, shape, aspect)
    if (!next) return
    e.preventDefault()
    setRect(next)
  }

  /* ---------- hand the picture on ---------- */
  async function handleUse() {
    if (busy) return
    if (!ready || whole) { onUse?.(file); return }
    setBusy(true)
    setError('')
    try {
      const img = imgRef.current
      const { sx, sy, sw, sh } = rectToPixels(rect, img.naturalWidth, img.naturalHeight)
      const { width, height } = outputSize(sw, sh)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      // JPEG has no transparency: paint white first, or a transparent PNG
      // arrives with a black background.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height)
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', JPEG_QUALITY)
      })
      onUse?.(new File([blob], croppedFileName(file?.name), { type: 'image/jpeg' }))
    } catch {
      if (!mountedRef.current) return
      setError('This picture could not be cropped. You can add it as it is, or cancel and choose another.')
      setBusy(false)
    }
  }

  function onBackdropPointerDown(e) {
    backdropPressRef.current = e.target === e.currentTarget
  }

  function onBackdropClick(e) {
    e.stopPropagation()
    if (backdropPressRef.current && e.target === e.currentTarget && !busy) onCancel?.()
    backdropPressRef.current = false
  }

  if (typeof document === 'undefined') return null

  const title = subject ? `Crop the picture for ${subject}` : 'Crop the picture'
  const boxStyle = rectToPercentStyle(rect)

  return createPortal(
    <div className="studio-v2 sv-crop-root">
      <div
        className="sv-crop-scrim"
        onPointerDown={onBackdropPointerDown}
        onClick={onBackdropClick}
      >
        <div
          ref={panelRef}
          className="sv-crop-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sv-crop-title"
        >
          <header className="sv-crop-head">
            <div>
              <h3 id="sv-crop-title" className="serif">{title}</h3>
              <p>Keep only the part you want on the paper.</p>
            </div>
            <button type="button" className="sv-icon-btn" onClick={() => { if (!busy) onCancel?.() }} aria-label="Cancel and close">
              <Icon name="remove" size={18} />
            </button>
          </header>

          <div className="sv-crop-body">
            {loadFailed ? (
              <div className="sv-crop-failed" role="alert">
                <Icon name="warn" size={22} />
                <p>
                  This picture can't be shown here, so it can't be cropped. You can
                  still add it as it is.
                </p>
              </div>
            ) : (
              <div className="sv-crop-stage">
                <div className="sv-crop-frame">
                  <img
                    ref={imgRef}
                    src={blobUrlOnly(url)}
                    alt="The picture you chose"
                    draggable={false}
                    onLoad={onImageLoad}
                    onError={() => setLoadFailed(true)}
                  />
                  {ready && (
                    // The dimmed surround, clipped to the picture. It is its
                    // own layer so the handles above it are NOT clipped: a
                    // handle on the picture's corner stays whole.
                    <div className="sv-crop-shade" aria-hidden="true">
                      <div className={whole ? 'whole' : ''} style={boxStyle} />
                    </div>
                  )}
                  {ready && (
                    <div
                      ref={layerRef}
                      className="sv-crop-layer"
                      data-testid="picture-crop-layer"
                      onPointerDown={beginDrag('draw')}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                    >
                      <div
                        className={`sv-crop-box${whole ? ' whole' : ''}`}
                        style={boxStyle}
                        data-testid="picture-crop-box"
                        tabIndex={0}
                        role="group"
                        aria-label="Crop box. Use the arrow keys to move it, and plus or minus to change its size."
                        onPointerDown={beginDrag('move')}
                        onKeyDown={onBoxKeyDown}
                      >
                        {handlesFor(shape).map((h) => (
                          <span
                            key={h}
                            className={`sv-crop-handle h-${h}`}
                            data-handle={h}
                            aria-hidden="true"
                            onPointerDown={beginDrag('resize', h)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!loadFailed && (
              <p className="sv-crop-hint">
                {ready
                  ? 'Drag the box to move it, drag a corner to resize it, or drag across the picture to draw a new box.'
                  : 'Opening the picture…'}
              </p>
            )}

            {ready && (
              <div className="sv-crop-tools">
                <div className="sv-crop-shapes" role="group" aria-label="Crop shape">
                  {[['free', 'Free'], ['square', 'Square']].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`sv-crop-shape${shape === key ? ' on' : ''}`}
                      aria-pressed={shape === key}
                      onClick={() => chooseShape(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!whole && (
                  <button type="button" className="sv-crop-reset" onClick={resetToWhole}>
                    <Icon name="reset" size={14} /> Whole picture
                  </button>
                )}
              </div>
            )}

            {error && <p className="sv-crop-error" role="alert">{error}</p>}
          </div>

          <footer className="sv-crop-foot">
            <button type="button" className="sv-btn sv-btn-outline" disabled={busy} onClick={() => onCancel?.()}>
              Cancel
            </button>
            {error && (
              <button type="button" className="sv-btn sv-btn-outline" onClick={() => onUse?.(file)}>
                Add as it is
              </button>
            )}
            <button
              type="button"
              className="sv-btn sv-btn-primary"
              disabled={busy || (!ready && !loadFailed)}
              onClick={handleUse}
            >
              {busy ? <Icon name="spinner" size={15} spin /> : <Icon name="check" size={15} />}
              {loadFailed ? 'Add as it is' : busy ? 'Cropping…' : 'Use picture'}
            </button>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  )
}
