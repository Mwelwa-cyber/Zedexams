/**
 * functions/demoTrialResultCore.js
 *
 * The one place a bulkGrantDemoTrials result row is built. A row may carry a
 * password ONLY when this run actually set it — i.e. the Auth account was
 * created just now with it. Before this existed every row echoed the
 * generated password, including:
 *  - "reused" rows: an existing demo account whose password createUser
 *    never touched, so the credentials CSV handed out a password that did
 *    not open the account;
 *  - "error" rows: no account was created or updated at all.
 * Pure, so it tests under plain node.
 */

/**
 * @param {{name: string, email: string, password: string}} row
 * @param {{status: "created"|"reused"|"error", uid?: string, error?: string}} outcome
 */
function buildDemoTrialResultRow(row, {status, uid = "", error} = {}) {
  const out = {
    name: row.name,
    email: row.email,
    uid: status === "error" ? "" : String(uid || ""),
    password: status === "created" ? row.password : "",
    status,
  };
  if (status === "reused") out.note = "Existing account — password unchanged.";
  if (status === "error") out.error = error || "Unknown error";
  return out;
}

module.exports = {buildDemoTrialResultRow};
