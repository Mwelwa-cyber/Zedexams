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

module.exports = {refusesSuperAdminChange, SUPER_ADMIN_MESSAGE};
