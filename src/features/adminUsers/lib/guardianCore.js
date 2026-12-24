/**
 * What the admin "Parent or guardian" card says, from users/{uid}.guardian
 * alone. The linked-adult records are readable only by the parent and the
 * child, so they are not claimed here.
 */
import { CONSENT_STATUS, displayContact, resolveLearnerAccess } from '../../../utils/guardianConsent'
import { formatDay } from './userRecordCore'

const HOW_ASKED = { email: 'Email', whatsapp: 'WhatsApp', same_device: "On the learner's own device" }
const HOW_ANSWERED = {
  link: 'They opened the approval link',
  payment: 'They paid for the plan',
  code: 'They used a family code',
  same_device: "They answered on the learner's device",
}

/**
 * Null when there is nothing to show: not a learner, or an adult learner who
 * was never asked for a guardian.
 *
 * @return {null | { state: string, tone: string, rows: {label: string, value: string, href?: string}[] }}
 */
export function guardianSummary(profile) {
  if (!['learner', 'student'].includes(profile?.role)) return null
  const g = profile.guardian && typeof profile.guardian === 'object' ? profile.guardian : null
  if (profile.isMinor === false && !g) return null
  // The shared rule reads a record with a broken answer as waiting, not approved.
  const status = g ? resolveLearnerAccess({ role: 'learner', guardian: g }).status : CONSENT_STATUS.UNKNOWN
  const decided = formatDay(g?.decidedAt)
  const asked = formatDay(g?.lastSentAt || g?.requestedAt)
  const on = (words, day) => (day ? `${words} on ${day}` : words)

  const [state, tone] = {
    [CONSENT_STATUS.GRANTED]: [on('Approved', decided), 'ok'],
    [CONSENT_STATUS.DENIED]: [on('Said no', decided), 'bad'],
    [CONSENT_STATUS.EXPIRED]: ['The request ran out with no answer', 'wait'],
    [CONSENT_STATUS.PENDING]: ['Waiting for an answer', 'wait'],
  }[status] || ['No parent or guardian on record', 'wait']

  const rows = []
  const channel = g?.channel || g?.method || ''
  const contact = String(g?.contact || '').trim()
  if (contact) {
    rows.push({
      label: 'Contact',
      value: displayContact({ channel, value: contact }),
      href: contact.includes('@') ? `mailto:${contact}` : `tel:${contact.replace(/\s+/g, '')}`,
    })
  }
  if (asked && HOW_ASKED[channel]) rows.push({ label: 'Asked', value: `${HOW_ASKED[channel]}, ${asked}` })
  else if (asked) rows.push({ label: 'Asked', value: asked })
  const how = status === CONSENT_STATUS.GRANTED ? HOW_ANSWERED[g?.evidence?.via] : ''
  if (how) rows.push({ label: 'How', value: how })
  return { state, tone, rows }
}
