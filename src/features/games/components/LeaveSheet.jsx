/**
 * LeaveSheet — "Leave this game?", asked once something would be lost.
 *
 * A tap on ✕ or the Back button used to end a round with no question, and
 * every answer in it went. `useLeaveSheet` gives a round both: a
 * `requestLeave` for its ✕, and Back (the phone's and the browser's) while
 * `ask` is true.
 * With `ask` false (nothing answered yet) leaving just leaves.
 *
 * Not for games that save as they go (Spelling, the Fraction Ladder's map):
 * nothing is lost there, so there is nothing to ask.
 */
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import LeaveQuestion from '../../../shared/components/LeaveQuestion'
import useBackHandler, { useBackClosesPopup } from '../../../shared/hooks/useBackHandler'
import { isMuted } from '../lib/gameSounds'

/** The question every quiz asks, with Zing, and staying as the bright button. */
export default function LeaveSheet({
  title = 'Leave this game?',
  text = 'This round will not be saved.',
  stayLabel = 'Keep playing',
  leaveLabel = 'Leave',
  onStay,
  onLeave,
}) {
  // The phone's Back, and the browser's, mean "keep playing" here.
  useBackClosesPopup(true)
  return createPortal(
    <LeaveQuestion
      open
      muted={isMuted}
      title={title}
      message={text}
      stayLabel={stayLabel}
      leaveLabel={leaveLabel}
      onStay={onStay}
      onLeave={onLeave}
    />,
    document.body,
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
  useBackHandler(Boolean(ask) && !open, () => { setOpen(true) }, { web: true })
  const leave = () => { setOpen(false); onLeave?.() }
  return {
    requestLeave,
    sheet: open && ask ? <LeaveSheet {...words} onStay={stay} onLeave={leave} /> : null,
  }
}
