"use strict";

/**
 * Deletes a learner account 30 days after a guardian said no to it.
 *
 * The page the guardian sees promises this ("If nobody resolves this within
 * 30 days, the account and all of its data are deleted permanently"), and the
 * decline stores the date as `users/{uid}.scheduledDeletionAt`
 * (guardianConsent/consentRecord.js). This runs daily beside the 30-day
 * executor (index.js, runDeletionExecutionSweep) and uses the same purge.
 *
 * Three rules, because a deletion cannot be undone:
 *   - NOTHING IS DELETED WITHOUT A WARNING THAT WAS DELIVERED. The team is told
 *     WARN_BEFORE_MS ahead, and the warning is stamped only once it got out. A
 *     date already past (declines made before this existed) is warned about
 *     first and deleted days later, never on the first run.
 *   - THE ACCOUNT IS READ AGAIN just before the purge. "Restore account" in
 *     /admin/users clears the decline.
 *   - Anything unclear is asked about, never deleted. An approval given after a
 *     decline used to leave the decline's other fields behind, so a granted
 *     account is left alone. A new request used to overwrite the "denied", and
 *     restoring used to leave the fields too, so an account an admin suspended
 *     or soft-deleted AFTER the decline may have been restored in between.
 *
 * Every dependency is injected (see deletionSweepCore.js for why).
 */

const {GUARDIAN_SUSPENDER, isGuardianSuspension} = require("../guardianConsent/consentRecord");
const {toMillis, MS_PER_DAY} = require("./deletionRequestCore");

const WARN_BEFORE_MS = 5 * MS_PER_DAY;
/** Less than WARN_BEFORE_MS, so a daily run a little early still counts. */
const MIN_NOTICE_MS = 4 * MS_PER_DAY;
/** A purge takes about 25 seconds and the job has 9 minutes. */
const MAX_DELETIONS_PER_RUN = 10;
const PAGE_SIZE = 200;

/** Did an admin change this account's status after the guardian's decision? */
function changedByAdminSince(user) {
  // No status: declined before a decline wrote one, and no admin has set one.
  if (!user.status) return false;
  if (user.status === "suspended" && user.suspendedBy === GUARDIAN_SUSPENDER) return false;
  const changedAt = toMillis(user.status === "deleted" ? user.deletedAt : user.suspendedAt);
  const decidedAt = toMillis(user.guardian?.decidedAt);
  return !changedAt || !decidedAt || changedAt > decidedAt;
}

/** Why a person has to decide about this account, or null. */
function needsDecision(user) {
  if (user.guardian?.consentStatus !== "denied") return "the guardian was asked again after saying no";
  if (changedByAdminSince(user)) return "an admin changed the account after the guardian said no";
  return null;
}

/** @return {"none"|"wait"|"warn"|"delete"} what to do with this account now. */
function declineAction({user, now}) {
  if (!user || user.role !== "learner") return "none";
  // `status: "active"` is written only by an admin restoring the account.
  if (user.guardian?.consentStatus === "granted" || !isGuardianSuspension(user)) return "none";
  if (user.status === "active") return "none";
  const due = toMillis(user.scheduledDeletionAt);
  if (!due) return "none";

  // A warning counts only for the date and the outcome it announced, so a second
  // decline, or an admin's change after the warning, is told to the team again.
  const ask = !!needsDecision(user);
  const warning = user.declineDeletionWarning;
  const warnedAt = warning && warning.dueMs === due && !!warning.ask === ask ? Number(warning.atMs) || 0 : 0;
  if (!warnedAt) return now >= due - WARN_BEFORE_MS ? "warn" : "wait";
  if (ask) return "wait";
  return now >= due && now - warnedAt >= MIN_NOTICE_MS ? "delete" : "wait";
}

function warningAlert(users, now) {
  return {
    title: `Learner accounts a guardian declined are due for deletion (${users.length})`,
    severity: "warning",
    lines: [
      "To keep one, press Restore account on its page in /admin/users before its date. After that it cannot be undone.",
      ...users.map((u) => {
        const reason = needsDecision(u);
        if (reason) return `${u.id}: NOT deleted automatically, because ${reason}. Restore it, or delete it by hand.`;
        const due = Math.max(toMillis(u.scheduledDeletionAt), now + MIN_NOTICE_MS);
        const paid = toMillis(u.subscriptionExpiry);
        return `${u.id}: from ${new Date(due).toISOString().slice(0, 10)}` +
          (paid > now ? ` (has a paid plan until ${new Date(paid).toISOString().slice(0, 10)})` : "");
      }),
    ],
  };
}

/**
 * @param {object} deps
 * @param {number} deps.now  epoch ms
 * @param {(cutoffMs: number, after: *, limit: number) => Promise<object[]>} deps.listDue
 *   accounts whose scheduledDeletionAt is at or before the cutoff, oldest
 *   first, starting after the given account.
 * @param {(uid: string) => Promise<object|null>} deps.readUser
 * @param {(uid: string, warning: object) => Promise<void>} deps.saveWarning
 *   must UPDATE, never create: the account may have gone meanwhile.
 * @param {(alert: object) => Promise<object>} deps.sendAlert
 * @param {(uid: string) => Promise<object>} deps.purge  the real deletion path
 * @param {(uid: string) => Promise<void>} deps.recordDeleted  audit entry
 * @return {Promise<{warned: number, deleted: number, postponed: number, errors: object[]}>}
 */
async function runGuardianDeclineSweep(deps = {}) {
  for (const name of ["now", "listDue", "readUser", "saveWarning", "sendAlert", "purge", "recordDeleted"]) {
    if (deps[name] === undefined || deps[name] === null) throw new TypeError(`guardianDeclineCore: \`${name}\` is required`);
  }
  const {now, listDue, readUser, saveWarning, sendAlert, purge, recordDeleted} = deps;
  if (!Number.isFinite(now)) throw new TypeError("guardianDeclineCore: `now` (epoch ms) is required");

  const summary = {warned: 0, deleted: 0, postponed: 0, errors: []};
  const toWarn = [];
  const toDelete = [];
  for (let after = null; ;) {
    const page = await listDue(now + WARN_BEFORE_MS, after, PAGE_SIZE);
    for (const user of page) {
      const action = declineAction({user, now});
      if (action === "warn") toWarn.push(user);
      if (action === "delete") toDelete.push(user.id);
    }
    if (page.length < PAGE_SIZE) break;
    after = page[page.length - 1];
  }

  if (toWarn.length) {
    try {
      const sent = await sendAlert(warningAlert(toWarn, now));
      if (!sent?.delivered) throw new Error("the warning could not be delivered");
      for (const user of toWarn) {
        try {
          await saveWarning(user.id, {
            dueMs: toMillis(user.scheduledDeletionAt), atMs: now, ask: !!needsDecision(user),
          });
          summary.warned += 1;
        } catch (err) {
          summary.errors.push({uid: user.id, step: "warn", message: err?.message});
        }
      }
    } catch (err) {
      // Not stamped, so not deletable: tomorrow's run warns again.
      summary.errors.push({step: "warn", message: err?.message});
    }
  }

  summary.postponed = Math.max(0, toDelete.length - MAX_DELETIONS_PER_RUN);
  for (const uid of toDelete.slice(0, MAX_DELETIONS_PER_RUN)) {
    try {
      if (declineAction({user: await readUser(uid), now}) !== "delete") continue;
      let unfinished = null;
      try {
        await purge(uid);
      } catch (err) {
        // Past the point of no return the account IS gone: accountPurgeSweep
        // finishes the rest, and this is still the place that audits it.
        if (!err?.details?.irreversible) throw err;
        unfinished = err;
      }
      summary.deleted += 1;
      await recordDeleted(uid);
      if (unfinished) throw unfinished;
    } catch (err) {
      summary.errors.push({uid, step: "delete", message: err?.message});
    }
  }
  return summary;
}

module.exports = {
  WARN_BEFORE_MS, MIN_NOTICE_MS, MAX_DELETIONS_PER_RUN, PAGE_SIZE,
  declineAction, warningAlert, runGuardianDeclineSweep,
};
