import { useEffect, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { statusQuestion } from '../lib/accountActionsCore'

/**
 * The question before suspending, deleting or restoring somebody. The same one
 * on the list and on the person's page.
 *
 * @param {{ask: null | {target: 'suspended'|'deleted'|'active', person: object}}} props
 */
export default function AccountStatusDialog({ ask, busy = false, onConfirm, onCancel }) {
  const [reason, setReason] = useState('')
  useEffect(() => { if (ask) setReason('') }, [ask])
  if (!ask) return null
  const q = statusQuestion(ask.target, ask.person)
  return (
    <ConfirmDialog
      open
      title={q.title}
      message={(
        <div className="space-y-3">
          {q.lines.map((line) => <p key={line}>{line}</p>)}
          {ask.target === 'suspended' && (
            <label className="block">
              <span className="block text-xs font-black theme-text-muted mb-1">Reason (not required, kept in the activity log)</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                placeholder="e.g. payment dispute, abuse report"
                className="theme-input w-full rounded-xl border theme-border px-3 py-2 text-base"
              />
            </label>
          )}
        </div>
      )}
      confirmLabel={q.confirmLabel}
      variant={q.variant}
      loading={busy}
      onConfirm={() => onConfirm(reason.trim())}
      onCancel={onCancel}
    />
  )
}
