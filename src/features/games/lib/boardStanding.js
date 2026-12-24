/**
 * boardStanding — can this learner be on the weekly leaderboard, and what may
 * a screen truthfully say about it?
 *
 * The board is written by the server (functions/gamesLeaderboard), which skips
 * a round when the learner is not approved by a guardian, has chosen to be
 * hidden, or is staff. A skipped round is never added later, so nothing here
 * promises that an old score will turn up once the account is approved.
 *
 * This only chooses WORDS. The server and firestore.rules decide.
 *
 * Pure — tested by boardStanding.test.js.
 */
import { CAPABILITY, resolveLearnerAccess } from '../../../utils/guardianConsent.js'

export const STANDING = Object.freeze({
  SHOWN: 'shown',
  PENDING: 'pending',
  HIDDEN: 'hidden',
  GUARDIAN_OFF: 'guardian-off',
  STAFF: 'staff',
  UNKNOWN: 'unknown',
})

const STAFF_ROLES = new Set(['admin', 'superAdmin', 'teacher'])

/** Settings › Password & security › "Hidden from leaderboards". */
export function isHiddenFromBoards(profile) {
  return profile?.learnerSettings?.privacy?.profileVisibility === 'private'
}

export function boardStanding(profile) {
  if (!profile || typeof profile !== 'object') return STANDING.UNKNOWN
  if (STAFF_ROLES.has(profile.role)) return STANDING.STAFF
  if (profile.role !== 'learner') return STANDING.UNKNOWN
  if (isHiddenFromBoards(profile)) return STANDING.HIDDEN

  const access = resolveLearnerAccess(profile)
  // A guardian who said no: say nothing about it on a game screen.
  if (access.reason === 'guardian-denied') return STANDING.UNKNOWN

  const effective = profile.guardian?.effective || {}
  if (effective.permissions?.leaderboard === false) return STANDING.GUARDIAN_OFF
  // The rules read this mirror by name, so an explicit false wins.
  if (effective.approved === false) return STANDING.PENDING
  if (effective.approved === true) return STANDING.SHOWN
  return access.capabilities.includes(CAPABILITY.LEADERBOARD) ? STANDING.SHOWN : STANDING.PENDING
}

const GUARDIAN_LINK = Object.freeze({ to: '/settings/guardian', label: 'See how' })
const PRIVACY_LINK = Object.freeze({ to: '/settings/security', label: 'Change this in Settings' })

const WHY_NOT = {
  [STANDING.PENDING]: {
    text: 'You can join the leaderboard after your parent or guardian approves your account.',
    link: GUARDIAN_LINK,
  },
  [STANDING.HIDDEN]: { text: 'You chose to be hidden from the leaderboard.', link: PRIVACY_LINK },
  [STANDING.GUARDIAN_OFF]: { text: 'Your parent or guardian has turned the leaderboard off for you.', link: null },
  [STANDING.STAFF]: { text: 'Staff accounts are not on the leaderboard.', link: null },
}

/**
 * Was the score refused because this account may not be on the board, rather
 * than lost to a bad connection? The round was still played: today's challenge
 * day is the learner's own record and is counted (its rule asks nothing about
 * the leaderboard).
 */
export function scoreRefused(save) {
  return save?.ok === false && save.reason === 'permission-denied'
}

/** Why this learner is not on the board: `{ text, link }`, or null. */
export function whyNotOnBoard(standing) {
  return WHY_NOT[standing] || null
}

/** The line under the points once a score IS saved. */
export function savedScoreLine(standing) {
  if (standing === STANDING.SHOWN) return { text: "Added to this week's leaderboard", link: null }
  const why = whyNotOnBoard(standing)
  if (!why) return { text: 'Your score is saved.', link: null }
  return { text: `Your score is saved. ${why.text}`, link: why.link }
}

/**
 * The note for a score that did NOT save. The rules refuse a score from an
 * account that may not be on the board, and "check your connection" would send
 * that learner looking for a fault that is not there.
 */
export function unsavedScoreLine(standing, reason = '') {
  if (reason === 'permission-denied') {
    if (standing === STANDING.PENDING) {
      return 'This score was not saved. Scores are saved after your parent or guardian approves your account.'
    }
    if (standing === STANDING.GUARDIAN_OFF) {
      return 'This score was not saved, because your parent or guardian has turned the leaderboard off.'
    }
  }
  return 'Score not saved. Check your connection and play again.'
}
