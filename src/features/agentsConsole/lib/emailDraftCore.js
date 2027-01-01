// Pure rules for /admin/email-drafts: who a draft is for, what an error means
// in plain words, and what "send the ticked ones" really sends.

// The server sends at most this many per call (MAX_BULK in functions/emailAgent).
export const MAX_BULK = 25

export const KIND_CHIPS = {
  welcome: 'Welcome',
  reminder: 'Come back',
  feedback: 'Feedback',
  missyou: 'We miss you',
  holiday: 'Holiday',
  incident: 'Sorry, payments fixed',
  paymentfixed: 'Payments work again',
  newsletterwelcome: 'Newsletter welcome',
  custom: 'Written by you',
}

export const isGroup = (draft) => draft?.audience?.type === 'group'
export const isEditable = (draft) => draft?.status === 'pending' || draft?.status === 'failed'
export const canTick = (draft) => isEditable(draft) && !isGroup(draft)

export const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`

/** The kinds in a list, in a fixed order, with how many of each. */
export function kindsIn(drafts) {
  return Object.keys(KIND_CHIPS)
    .map((kind) => [kind, drafts.filter((d) => d.kind === kind).length])
    .filter(([, n]) => n > 0)
}

/** A draft as the admin has it on screen: the stored words with their changes on top. */
export function withEdit(draft, edit) {
  const stored = { subject: draft.subject || '', text: draft.text || '' }
  return edit && isEditable(draft) ? { ...stored, ...edit } : stored
}

/** The edits map after one change; words put back as they were are not a change. */
export function putEdit(edits, draft, next) {
  const { [draft.id]: _old, ...rest } = edits
  if (next.subject === (draft.subject || '') && next.text === (draft.text || '')) return rest
  return { ...rest, [draft.id]: next }
}

/**
 * What to send for the ticked drafts. A changed one goes by itself through the
 * single step that carries its new words, because the many-at-once step sends
 * what is stored on the server.
 */
export function bulkPlan(drafts, edits) {
  const changed = []
  const asWritten = []
  const empty = []
  for (const d of drafts) {
    const words = withEdit(d, edits[d.id])
    if (!words.subject.trim() || !words.text.trim()) empty.push(d)
    else if (edits[d.id]) changed.push({ id: d.id, ...words })
    else asWritten.push(d.id)
  }
  return { changed, asWritten, empty }
}

const FIX = 'This needs a technical fix.'

/** What a mail error means for the person reading it. The code itself stays in a title. */
export function mailErrorWords(raw) {
  const s = String(raw || '')
  if (/not (configured|set up)|SMTP secrets/i.test(s)) return `ZedExams has no email account set up, so nothing was sent. ${FIX}`
  if (/EAUTH|\b53[0-9]\b|invalid login|authentication/i.test(s)) return `ZedExams could not sign in to its email account. Nothing was sent. ${FIX}`
  if (/activity.check.failed/i.test(s)) return 'Could not check when they last used ZedExams. Try again.'
  if (/EENVELOPE|\b55[0-3]\b|\b5\.1\.\d|no recipients|recipient address/i.test(s)) return 'The email address was not accepted. Check that it is written correctly.'
  if (/ETIMEDOUT|ECONN|ESOCKET|EDNS|ENOTFOUND|time.?out|\b4[25]\d\b/i.test(s)) return 'The mail service was busy or could not be reached. Try again in a few minutes.'
  if (/too-many-recipients/.test(s)) return 'That group is too big to send to in one go. Choose a smaller group.'
  return 'The email could not be sent. Try again. If it fails again, ask for technical help.'
}

/** A server call that did not answer properly. Its own sentences are kept. */
export function callErrorWords(e) {
  const code = String(e?.code || '').replace('functions/', '')
  const msg = String(e?.message || '')
  if (code === 'deadline-exceeded') return 'No answer yet. Some emails may already be sent, so check the Sent list before you press again.'
  if (/not (configured|set up)|SMTP secrets/i.test(msg)) return mailErrorWords(msg)
  if (/^[A-Z].* .*[.?!]$/s.test(msg) && code !== 'internal' && code !== 'unknown') return msg
  if (code === 'unauthenticated' || code === 'permission-denied') return 'You are not allowed to do that. Sign in again and try once more.'
  return 'Could not reach the server. Check your connection and try again.'
}

/** The question before an email goes to a whole group. */
export function groupQuestion(draft) {
  const partial = draft.status === 'partial' || draft.status === 'sending'
  const n = partial && draft.remainingCount ? draft.remainingCount : draft.recipientCount || 0
  const who = draft.to || 'the group'
  return {
    title: partial ? `Send to the ${people(n)} still to go?` : `Send this email to ${people(n)}?`,
    who,
    note: n > 100
      ? 'It goes to 100 people at a time. After each 100 you press Send to the rest.'
      : 'Anyone who has turned off email since it was written is left out.',
  }
}
