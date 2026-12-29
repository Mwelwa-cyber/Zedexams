/**
 * setupWizardCore — the first-run setup screen, as rules rather than as JSX.
 *
 * The COMPLIANCE half of joining — role picker, the neutral age gate, the
 * guardian-email hand-off — lives in `src/utils/signupFlowCore.js` with its
 * own tests. Nothing here re-decides any of that; a learner reaches this
 * screen only once that flow has already produced an account.
 *
 * What this owns is the one answer the learner side cannot run without: the
 * grade. School and subjects were asked here too until 2026-12-29. The owner
 * wanted a new learner in their first quiz sooner, so both are now only in
 * Settings (Profile, Learning), and nobody is held up by them.
 *
 * Pure: no DOM, no storage, no React, no Firebase.
 */

/**
 * Is this a grade the learner side can actually serve?
 *
 * Deliberately strict about the string forms Firestore hands back ('7', 7,
 * ' 7 ') and deliberately silent about which grades exist — the caller passes
 * the catalogue, because the catalogue is config and this is a rule.
 */
export function normalizeGrade(value, allowed) {
  const n = Number(String(value ?? '').trim())
  if (!Number.isInteger(n)) return null
  if (Array.isArray(allowed) && !allowed.includes(n)) return null
  return n
}

/**
 * The grade the wizard opens on.
 *
 * With one grade open, a learner with NO grade starts on it: one tap less on a
 * question with one answer. A learner whose stored grade has not opened starts
 * on nothing, because a pre-picked grade plus one tap on Continue would change
 * the grade on a child's account without them choosing it.
 */
export function initialSetupGrade(storedGrade, openGrades = []) {
  const open = normalizeGrade(storedGrade, openGrades)
  if (open !== null) return open
  const blank = String(storedGrade ?? '').trim() === ''
  return blank && openGrades.length === 1 ? openGrades[0] : null
}

/**
 * Does this learner still need to be set up?
 *
 * KEYED ON THE GRADE, NOT ON A "SETUP COMPLETED" FLAG, and that is the whole
 * design. Every learner who signed up before this wizard existed has a grade
 * (it was a required field) and no completion flag — so a flag-based test
 * would march the entire existing learner base back through onboarding on the
 * day it shipped. The grade is also the one answer the learner side genuinely
 * cannot run without: it decides the subject list, the topic catalogue, the
 * daily exam and the timetable.
 *
 * The consequence, stated rather than hidden: a learner who abandons the
 * wizard has no grade and meets it again next visit. That is the intended
 * behaviour — "finish setting up" — not a trap, because the wizard's first
 * step is the thing that clears it.
 */
export function needsSetup(profile, allowed) {
  if (!profile || typeof profile !== 'object') return false
  return normalizeGrade(profile.grade, allowed) === null
}

/**
 * Does saving this grade lead into the first quiz?
 *
 * Only for a learner who had no open grade before: one who has just joined, or
 * one whose grade was waiting to open. Someone who is already learning and only
 * looks in here goes back Home. Asked of the profile as it was when the screen
 * opened, because saving changes it.
 */
export function startsWithFirstQuiz(profile, openGrades) {
  return Boolean(profile) && normalizeGrade(profile.grade, openGrades) === null
}

/**
 * The profile patch the screen writes.
 *
 * `learnerSubjects` and `school` are left out, not blanked: a learner who comes
 * back to change their grade keeps what they chose in Settings, and
 * `resolveSetupSubjects` reads a missing list as every subject and drops one the
 * new grade does not sit.
 */
export function buildSetupPatch({ grade } = {}) {
  return { grade: String(grade), learnerSetup: { version: 1 } }
}

// How the subjects picked in Settings are read back. It lives in
// shared/ because Home, Notes and Settings read it too.
export { resolveSetupSubjects } from '../../../shared/utils/learnerSubjects.js'

/* ─────────────────────────────────────────────────────────────────
 * Staged grade rollout
 * ───────────────────────────────────────────────────────────────── */

/** The three things that can be true of a learner's grade. */
export const GRADE_ACCESS = Object.freeze({
  /** The grade is open — the learner side serves it today. */
  OK: 'ok',
  /** A real catalogue grade that has not opened yet. Waitlist screen. */
  WAITLIST: 'waitlist',
  /** No grade, or nothing the catalogue recognises. The setup wizard's job. */
  UNKNOWN: 'unknown',
})

/**
 * May this learner use the learner app?
 *
 * Three-way rather than two, and the third value is the whole point. Narrowing
 * the wizard's grade list on its own would make an existing Grade 5 learner
 * fail `needsSetup` and get marched back through onboarding, where the only
 * button on offer relabels them Grade 7. That is a silent data change to a
 * child's profile, made by a rollout decision they never saw — so a grade that
 * exists but has not opened is its own answer, and it keeps the stored grade.
 *
 * UNKNOWN is returned rather than WAITLIST for a missing grade because the two
 * want opposite screens: a learner with no grade needs the wizard, and showing
 * them "your grade is coming soon" would be both false and a dead end. It is
 * also what keeps admins and parents — who legitimately have no grade of their
 * own — out of the waitlist when they open a learner screen.
 *
 * Pure: the caller passes both catalogues, for the same reason
 * `normalizeGrade` takes `allowed` — which grades are live is config, and this
 * is a rule.
 *
 * @param {object|null} profile      the learner's user profile
 * @param {number[]} liveGrades      grades open to learners today
 * @param {number[]} catalogueGrades every grade the product knows about
 */
export function resolveLearnerGradeAccess(profile, liveGrades, catalogueGrades) {
  if (!profile || typeof profile !== 'object') return GRADE_ACCESS.UNKNOWN
  if (normalizeGrade(profile.grade, liveGrades) !== null) return GRADE_ACCESS.OK
  if (normalizeGrade(profile.grade, catalogueGrades) !== null) return GRADE_ACCESS.WAITLIST
  return GRADE_ACCESS.UNKNOWN
}
