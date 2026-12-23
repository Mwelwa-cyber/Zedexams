/**
 * src/editor/components/modals/TableModal.jsx
 *
 * The size grid is one tab stop: arrow keys move between cells, and focusing a
 * cell picks that size exactly as hovering it does.
 */

import { useRef, useState } from 'react'
import useFocusTrap from '../../../hooks/useFocusTrap.js'

const ROWS = 6
const COLS = 8
const ARROWS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

export default function TableModal({ editor, onClose }) {
  const [hover, setHover] = useState([0, 0])
  // The cell Tab lands on — moved by focus only, so a passing mouse cannot
  // move a keyboard user's place in the grid.
  const [tabCell, setTabCell] = useState([0, 0])
  const panelRef = useRef(null)
  const gridRef = useRef(null)
  const firstCellRef = useRef(null)
  useFocusTrap(panelRef, { onEscape: onClose, initialFocusRef: firstCellRef })

  const moveFocus = (e, r, c) => {
    const step = ARROWS[e.key]
    if (!step) return
    e.preventDefault()
    const row = Math.min(ROWS - 1, Math.max(0, r + step[0]))
    const col = Math.min(COLS - 1, Math.max(0, c + step[1]))
    gridRef.current?.children[row * COLS + col]?.focus()
  }

  const doInsert = (rows, cols) => {
    if (!editor) return
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run()
    onClose()
  }

  return (
    <div
      className="overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="modal" ref={panelRef} tabIndex={-1} style={{ width: 340 }} role="dialog" aria-modal="true"
        aria-label="Insert table">
        <div className="mhd">
          <span className="mtitle">⊞ Insert Table</span>
          <button className="mx" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="mbd">
          <p style={{ fontSize: '13px', color: 'var(--sl5)', marginBottom: '12px' }}>
            Point at a size, or use the arrow keys. First row is a header row.
          </p>
          <div className="tpgrid" ref={gridRef} role="group" aria-label="Table size">
            {Array.from({ length: ROWS }, (_, r) =>
              Array.from({ length: COLS }, (_, c) => (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  ref={r === 0 && c === 0 ? firstCellRef : undefined}
                  tabIndex={r === tabCell[0] && c === tabCell[1] ? 0 : -1}
                  aria-label={`${r + 1} rows by ${c + 1} columns`}
                  className={`tpcell${r < hover[0] && c < hover[1] ? ' hi' : ''}`}
                  onMouseEnter={() => setHover([r + 1, c + 1])}
                  onFocus={() => { setHover([r + 1, c + 1]); setTabCell([r, c]) }}
                  onKeyDown={(e) => moveFocus(e, r, c)}
                  onClick={() => doInsert(r + 1, c + 1)}
                />
              ))
            )}
          </div>
          <div className="tpsize">
            {hover[0] > 0
              ? `${hover[0]} rows × ${hover[1]} columns`
              : 'Choose a size'}
          </div>
        </div>
        <div className="mft">
          <button type="button" className="btn btn-s" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-p"
            disabled={hover[0] === 0}
            onClick={() => hover[0] > 0 && doInsert(hover[0], hover[1])}
          >
            Insert Table
          </button>
        </div>
      </div>
    </div>
  )
}
