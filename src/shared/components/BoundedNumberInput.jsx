/**
 * A number box with a lowest and a highest value that can be typed in normally.
 *
 * Holding the value inside its limits on every keystroke makes such a box
 * unusable: clearing it puts the minimum back, and the "3" of "35" becomes 5.
 * The text is therefore left alone while typing, and the limits are applied
 * when the teacher leaves the box or presses Enter. An empty box goes back to
 * the value it had.
 */

import { useEffect, useRef, useState } from 'react'
import { clampInt } from '../../utils/inputs.js'

export default function BoundedNumberInput({ value, min, max, onCommit, ...rest }) {
  const [draft, setDraft] = useState(null) // null = not being typed in

  const commit = () => {
    if (draft === null) return
    setDraft(null)
    const next = draft.trim() === '' ? undefined : clampInt(draft, min, max)
    if (next !== undefined && next !== Number(value)) onCommit(next)
  }

  // A drawer closed with Escape or the phone's Back button takes the box away
  // without a blur, and what was typed must not go with it.
  const latest = useRef(commit)
  useEffect(() => { latest.current = commit })
  useEffect(() => () => latest.current(), [])

  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft ?? value ?? ''}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
    />
  )
}
