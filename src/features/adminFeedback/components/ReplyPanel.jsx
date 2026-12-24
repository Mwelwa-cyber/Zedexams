import { useState } from 'react'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { useDebouncedDraftWrite } from '../../../hooks/useDebouncedDraftWrite'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

/**
 * Write and send an email reply to one message: a report (/admin/reports) or,
 * with `kind="feedback"`, a suggestion (/admin/feedback). The server
 * (functions/emailAgent/reportReply.js) checks the address and records it.
 */
const functions = getFunctions(app, 'us-central1')
const manageEmailDrafts = httpsCallable(functions, 'manageEmailDrafts', { timeout: 120_000 })

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// One unsent reply per message, on this device only.
const draftKey = (id) => `zedexams:admin-reply:${id}`
const readDraft = (id) => { try { return localStorage.getItem(draftKey(id)) } catch { return null } }
const dropDraft = (id) => { try { localStorage.removeItem(draftKey(id)) } catch { /* nothing to drop */ } }

const BTN = '!min-h-[44px]'

export default function ReplyPanel({ item, kind = 'report', onSent }) {
  const toast = useToast()
  const suggested = item.echoDraftReply || ''
  const reply = item.reply || null
  const sent = reply?.state === 'sent'
  const [kept, setKept] = useState(() => readDraft(item.id))
  const [open, setOpen] = useState(Boolean(kept))
  const [text, setText] = useState(kept ?? (sent ? '' : suggested))
  const [asking, setAsking] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const { cancel } = useDebouncedDraftWrite({
    payload: open && text.trim() && text !== suggested ? text : null,
    write: (value) => localStorage.setItem(draftKey(item.id), value),
  })

  if (!suggested && !item.email) return null

  function type(value) {
    setText(value)
    // Back to the suggestion, or emptied: there is nothing of yours to keep.
    if (!value.trim() || value === suggested) dropDraft(item.id)
  }

  function copyReply() {
    Promise.resolve(navigator?.clipboard?.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')))
      .then(() => toast.success('Reply copied.'))
      .catch(() => toast.error('Could not copy. Press and hold the text to copy it.'))
  }

  async function sendReply() {
    if (sending) return
    setSending(true)
    setError('')
    let res = null
    try {
      res = await manageEmailDrafts({ op: 'replyToReport', kind, id: item.id, text: text.trim(), to: item.email })
    } catch (e) {
      setError(serverMessage(e) || 'Could not send the reply. Your words are still here.')
    }
    setSending(false)
    setAsking(false)
    if (!res) return
    // It is sent. Nothing below may show as a failed send, or leave the sent
    // words in the box looking like a reply still to send.
    cancel()
    dropDraft(item.id)
    setKept(null)
    setText('')
    setOpen(false)
    toast.success(`Reply sent to ${res.data?.to || item.email}`)
    onSent?.()
  }

  const toggleLabel = open
    ? (suggested && !sent ? 'Hide suggested reply' : 'Hide reply')
    : sent
      ? 'Write another reply'
      : (suggested ? 'Show suggested reply' : 'Write a reply')

  return (
    <div className="space-y-2 text-sm">
      {sent && (
        <p data-testid="report-replied" className="text-green-700">
          <span className="font-black">Replied</span> {fmt(reply.sentAt)} to {reply.to}
        </p>
      )}
      {reply?.state === 'failed' && (
        <p className="text-red-700">The last reply could not be sent. You can try again.</p>
      )}
      <button type="button" className="min-h-[44px] font-bold theme-accent-text underline" onClick={() => setOpen((v) => !v)}>
        {toggleLabel}
      </button>
      {open && (
        <div className="space-y-2 rounded-xl border theme-border bg-gray-50 p-3">
          {item.email ? (
            <>
              {kept && <p className="font-bold text-amber-700">This is the reply you had started. It is not sent yet.</p>}
              <label className="sr-only" htmlFor={`reply-${item.id}`}>Reply to {item.name || item.email}</label>
              <textarea
                id={`reply-${item.id}`}
                data-testid="report-reply-text"
                value={text}
                onChange={(e) => type(e.target.value)}
                rows={10}
                maxLength={5000}
                className="theme-input w-full rounded-lg border theme-border p-3 text-base"
              />
              <p className="theme-text-muted">
                {suggested && !sent ? 'A computer wrote this. ' : ''}
                Check it, then press Send reply. It goes to {item.email} from ZedExams.
              </p>
            </>
          ) : (
            <>
              <p className="whitespace-pre-wrap theme-text">{suggested}</p>
              <p className="theme-text-muted">This message has no email address, so it cannot be sent from here.</p>
            </>
          )}
          {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className={BTN} variant="secondary" onClick={copyReply}>Copy reply</Button>
            {item.email && (
              <Button size="sm" className={BTN} data-testid="report-reply-send" onClick={() => setAsking(true)} disabled={sending || !text.trim()}>Send reply</Button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        title={`Send this reply to ${item.email}?`}
        message="They get it as an email from ZedExams. It cannot be taken back."
        confirmLabel="Send reply"
        cancelLabel="Go back"
        variant="primary"
        loading={sending}
        onConfirm={sendReply}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}
