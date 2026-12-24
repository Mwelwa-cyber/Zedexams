/**
 * High priority report alerts — which new contactMessages need an email to the
 * admins as well as the bell, and what that email says.
 *
 * "High priority" is decided by the SAME rule Echo uses when it later puts the
 * "High priority" label on the card in /admin/reports (agents/runners/echo.js
 * classifyItem: bugs, billing, and anything that reads urgent or upset). Using
 * Echo's rule here, at the moment the message is written, means the admin
 * hears about it straight away rather than after Echo's next 2-hourly sweep,
 * and the alert and the label can never disagree. Child safety reports are
 * always alerted: they are the most urgent kind there is. What counts as one is
 * learnerSafety/learnerSafetyCore.isChildSafetyReport, words included.
 *
 * Pure and dependency-free: unit-tests under plain `node`.
 */

const {classifyItem} = require("../agents/runners/echo");
const {isChildSafetyReport} = require("../learnerSafety/learnerSafetyCore");

const REPORTS_URL = "https://zedexams.com/admin/reports";

/** True when a new contact message should email the admins. Pure. */
function isHighPriorityReport(data) {
  if (!data || typeof data !== "object") return false;
  if (isChildSafetyReport(data)) return true;
  return classifyItem({collection: "contactMessages", data}).priority === "high";
}

/**
 * The {title, lines} handed to sendOpsAlert for one high priority report.
 * Pure. The reporter's own words are included so the admin can judge it from
 * the email alone; the link opens the inbox where the reply is sent from.
 */
function buildHighPriorityReportAlert({messageId, data}) {
  const d = data || {};
  const safety = isChildSafetyReport(d);
  const who = String(d.name || d.email || "Someone").slice(0, 100);
  const title = safety ?
    `Child safety report from ${who}` :
    `High priority report from ${who}`;
  const contact = [d.email, d.phone].filter(Boolean).map(String).join(" · ");
  const lines = [
    `From: ${who}${d.role ? ` (${d.role})` : ""}`,
    contact ? `Contact: ${contact}` : null,
    d.source ? `Sent from: ${d.source}` : null,
    d.autoReply === "sent" ? "The automatic reply with Childline 116 was sent." : null,
    d.autoReply === "failed" ? "The automatic reply with Childline 116 did NOT go out. Please contact them now." : null,
    "",
    "Message:",
    String(d.message || "").slice(0, 2000),
    "",
    `Open the Reports inbox to reply: ${REPORTS_URL}`,
    messageId ? `Report id: ${messageId}` : null,
  ].filter((l) => l !== null);
  return {title, lines, severity: safety ? "critical" : "warning"};
}

module.exports = {
  REPORTS_URL,
  isChildSafetyReport,
  isHighPriorityReport,
  buildHighPriorityReportAlert,
};
