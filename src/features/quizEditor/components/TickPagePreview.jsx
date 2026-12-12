/**
 * The Quiz Editor's view of a "tick on the paper" question: the printed page
 * with one ring over each option letter, the correct one filled in green.
 *
 * Two modes:
 *  - Normal: tapping a ring makes that letter the correct answer — the same
 *    change the option list makes.
 *  - "Edit rings" (only when the card passes `onEditRings`): drag a ring, or
 *    focus it and use the arrow keys, to move it; add or remove a ring; change
 *    their size and shape; straighten them. A drag is kept locally and written
 *    ONCE on release, so one move is one editor change and one autosave.
 *
 * Rules and wording: lib/tickPageEditor.js (view) and lib/tickRingEdits.js
 * (edits). Rings are positioned in percentages of the image box, like the
 * learner's card, so they sit on the same letters at any width. Colours are
 * fixed (not theme tokens) because they are drawn over a scanned white page.
 */
import { useRef, useState } from 'react'
import { safeImageSrc } from '../../../shared/utils/safeImageSrc.js'
import { TICK_ZONE_SIZE_BOUNDS, TICK_MAX_ZONES } from '../../../utils/tickPageCore.js'
import { tickPageEditorModel, canPickTickAnswer } from '../lib/tickPageEditor.js'
import {
  pointToFraction, moveRingPatch, nudgeRingPatch, canAddRing, addRingPatch,
  removeRingBlocker, removeRingBlockerMessage, removeRingPatch, ringSizePatch,
  ringShapePatch, straightenRingsPatch, RING_NUDGE, RING_NUDGE_LARGE,
} from '../lib/tickRingEdits.js'

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export default function TickPagePreview({ question, onPickAnswer, onEditRings }) {
  const model = tickPageEditorModel(question)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  // { index, x, y } while a ring is being dragged (page fractions).
  const [drag, setDrag] = useState(null)
  const pageRef = useRef(null)
  const imgRef = useRef(null)
  if (!model) return null
  const canPick = typeof onPickAnswer === 'function'
  const canEdit = typeof onEditRings === 'function'
  const editMode = canEdit && editing && !failed
  const mark = model.shape === 'box' ? 'box' : 'ring'
  const marks = model.shape === 'box' ? 'boxes' : 'rings'

  const apply = patch => { if (patch) onEditRings(patch) }

  function fractionAt(event) {
    const rect = pageRef.current?.getBoundingClientRect?.()
    return rect ? pointToFraction(rect, event.clientX, event.clientY) : null
  }

  function startDrag(event, index) {
    if (!editMode) return
    const at = fractionAt(event)
    if (!at) return
    event.preventDefault()
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* not capturable */ }
    setDrag({ index, ...at })
  }

  function moveDrag(event, index) {
    if (!drag || drag.index !== index) return
    const at = fractionAt(event)
    if (at) setDrag({ index, ...at })
  }

  function endDrag(event, index) {
    if (!drag || drag.index !== index) return
    const at = fractionAt(event) || drag
    setDrag(null)
    apply(moveRingPatch(question, index, at))
  }

  function onRingKeyDown(event, index) {
    if (!editMode) return
    const dir = ARROWS[event.key]
    if (!dir) return
    event.preventDefault()
    const step = event.shiftKey ? RING_NUDGE_LARGE : RING_NUDGE
    apply(nudgeRingPatch(question, index, dir[0] * step, dir[1] * step))
  }

  function straighten() {
    const img = imgRef.current
    const aspect = img?.naturalWidth > 0 && img?.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1
    apply(straightenRingsPatch(question, aspect))
  }

  return (
    <section
      className="theme-bg-subtle theme-border space-y-2 rounded-xl border-2 p-3"
      aria-label="Tick on the paper question"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="theme-text text-sm font-black">
          Answered on the page{model.page ? ` (page ${model.page})` : ''}
        </p>
        <p className="theme-text-muted text-xs font-bold">
          {model.correctLetter ? `Correct answer: ${model.correctLetter}` : 'No correct answer chosen yet'}
        </p>
      </div>
      <p className="theme-text-muted text-xs font-bold leading-relaxed">
        {editMode
          ? `Drag a ${mark} onto its printed letter, or select it and use the arrow keys. Hold Shift for bigger steps.`
          : <>
              Learners tap a {mark} on the printed page.
              {canPick ? ` Tap a ${mark} here to make it the correct answer.` : ''}
              {canEdit
                ? ` Use "Edit ${marks}" to move, add or remove one.`
                : ` To move the ${marks}, use Past Paper Studio → Quiz → Tick on the paper.`}
            </>}
      </p>
      {model.mismatch && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
          {model.mismatch}
        </p>
      )}
      {failed ? (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
          The page picture could not be loaded, so the rings cannot be shown. The question itself is unchanged.
        </p>
      ) : (
        <div
          ref={pageRef}
          className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-lg border border-slate-300 bg-white"
          style={editMode ? { touchAction: 'none' } : undefined}
        >
          <img
            ref={imgRef}
            src={safeImageSrc(model.imageUrl)}
            alt={model.imageAlt}
            className="block h-auto w-full select-none"
            draggable={false}
            onError={() => setFailed(true)}
          />
          {model.rings.map(ring => {
            const dragging = drag?.index === ring.index
            const left = dragging ? Math.round(drag.x * 10000) / 100 : ring.leftPercent
            const top = dragging ? Math.round(drag.y * 10000) / 100 : ring.topPercent
            const shared = {
              // Inline, not only the `absolute` class: the app's global focus
              // rule sets `position: relative` on a keyboard-focused button
              // and out-ranks a single class, which dropped a focused ring
              // into the page flow — off its letter, with the page growing
              // under it. Arrow-key nudging happens in exactly that state.
              position: 'absolute',
              left: `${left}%`,
              top: `${top}%`,
              width: `${model.sizePercent}%`,
              aspectRatio: '1 / 1',
              transform: 'translate(-50%, -50%)',
              borderRadius: model.shape === 'box' ? '12%' : '50%',
              border: `2px solid ${ring.isCorrect ? '#15803d' : '#1d4ed8'}`,
              background: ring.isCorrect ? 'rgba(34, 197, 94, 0.35)' : 'rgba(255, 255, 255, 0.15)',
              color: ring.isCorrect ? '#14532d' : '#1e3a8a',
            }
            if (editMode) {
              return (
                <button
                  key={ring.index}
                  type="button"
                  aria-label={`Move ${mark} ${ring.letter}${ring.isCorrect ? ', correct answer' : ''}`}
                  title={`Drag to move ${ring.letter}, or use the arrow keys`}
                  onPointerDown={event => startDrag(event, ring.index)}
                  onPointerMove={event => moveDrag(event, ring.index)}
                  onPointerUp={event => endDrag(event, ring.index)}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={event => onRingKeyDown(event, ring.index)}
                  className="absolute flex min-h-0 items-center justify-center p-0 text-[10px] font-black leading-none shadow-none"
                  style={{ ...shared, cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}
                >
                  {ring.letter}
                </button>
              )
            }
            return (
              <button
                key={ring.index}
                type="button"
                disabled={!canPick || !canPickTickAnswer(question, ring.index)}
                onClick={() => onPickAnswer(ring.index)}
                aria-pressed={ring.isCorrect}
                aria-label={`Option ${ring.letter}${ring.isCorrect ? ', correct answer' : ''}`}
                title={ring.isCorrect ? `${ring.letter} is the correct answer` : `Make ${ring.letter} the correct answer`}
                className="absolute flex min-h-0 items-center justify-center p-0 text-[10px] font-black leading-none shadow-none"
                style={{ ...shared, cursor: canPick ? 'pointer' : 'default' }}
              >
                {ring.isCorrect ? '✓' : ''}
              </button>
            )
          })}
        </div>
      )}
      {canEdit && !failed && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setDrag(null); setEditing(on => !on) }}
              aria-pressed={editMode}
              className="theme-border theme-text min-h-[44px] rounded-lg border-2 px-3 text-xs font-black"
            >
              {editMode ? 'Done' : `Edit ${marks}`}
            </button>
            {editMode && (
              <>
                <button
                  type="button"
                  onClick={() => apply(addRingPatch(question))}
                  disabled={!canAddRing(question)}
                  title={canAddRing(question) ? undefined : `A question can have at most ${TICK_MAX_ZONES}.`}
                  className="theme-border theme-text min-h-[44px] rounded-lg border-2 px-3 text-xs font-black disabled:opacity-50"
                >
                  + Add {mark}
                </button>
                <button
                  type="button"
                  onClick={straighten}
                  className="theme-border theme-text min-h-[44px] rounded-lg border-2 px-3 text-xs font-black"
                >
                  Straighten
                </button>
                <label className="theme-text flex min-h-[44px] items-center gap-2 text-xs font-black">
                  Size
                  <input
                    type="range"
                    aria-label="Ring size"
                    min={TICK_ZONE_SIZE_BOUNDS.min}
                    max={TICK_ZONE_SIZE_BOUNDS.max}
                    step={0.005}
                    value={model.sizePercent / 100}
                    onChange={event => apply(ringSizePatch(question, Number(event.target.value)))}
                  />
                </label>
                <label className="theme-text flex min-h-[44px] items-center gap-2 text-xs font-black">
                  Shape
                  <select
                    aria-label="Ring shape"
                    value={model.shape}
                    onChange={event => apply(ringShapePatch(question, event.target.value))}
                    className="theme-input rounded-lg border-2 px-2 py-1 text-xs font-bold"
                  >
                    <option value="circle">Ring</option>
                    <option value="box">Box</option>
                  </select>
                </label>
              </>
            )}
          </div>
          {editMode && (
            <div className="flex flex-wrap gap-2">
              {model.rings.map(ring => {
                const blocker = removeRingBlocker(question, ring.index)
                return (
                  <button
                    key={ring.index}
                    type="button"
                    onClick={() => apply(removeRingPatch(question, ring.index))}
                    disabled={Boolean(blocker)}
                    title={removeRingBlockerMessage(blocker) || undefined}
                    className="min-h-[44px] rounded-lg border-2 border-red-300 px-3 text-xs font-black text-red-700 disabled:opacity-50"
                  >
                    Remove {ring.letter}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
