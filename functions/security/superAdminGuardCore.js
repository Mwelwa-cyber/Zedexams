/**
 * Pure decision: may this admin perform a user-management action that touches
 * the superAdmin tier?
 *
 * superAdmin is a real tier above admin — it alone can reset another admin's
 * MFA (resetAdminMfa) and read the security audit log (firestore.rules
 * isSuperAdmin()). adminSetUserRole accepted "superAdmin" as a target role and
 * adminSetUserStatus would act on a superAdmin target for ANY MFA'd admin, so
 * a plain admin could mint a superAdmin on a second account they control, or
 * demote/suspend the owner's. The admin screen never offered either; the
 * callables are what has to refuse them.
 *
 * Rule: granting superAdmin, or changing the role or status of an account
 * that is currently superAdmin, requires the caller to be superAdmin.
 */

const SUPER_ADMIN_MESSAGE = "Only a super admin can change super-admin access.";

/**
 * @param {{actorIsSuperAdmin: boolean, targetRole?: string, newRole?: string}} args
 * @returns {boolean} true when the action must be refused.
 */
function refusesSuperAdminChange({actorIsSuperAdmin, targetRole, newRole} = {}) {
  if (actorIsSuperAdmin === true) return false;
  return targetRole === "superAdmin" || newRole === "superAdmin";
}

const MINOR_ADMIN_MESSAGE = "This account is marked under 18, so it cannot be an admin.";

/**
 * An admin sees every learner's details, so an account the age screen marked
 * as a child's must never become one. Only an explicit `isMinor: true` refuses:
 * a teacher's account carries no such field.
 *
 * @param {{isMinor?: *, newRole?: string}} args
 * @returns {boolean} true when the role change must be refused.
 */
function refusesMinorAdmin({isMinor, newRole} = {}) {
  return isMinor === true && (newRole === "admin" || newRole === "superAdmin");
}

module.exports = {
  refusesSuperAdminChange, SUPER_ADMIN_MESSAGE, refusesMinorAdmin, MINOR_ADMIN_MESSAGE,
};
