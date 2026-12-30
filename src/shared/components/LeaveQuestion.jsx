/**
 * "Leave this quiz?", with a sad Zing: the one question every quiz and game
 * asks before a learner leaves in the middle (LeavingZing.jsx has the moves and
 * the buzz). It is ConfirmDialog underneath, with staying as the bright button,
 * so Escape, Back and a tap outside still mean "stay", at once.
 *
 * The page keeps its own title and message, because what is saved differs.
 * `mayLeave` is asked at the tap itself (a page's guard against a double tap).
 */
import ConfirmDialog from './ConfirmDialog'
import { useLeavingZing } from '../characters/LeavingZing'

export default function LeaveQuestion({
  open, title, message, stayLabel = 'Keep going', leaveLabel = 'Leave', onStay, onLeave, muted,
  mayLeave = () => true,
}) {
  const { zing, said, answer, hurry } = useLeavingZing({ open, muted })
  return (
    <ConfirmDialog
      open={open}
      emphasis="cancel"
      variant="primary"
      face={zing}
      said={said}
      title={title}
      message={message}
      cancelLabel={stayLabel}
      confirmLabel={leaveLabel}
      onCancel={() => answer('glad', onStay)}
      onConfirm={() => { if (mayLeave()) answer('bye', onLeave) }}
      onDismiss={() => { if (!hurry()) onStay?.() }}
    />
  )
}
