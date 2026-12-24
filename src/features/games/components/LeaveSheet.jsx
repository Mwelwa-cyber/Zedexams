/**
 * LeaveSheet — "Leave this game?", asked once something would be lost.
 *
 * A tap on ✕ or the phone's back button used to end a round with no question,
 * and every answer in it went. `useLeaveSheet` gives a round both: a
 * `requestLeave` for its ✕, and the phone's back button while `ask` is true.
 * With `ask` false (nothing answered yet) leaving just leaves.
 *
 * Not for games that save as they go (Spelling, the Fraction Ladder's map):
 * nothing is lost there, so there is nothing to ask.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import useBackHandler from '../../../shared/hooks/useBackHandler'

export default function LeaveSheet({
  title = 'Leave this game?',
  text = 'This round will not be saved.',
  stayLabel = 'Keep playing',
  leaveLabel = 'Leave',
  onStay,
  onLeave,
}) {
  const id = useId()
  const stayRef = useRef(null)

  // Escape means "keep playing", and so does the phone's back button, which
  // reaches an open dialog as an Escape (shared/utils/backHandlerCore.js).
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onStay?.() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onStay])
  useEffect(() => { stayRef.current?.focus() }, [])

  return (
    <div className="lhx-leave" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}>
      <div className="lhx-leave-card">
        <h2 id={`${id}-t`} className="lhx-leave-title">{title}</h2>
        <p id={`${id}-d`} className="lhx-leave-text">{text}</p>
        <button ref={stayRef} type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onStay}>{stayLabel}</button>
        <button type="button" className="lhx-btn lhx-btn-ghost lhx-btn-block" onClick={onLeave}>{leaveLabel}</button>
      </div>
    </div>
  )
}

/**
 * @param {{ask: boolean, onLeave: Function}} args plus LeaveSheet's wording.
 * @returns {{requestLeave: Function, sheet: import('react').ReactNode}}
 */
export function useLeaveSheet({ ask, onLeave, ...words }) {
  const [open, setOpen] = useState(false)
  const stay = useCallback(() => setOpen(false), [])
  // What was being left ended by itself (a race that finished): the question is
  // over, and must not be waiting when the next one starts.
  useEffect(() => { if (!ask) setOpen(false) }, [ask])
  const requestLeave = () => { if (ask) setOpen(true); else onLeave?.() }
  useBackHandler(Boolean(ask) && !open, () => { setOpen(true) })
  const leave = () => { setOpen(false); onLeave?.() }
  return {
    requestLeave,
    sheet: open && ask ? <LeaveSheet {...words} onStay={stay} onLeave={leave} /> : null,
  }
}
