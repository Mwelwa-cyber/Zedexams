/**
 * What can be waiting on an admin, most urgent first: a child in trouble, then
 * money, then everything else. One list for the bell's "Waiting on you" block
 * and the dashboard's "Needs you today", so the two always say the same.
 *
 * `key` is a key of the counts in `adminBadges.js`. An item with `say` is not a
 * count: it is one thing to look at, in the words for the value it has.
 */
import {
  AlertTriangle, CreditCard, Flag, Lightbulb, ListChecks, Mail, MessageCircle, ShieldAlert,
} from 'lucide-react'
import { Bot } from '../../../shared/components/icons'

/** How close the month's AI limit is (`badges.aiLimit`). */
export const AI_LIMIT_LEVEL = Object.freeze({ close: 1, reached: 2 })

const sayAiLimit = (level) => (level >= AI_LIMIT_LEVEL.reached
  ? { text: 'This month’s AI limit is reached, so the AI is stopping for everyone', urgent: true }
  : { text: 'This month’s AI limit is nearly used' })

export const WAITING_ITEMS = [
  { key: 'childSafety', to: '/admin/reports', icon: ShieldAlert, urgent: true, one: 'new child safety report', many: 'new child safety reports' },
  { key: 'incidents', to: '/admin/payment-problems', icon: AlertTriangle, urgent: true, one: 'payment problem to look at', many: 'payment problems to look at' },
  { key: 'aiLimit', to: '/admin/ai-costs', icon: Bot, say: sayAiLimit },
  { key: 'payments', to: '/admin/payments', icon: CreditCard, one: 'payment to check', many: 'payments to check' },
  { key: 'otherReports', to: '/admin/reports', icon: MessageCircle, one: 'new report or support message', many: 'new reports and support messages' },
  { key: 'questionReports', to: '/admin/question-reports', icon: Flag, one: 'mistake reported in a question', many: 'mistakes reported in questions' },
  { key: 'content', to: '/admin/approvals', icon: ListChecks, one: 'quiz or note waiting for approval', many: 'quizzes and notes waiting for approval' },
  { key: 'questions', to: '/admin/question-review', icon: ListChecks, one: 'question to review', many: 'questions to review' },
  { key: 'emailDrafts', to: '/admin/email-drafts', icon: Mail, one: 'email draft to approve', many: 'email drafts to approve' },
  { key: 'feedback', to: '/admin/feedback', icon: Lightbulb, one: 'new suggestion', many: 'new suggestions' },
]

/**
 * A count as the lists need it. `otherReports` is the reports number without
 * the child safety ones, which have their own row above it.
 */
function countFor(key, badges) {
  if (key !== 'otherReports') return badges?.[key]
  if (badges?.reports === null) return null
  return Math.max(0, (Number(badges?.reports) || 0) - (Number(badges?.childSafety) || 0))
}

/** The waiting rows with a count above zero, most urgent first. Pure. */
export function waitingRows(badges = {}) {
  return WAITING_ITEMS
    .map((item) => ({ ...item, count: Number(countFor(item.key, badges)) || 0 }))
    .filter((item) => item.count > 0)
    .map(({ say, ...item }) => (say ? { ...item, ...say(item.count), count: 1 } : item))
}

export function waitingTotal(badges = {}) {
  return waitingRows(badges).reduce((sum, row) => sum + row.count, 0)
}

/** Is any count unknown because it could not be loaded (null)? Pure. */
export function waitingUnknown(badges = {}) {
  return WAITING_ITEMS.some((item) => countFor(item.key, badges) === null)
}
