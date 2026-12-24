/**
 * Pure decision: may this admin perform a user-management action that gives
 * or takes away admin access?
 *
 * superAdmin is a real tier above admin — it alone can reset another admin's
 * MFA (resetAdminMfa) and read the security audit log (firestore.rules
 * isSuperAdmin()). adminSetUserRole accepted "superAdmin" as a target role and
 * adminSetUserStatus would act on a superAdmin target for ANY MFA'd admin, so
 * a plain admin could mint a superAdmin on a second account they control, or
 * demote/suspend the owner's. The admin screen never offered either; the
 * callables are what has to refuse them.
 *
 * Rule (the owner's, 2026-12): giving admin or superAdmin, or changing the
 * role or status of an account that is either, requires the caller to be
 * superAdmin. Suspending, deleting or restoring an admin counts, because it
 * takes away or gives back admin access. firestore.rules holds the same rule
 * for a direct write (users/{uid} update and delete).
 */

const ADMIN_TIER = new Set(["admin", "superAdmin"]);

const SUPER_ADMIN_MESSAGE = "Only a super admin can give or take away the admin role.";
const ADMIN_STATUS_MESSAGE = "Only a super admin can suspend, delete or restore an admin's account.";

/**
 * @param {{actorIsSuperAdmin: boolean, targetRole?: string, newRole?: string}} args
 * @returns {boolean} true when the action must be refused.
 */
function refusesSuperAdminChange({actorIsSuperAdmin, targetRole, newRole} = {}) {
  if (actorIsSuperAdmin === true) return false;
  return ADMIN_TIER.has(targetRole) || ADMIN_TIER.has(newRole);
}

/** The refusal in words: a status change carries no new role. */
function superAdminMessage(newRole) {
  return newRole === undefined ? ADMIN_STATUS_MESSAGE : SUPER_ADMIN_MESSAGE;
}

const MINOR_ADMIN_MESSAGE = "This account is marked under 18, so it cannot be an admin.";
const UNKNOWN_AGE_ADMIN_MESSAGE =
  "This is a learner's account and we do not know their age. If they are a grown-up, make them a teacher first.";

/**
 * Why an account may not become an admin's, or null when it may. An admin sees
 * every learner's details, so a child's account must never become one. A
 * teacher's account carries no `isMinor`, so for everybody else only an explicit
 * `true` refuses; a learner is taken for a child until the age screen said not.
 *
 * @param {{isMinor?: *, role?: string, newRole?: string}} args `role` is the
 *   account's present one; an account with none is a learner's.
 * @returns {string|null} the refusal in words.
 */
function minorAdminRefusal({isMinor, role, newRole} = {}) {
  if (!ADMIN_TIER.has(newRole)) return null;
  if (isMinor === true) return MINOR_ADMIN_MESSAGE;
  const learner = !role || role === "learner" || role === "student";
  return learner && isMinor !== false ? UNKNOWN_AGE_ADMIN_MESSAGE : null;
}

const ADMIN_DELETION_MESSAGE = "Admin accounts are removed by a super admin.";

/**
 * Is this an admin's account? One tap in its own settings must not remove it
 * (it could leave ZedExams with nobody to run it), so every way to ask for
 * your own deletion asks this. Pass the stored role AND the one in the sign-in
 * token: a token minted before a role change cannot answer for the account.
 */
function isAdminAccount(...roles) {
  return roles.some((role) => ADMIN_TIER.has(role));
}

module.exports = {
  refusesSuperAdminChange, superAdminMessage, SUPER_ADMIN_MESSAGE, ADMIN_STATUS_MESSAGE,
  minorAdminRefusal, MINOR_ADMIN_MESSAGE, UNKNOWN_AGE_ADMIN_MESSAGE,
  isAdminAccount, ADMIN_DELETION_MESSAGE,
};
