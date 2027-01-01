import { isEditable, isGroup, mailErrorWords, people, withEdit } from '../lib/emailDraftCore'

// One email on /admin/email-drafts. Closed it is a short row (who, what kind,
// the subject and the first words); tapping it opens the full text and the
// buttons. The admin's changes live on the page (`edit`), so closing the card,
// changing tab or sending it with others never loses them.

const STATUS_META = {
  pending:  { label: 'Waiting for you', cls: 'bg-yellow-100 text-yellow-800' },
  sending:  { label: 'Sending',         cls: 'bg-blue-100 text-blue-700' },
  partial:  { label: 'Partly sent',     cls: 'bg-blue-100 text-blue-700' },
  sent:     { label: 'Sent',            cls: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejected',        cls: 'bg-gray-200 text-gray-600' },
  skipped:  { label: 'Not sent',        cls: 'bg-orange-100 text-orange-700' },
  failed:   { label: 'Failed',          cls: 'bg-red-100 text-red-700' },
}

const KIND_LABEL = {
  'welcome:learner': '👋 Welcome · learner',
  'welcome:teacher': '👋 Welcome · teacher',
  'reminder:learner': '⏰ Come back · learner',
  'reminder:teacher': '⏰ Get started · teacher',
  'feedback:teacher': '💬 Feedback · teacher',
  'missyou:teacher': '💛 We miss you · teacher',
  'custom:learner': '✍️ Written by you · learner',
  'custom:teacher': '✍️ Written by you · teacher',
  'welcome:learner:parent': '👋 Welcome · to a parent',
  'reminder:learner:parent': '⏰ Come back · to a parent',
  'holiday:learner': '🎉 Holiday greeting · learners',
  'holiday:teacher': '🎉 Holiday greeting · teachers',
  'incident:learner': '🛠️ Sorry, payments fixed · learner',
  'incident:teacher': '🛠️ Sorry, payments fixed · teacher',
  'incident:learner:parent': '🛠️ Sorry, payments fixed · to a parent',
  'paymentfixed:learner': '💳 Payments work again · learner',
  'paymentfixed:teacher': '💳 Payments work again · teacher',
  'paymentfixed:learner:parent': '💳 Payments work again · to a parent',
  'newsletterwelcome:subscriber': '📰 Welcome · newsletter subscriber',
  'custom:subscriber': '✍️ Written by you · newsletter subscribers',
}

function kindLabel(draft) {
  const base = `${draft.kind}:${draft.role}`
  return (draft.sendTo === 'parent' && KIND_LABEL[`${base}:parent`]) || KIND_LABEL[base] || draft.kind
}

const SKIP_REASON = {
  'opted-out': 'They turned off email',
  'has-plan': 'They have a plan now',
  'minor-without-guardian-consent': 'Under 18 without a parent’s consent',
  'no-parent-email': 'Under 18 and no parent email on the account',
  'parent-opted-out': 'The parent turned off these emails',
  'parent-declined-account': 'The parent said no to the account',
  'recipient-changed': 'The email address changed after this was written',
  'no-email': 'No email address',
  suspended: 'Account suspended',
  'no-profile': 'Account deleted',
  unsubscribed: 'They unsubscribed from the newsletter',
  'not-subscribed': 'No longer on the newsletter list',
  'holiday-over': 'The holiday passed before it was approved',
  'came-back': 'They have used ZedExams again',
}

export const skipWords = (reason) => SKIP_REASON[reason] || 'They cannot get this email now'

/** "Sunday 24 October" from "2027-10-24"; both days when several share one greeting. */
function holidayDays({ from, to }) {
  const say = (day) => new Date(`${day}T00:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '')
  return from === to ? say(from) : `${say(from)} to ${say(to)}`
}

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// A send that has been "sending" this long crashed. Mirrors STALE_SENDING_MS
// in functions/emailAgent/emailAgentCore.js, which decides.
const STUCK_SENDING_MS = 10 * 60 * 1000

function isStuckSending(draft) {
  if (draft.status !== 'sending' || !draft.approvedAt?.toDate) return false
  return Date.now() - draft.approvedAt.toDate().getTime() > STUCK_SENDING_MS
}

export default function EmailDraftCard({
  draft, edit, busy, checked, open, onOpen, onToggle, onEdit, onUndoEdit, onApprove, onReject, onTest,
}) {
  const { subject, text } = withEdit(draft, edit)
  const group = isGroup(draft)
  const partial = draft.status === 'partial'
  // A group email that some people already have cannot be changed: the rest
  // must get the same email.
  const editable = isEditable(draft)
  const stuck = isStuckSending(draft)
  const actionable = editable || partial || stuck
  const edited = editable && (subject !== (draft.subject || '') || text !== (draft.text || ''))
  const meta = STATUS_META[draft.status] || { label: draft.status, cls: 'bg-gray-100 text-gray-600' }
  const anyBusy = !!busy

  return (
    <article className="bg-white rounded-2xl border theme-border p-4 space-y-3" aria-label={`Email to ${draft.name || draft.to}`}>
      <div className="flex items-start gap-3">
        {editable && !group && (
          <input
            type="checkbox" checked={checked} onChange={onToggle}
            aria-label={`Select email to ${draft.to}`} className="mt-0.5 h-6 w-6 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex gap-1.5 flex-wrap items-center">
            <span className="text-xs font-black text-gray-700">{kindLabel(draft)}</span>
            <span className={`text-xs font-black px-2 py-0.5 rounded-full ${meta.cls}`}>{meta.label}</span>
            {draft.mode === 'auto' && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-green-50 text-green-700">Auto</span>}
            {edited
              ? <span className="text-xs font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Changed by you</span>
              : draft.edited && <span className="text-xs font-bold text-gray-500">Edited</span>}
            <span className="text-xs text-gray-500">{fmt(draft.createdAt)}</span>
          </div>
          {group ? (
            <p className="text-sm text-gray-700 mt-1">
              To <span className="font-bold">{draft.to}</span>
              {' · '}{people(draft.recipientCount || 0)} when written
              {draft.sentCount ? ` · ${draft.sentCount} sent so far` : ''}
              {partial && draft.remainingCount ? ` · ${draft.remainingCount} still to go` : ''}
            </p>
          ) : (
            <p className="text-sm text-gray-700 mt-1">
              To {draft.sendTo === 'parent'
                ? <span className="font-bold">the parent of {draft.name || 'a learner'}</span>
                : draft.sendTo === 'subscriber'
                  ? <span className="font-bold">a newsletter subscriber</span>
                  : <span className="font-bold">{draft.name || 'Unknown'}</span>} · <span className="break-all">{draft.to}</span>
            </p>
          )}
          {draft.holiday?.to && (
            <p className="text-sm text-gray-700 mt-1">
              For <span className="font-bold">{draft.holiday.name}</span>, {holidayDays(draft.holiday)}.
              {actionable && ' It cannot be sent after that.'}
            </p>
          )}
          {open && !group && Array.isArray(draft.basedOn) && draft.basedOn.length > 0 && (
            <div className="mt-2 rounded-xl bg-gray-50 border theme-border px-3 py-2" aria-label="Why this email">
              <p className="text-xs font-black text-gray-600">
                {draft.activity ? 'Written from what they did' : 'Nothing to mention yet, so this is the general email'}
              </p>
              <ul className="mt-1 space-y-0.5">
                {draft.basedOn.slice(0, 6).map((line) => (
                  <li key={line} className="text-xs text-gray-600">{line}</li>
                ))}
              </ul>
            </div>
          )}
          {group && partial && draft.error && (
            <p className="text-xs font-bold text-red-700 mt-1" title={draft.error}>Stopped: {mailErrorWords(draft.error)}</p>
          )}
          {stuck && (
            <p className="text-xs font-bold text-orange-700 mt-1">
              {group
                ? 'Sending stopped part-way. Try again to reach the people still to go.'
                : 'Sending stopped before it finished. They may already have this email.'}
            </p>
          )}
          {draft.status === 'skipped' && (
            <p className="text-xs font-bold text-orange-700 mt-1">Not sent: {skipWords(draft.skipReason)}</p>
          )}
          {draft.status === 'failed' && draft.error && (
            <p className="text-xs font-bold text-red-700 mt-1" title={draft.error}>{mailErrorWords(draft.error)}</p>
          )}
          {draft.status === 'sent' && (
            <p className="text-xs text-green-700 mt-1">
              Sent {fmt(draft.sentAt)}{draft.approvedBy === 'auto' ? ' automatically' : ''}
              {draft.endedEarly && '. The holiday passed before it reached everyone.'}
            </p>
          )}
        </div>
      </div>

      <button
        type="button" onClick={onOpen} aria-expanded={open}
        className="block w-full min-h-[44px] text-left"
      >
        {!open && (
          <>
            <span className="block text-sm font-black text-gray-800 break-words">{subject || 'No subject'}</span>
            <span className="block text-sm text-gray-600 line-clamp-2 break-words">{text.replace(/\s+/g, ' ')}</span>
          </>
        )}
        <span className="mt-1 inline-block text-sm font-black theme-accent-text underline">
          {open ? 'Close' : actionable ? 'Open to read, change or send' : 'Open to read'}
        </span>
      </button>

      {open && (
        <>
          <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
            Subject
            <input
              type="text" value={subject} onChange={(e) => onEdit({ subject: e.target.value, text })} readOnly={!editable} maxLength={150}
              className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm font-bold text-gray-800 normal-case tracking-normal"
            />
          </label>
          <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
            Message
            <textarea
              value={text} onChange={(e) => onEdit({ subject, text: e.target.value })} readOnly={!editable} rows={13} maxLength={5000}
              className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm text-gray-800 font-normal normal-case tracking-normal whitespace-pre-wrap"
            />
          </label>
          <p className="text-xs text-gray-500">An unsubscribe link is added at the bottom when the email is sent.</p>

          {group && editable && draft.recipientCount > 100 && (
            <p className="text-xs theme-text-muted">It goes out 100 at a time. After each 100, press Send to the rest.</p>
          )}

          {actionable && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button" disabled={anyBusy || !subject.trim() || !text.trim()} onClick={onApprove}
                className="text-sm font-black px-4 min-h-[44px] rounded-full bg-green-600 text-white disabled:opacity-50"
              >
                {busy === `approve:${draft.id}` ? 'Sending…'
                  : partial ? 'Send to the rest'
                  : draft.status === 'failed' || stuck ? 'Try sending again'
                  : 'Approve & send'}
              </button>
              <button
                type="button" disabled={anyBusy} onClick={onTest}
                className="text-sm font-black px-4 min-h-[44px] rounded-full border theme-border disabled:opacity-50"
              >
                {busy === `test:${draft.id}` ? 'Sending test…' : 'Send a test to me'}
              </button>
              {draft.status === 'pending' && (
                <button
                  type="button" disabled={anyBusy} onClick={onReject}
                  className="text-sm font-black px-4 min-h-[44px] rounded-full border border-red-200 text-red-700 disabled:opacity-50"
                >
                  Reject
                </button>
              )}
              {edited && (
                <button
                  type="button" disabled={anyBusy} onClick={onUndoEdit}
                  className="text-sm font-black px-4 min-h-[44px] rounded-full border theme-border disabled:opacity-50"
                >
                  Undo my changes
                </button>
              )}
            </div>
          )}
        </>
      )}
    </article>
  )
}
