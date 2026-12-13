/* global window, document, requestAnimationFrame, createImageBitmap */
/**
 * What Chromium mounts for the Quiz Editor pointer smoke
 * (scripts/test-quiz-editor-pointer.mjs).
 *
 * The REAL `TickPagePreview` and the REAL `ImageCropModal`, under the app's
 * real stylesheet. Only the parent is a stand-in: it keeps the question in
 * state and applies each ring patch field by field, exactly as the editor
 * card's `applyOptionPatch` does.
 *
 * The page picture is drawn here on a canvas so nothing is fetched: white,
 * with one RED block and one BLUE block at known places. A crop taken over
 * the red block must come back red, which is how the harness tells "a PNG
 * came back" from "the right pixels came back".
 */
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import TickPagePreview from '../../src/features/quizEditor/components/TickPagePreview.jsx'
import ImageCropModal from '../../src/features/quizEditor/components/ImageCropModal.jsx'
import TickPageQuestion from '../../src/features/papers/quiz/components/TickPageQuestion.jsx'
import { buildTickPageQuestion } from '../../src/utils/tickPageCore.js'

export const PAGE = { width: 800, height: 1100 }
/** Page fractions of the two coloured blocks. */
export const RED = { x: 0.5, y: 0.1, w: 0.4, h: 0.2 }
export const BLUE = { x: 0.1, y: 0.6, w: 0.3, h: 0.25 }

function pagePicture() {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE.width
  canvas.height = PAGE.height
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, PAGE.width, PAGE.height)
  const block = (b, colour) => {
    ctx.fillStyle = colour
    ctx.fillRect(b.x * PAGE.width, b.y * PAGE.height, b.w * PAGE.width, b.h * PAGE.height)
  }
  block(RED, '#ff0000')
  block(BLUE, '#0000ff')
  return canvas.toDataURL('image/png')
}

const ZONES = [{ x: 0.7, y: 0.4 }, { x: 0.7, y: 0.5 }, { x: 0.7, y: 0.6 }, { x: 0.7, y: 0.7 }]

function TickHarness({ imageUrl }) {
  const [question, setQuestion] = useState(() => buildTickPageQuestion({
    number: 8, imageUrl, page: 4, zones: ZONES, correctIndex: 1,
  }))
  window.__tick = question
  return (
    <div style={{ padding: 12 }}>
      <TickPagePreview
        question={question}
        onPickAnswer={(index) => {
          window.__picks += 1
          setQuestion(q => ({ ...q, correctAnswer: index }))
        }}
        onEditRings={(patch) => {
          window.__patches += 1
          setQuestion(q => ({ ...q, ...patch }))
        }}
      />
    </div>
  )
}

/** The LEARNER's card for the same question — the rings a child taps. */
function LearnerHarness({ imageUrl }) {
  const [chosen, setChosen] = useState(null)
  const question = buildTickPageQuestion({ number: 8, imageUrl, page: 4, zones: ZONES, correctIndex: 1 })
  window.__chosen = chosen
  return (
    <div className="pq-root" style={{ padding: 12 }}>
      <TickPageQuestion question={question} chosen={chosen} onChoose={setChosen} />
    </div>
  )
}

function CropHarness({ imageUrl, initialBox }) {
  const [open, setOpen] = useState(true)
  if (!open) return <p id="crop-closed">closed</p>
  return (
    <ImageCropModal
      imageUrl={imageUrl}
      initialBox={initialBox}
      pageNumber={4}
      onCancel={() => setOpen(false)}
      onCropped={async (blob, rect) => {
        // Decode what came back and sample its centre, so the harness can
        // assert on the PIXELS and not only on the fact of a blob.
        const bitmap = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(bitmap, 0, 0)
        const [r, g, b] = ctx.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2), 1, 1).data
        window.__crop = { type: blob.type, size: blob.size, width: bitmap.width, height: bitmap.height, centre: [r, g, b], rect }
        setOpen(false)
      }}
    />
  )
}

window.__errors = []
window.addEventListener('error', e => window.__errors.push(String(e.message)))
window.addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason)))

let root = null
/** Mount one surface fresh. `kind`: 'tick' | 'learner' | 'crop'. */
window.__mount = (kind, options = {}) => {
  window.__ready = false
  window.__patches = 0
  window.__picks = 0
  window.__crop = null
  window.__tick = null
  if (root) root.unmount()
  root = createRoot(document.getElementById('root'), {
    onUncaughtError: error => window.__errors.push(String(error?.message ?? error)),
  })
  const imageUrl = pagePicture()
  root.render(kind === 'tick'
    ? <TickHarness imageUrl={imageUrl} />
    : kind === 'learner'
      ? <LearnerHarness imageUrl={imageUrl} />
      : <CropHarness imageUrl={imageUrl} initialBox={options.initialBox ?? null} />)
  requestAnimationFrame(() => {
    setTimeout(() => { requestAnimationFrame(() => { window.__ready = true }) }, 0)
  })
}
window.__harnessLoaded = true
