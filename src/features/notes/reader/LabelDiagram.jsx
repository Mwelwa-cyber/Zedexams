/**
 * LabelDiagram — the prototype's "Label the diagram ✏️" exercise. Drag
 * each word chip onto its box, or tap a word then tap a box — both
 * pointer paths, exactly like the exam. Check marks each placed box
 * green/red and says what is left to do; Start again empties the boxes.
 *
 * Anchors come from the block as 0–1 fractions of the rendered image.
 * The word bank is alphabetical (labelBankOrder) — slot order would
 * leak the answers. Scoring is pure (readerCore.scoreLabelPlacement).
 */
import { useMemo, useRef, useState } from 'react'
import { labelBankOrder, labelScoreLine, labelSlotKey, nearestEmptySlot, scoreLabelPlacement } from './readerCore'
import NoteImage from '../components/NoteImage'
import { textPx } from '../../../shared/utils/learnerTextSize.js'

export default function LabelDiagram({ block }) {
  const items = useMemo(() => block.items || [], [block.items])
  const bank = useMemo(() => labelBankOrder(items), [items])

  const [placed, setPlaced] = useState({})     // slotKey -> label
  const [selected, setSelected] = useState(null) // label picked by tap
  const [overKey, setOverKey] = useState(null)  // slot under an active drag
  const [result, setResult] = useState(null)    // scoreLabelPlacement output
  const diagramRef = useRef(null)
  const dragClone = useRef(null)

  const usedLabels = new Set(Object.values(placed))

  const place = (slotKey, label) => {
    setPlaced((prev) => {
      const next = { ...prev }
      // Un-place the label if it already sits on another slot.
      for (const k of Object.keys(next)) if (next[k] === label) delete next[k]
      next[slotKey] = label
      return next
    })
    setSelected(null)
    setResult(null)
  }
  const clearSlot = (slotKey) => {
    setPlaced((prev) => {
      const next = { ...prev }
      delete next[slotKey]
      return next
    })
    setResult(null)
  }

  const tapSlot = (slotKey) => {
    if (selected) { place(slotKey, selected); return }
    if (placed[slotKey]) clearSlot(slotKey)
  }

  // The boxes are small on a phone, so with a word picked a tap close to a
  // box counts as a tap on the nearest empty one. A drop does the same.
  const slotNear = (clientX, clientY) => {
    const box = diagramRef.current?.getBoundingClientRect?.()
    if (!box) return null
    return nearestEmptySlot(items, placed, { x: clientX - box.left, y: clientY - box.top, width: box.width, height: box.height })
  }
  const tapDiagram = (e) => {
    if (!selected || e.target.closest?.('[data-slot]')) return
    const key = slotNear(e.clientX, e.clientY)
    if (key) place(key, selected)
  }

  // Pointer drag: >6px of travel turns the press into a drag with a
  // floating clone; releasing over a slot places the label. A press
  // without travel toggles tap-to-select instead.
  const onChipPointerDown = (e, label) => {
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    const chipEl = e.currentTarget

    const onMove = (ev) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
        moved = true
        chipEl.classList.add('is-dragging')
        const clone = document.createElement('div')
        clone.className = 'lhx-lbl-drag-clone'
        clone.textContent = label
        document.body.appendChild(clone)
        dragClone.current = clone
      }
      if (dragClone.current) {
        dragClone.current.style.left = `${ev.clientX - 28}px`
        dragClone.current.style.top = `${ev.clientY - 38}px`
        const el = document.elementFromPoint(ev.clientX, ev.clientY)
        const slot = el && el.closest && el.closest('[data-slot]')
        setOverKey(slot ? slot.dataset.slot : null)
      }
    }
    const onUp = (ev) => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      chipEl.classList.remove('is-dragging')
      if (dragClone.current) { dragClone.current.remove(); dragClone.current = null }
      setOverKey(null)
      if (!moved) {
        setSelected((cur) => (cur === label ? null : label))
        return
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY)
      const slot = el && el.closest && el.closest('[data-slot]')
      const key = slot ? slot.dataset.slot : slotNear(ev.clientX, ev.clientY)
      if (key) place(key, label)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  const check = () => setResult(scoreLabelPlacement(items, placed))
  const reset = () => { setPlaced({}); setSelected(null); setResult(null) }

  return (
    <div className="lhx-lbl-wrap">
      {block.instructions && (
        <p className="lhx-note-p" style={{ fontSize: textPx(14.5) }}>{block.instructions}</p>
      )}
      {/* The boxes are the buttons; a tap beside one is a shortcut for a finger. */}
      <div className="lhx-lbl-diagram" ref={diagramRef} onClick={tapDiagram}>
        <NoteImage className="lhx-lbl-img" src={block.url} alt={block.alt || 'Diagram to label'} draggable={false} />
        {items.map((it) => {
          const key = labelSlotKey(it)
          const label = placed[key]
          const verdict = result?.verdicts?.[key]
          const cls = [
            'lhx-lbl-slot',
            label ? 'is-filled' : '',
            overKey === key ? 'is-over' : '',
            verdict === true ? 'is-ok' : verdict === false ? 'is-no' : '',
          ].filter(Boolean).join(' ')
          return (
            <button
              key={key}
              type="button"
              data-slot={key}
              className={cls}
              style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%` }}
              aria-label={label
                ? `${label} placed${verdict === true ? ', right' : verdict === false ? ', not right' : ''} — tap to remove`
                : 'Empty label box'}
              onClick={() => tapSlot(key)}
            >
              {label || '?'}
            </button>
          )
        })}
      </div>
      <div className="lhx-lbl-bank">
        {bank.filter((label) => !usedLabels.has(label)).map((label) => (
          <button
            key={label}
            type="button"
            className={`lhx-lbl-chip ${selected === label ? 'is-sel' : ''}`}
            aria-pressed={selected === label}
            onPointerDown={(e) => onChipPointerDown(e, label)}
            // Enter, Space and screen readers send a click with no pointer
            // behind it (detail 0); a real tap was handled on pointer up.
            onClick={(e) => { if (e.detail === 0) setSelected((cur) => (cur === label ? null : label)) }}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Above the button that was pressed, so it is on the screen. */}
      <div role="status">
        {result && (
          <p
            className="lhx-lbl-score"
            style={{ color: result.perfect ? 'var(--lhx-green-dark)' : 'var(--lhx-ink)' }}
          >
            {labelScoreLine(result)}
          </p>
        )}
      </div>
      <div className="lhx-btn-row lhx-lbl-actions">
        <button type="button" className="lhx-btn lhx-btn-second" onClick={check}>Check answers</button>
        <button type="button" className="lhx-btn lhx-btn-quiet" onClick={reset}>Start again</button>
      </div>
    </div>
  )
}
