import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LeaveGuard from '../../../shared/components/LeaveGuard'

/**
 * The box every editor on this page opens in. It owns the three things each of
 * them needed and none had: the dialog role, Escape (which is also what the
 * phone's Back button sends), and a question before typed work is thrown away.
 *
 * `children` is given `close`, for the box's own Cancel button.
 */
export default function ModalFrame({
  label, dirty = false, busy = false, onClose, small = false,
  leaveTitle, leaveMessage, children,
}) {
  const [asking, setAsking] = useState(false)
  const panel = useRef(null)
  const close = () => {
    if (busy) return
    if (dirty) setAsking(true)
    else onClose()
  }
  const latest = useRef(close)
  latest.current = close

  useEffect(() => { panel.current?.focus() }, [])
  useEffect(() => {
    if (asking) return undefined
    const onKey = (event) => { if (event.key === 'Escape') latest.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [asking])

  return (
    <>
      <div className="ss-modal-backdrop">
        <div
          ref={panel}
          className={`ss-modal${small ? ' is-small' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
        >
          {children(close)}
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        title="Close without saving?"
        message="What you typed here is not saved. If you close it now it is lost."
        confirmLabel="Close it"
        cancelLabel="Keep typing"
        emphasis="cancel"
        onConfirm={onClose}
        onCancel={() => setAsking(false)}
      />
      <LeaveGuard when={dirty || busy} up="/admin/cbc-kb" title={leaveTitle} message={leaveMessage} />
    </>
  )
}
