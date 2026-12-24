/**
 * Pure rules and words for what an admin may do to somebody's account:
 * suspend, delete, restore, change the role. The server decides
 * (functions/adminUsers.js); this keeps the screen from offering what it will
 * refuse, and says beforehand what is about to happen.
 */
import { planLine } from './userRecordCore'

export function personName(person) {
  return person?.displayName || person?.email || 'This person'
}

/** Why the viewer cannot change this account, as one line. Null when they can. */
export function lockedReason({ person, viewerUid, viewerRole }) {
  if (viewerUid && person?.id === viewerUid) return 'This is your own account. Ask another admin to change it.'
  if (person?.role === 'superAdmin' && viewerRole !== 'superAdmin') return 'Only a super admin can change this account.'
  return null
}

/** A parent or guardian said no, so restoring reopens their question. */
export function wasDeclined(person) {
  const status = person?.guardian?.consentStatus
  return status === 'denied' || Boolean(person?.scheduledDeletionAt && status !== 'granted')
}

const paid = (person) => {
  const plan = planLine(person)
  return plan.paid ? plan.text : ''
}

export function statusQuestion(target, person) {
  const name = personName(person)
  const plan = paid(person)
  if (target === 'suspended') {
    return {
      title: 'Suspend this account?',
      lines: [
        `${name} is signed out at once and cannot use ZedExams until you restore the account.`,
        plan && `They have a paid plan (${plan}). It keeps counting down while the account is suspended.`,
      ].filter(Boolean),
      confirmLabel: 'Suspend',
      variant: 'danger',
    }
  }
  if (target === 'deleted') {
    return {
      title: 'Delete this account?',
      lines: [
        `${name} is signed out at once and cannot use ZedExams any more. Nothing is erased, so you can bring the account back with Restore.`,
        plan && `They have a paid plan (${plan}).`,
      ].filter(Boolean),
      confirmLabel: 'Delete account',
      variant: 'danger',
    }
  }
  return {
    title: 'Restore this account?',
    lines: [
      `${name} will be able to sign in and use ZedExams again.`,
      wasDeclined(person) && 'A parent or guardian said no to this account. Restoring it stops the deletion and puts their answer back to waiting, so they need to be asked again.',
    ].filter(Boolean),
    confirmLabel: 'Restore',
    variant: 'primary',
  }
}

export function statusDone(target, person) {
  const name = personName(person)
  if (target === 'suspended') return `${name} is suspended and signed out.`
  if (target === 'deleted') return `${name}'s account is deleted. You can still restore it.`
  return `${name}'s account is restored.`
}

/** What the server has just written, so the page shows it without a reload. */
export function withStatus(person, target, reason = '', now = new Date()) {
  const next = {
    ...person,
    status: target,
    suspendedAt: target === 'suspended' ? now : null,
    suspendReason: target === 'suspended' ? reason : '',
    deletedAt: target === 'deleted' ? now : null,
  }
  if (target === 'active') {
    next.scheduledDeletionAt = null
    if (person?.guardian?.consentStatus === 'denied') next.guardian = { ...person.guardian, consentStatus: 'pending' }
  }
  return next
}

export const ROLE_CHOICES = [
  { role: 'learner', label: 'Learner' },
  { role: 'teacher', label: 'Teacher' },
  { role: 'admin', label: 'Admin' },
]

const isAdminRole = (role) => role === 'admin' || role === 'superAdmin'

export function roleQuestion(target, person) {
  const name = personName(person)
  if (target === 'admin') {
    return {
      title: `Make ${name} an admin?`,
      lines: [
        `${name}${person?.email && person.email !== name ? ` (${person.email})` : ''} will be able to see every learner's details, change payments, and suspend or delete accounts.`,
        'They are signed out now. The next time they sign in they must set up an authenticator app on their phone.',
      ],
      confirmLabel: 'Make admin',
      variant: 'danger',
    }
  }
  const to = target === 'teacher' ? 'teacher' : 'learner'
  return {
    title: `Make ${name} a ${to}?`,
    lines: [
      isAdminRole(person?.role) && `${name} will no longer be an admin.`,
      `They are signed out now, and see the ${to} side the next time they sign in.`,
    ].filter(Boolean),
    confirmLabel: `Make ${to}`,
    variant: isAdminRole(person?.role) ? 'danger' : 'primary',
  }
}

export function roleDone(target, person) {
  return `${personName(person)} is now ${target === 'admin' ? 'an admin' : `a ${target}`}.`
}

const NO_ANSWER = new Set(['functions/unavailable', 'functions/deadline-exceeded', 'functions/internal', 'functions/unknown'])

/** The server's own sentence when it sent one, without codes; else what to do. */
export function actionError(err) {
  const text = String(err?.message || '').replace(/\s*\[[^\]]*\]\s*$/, '').trim()
  if (NO_ANSWER.has(err?.code) || !text || /^internal$/i.test(text)) {
    return 'Check your connection and try again.'
  }
  return text
}
