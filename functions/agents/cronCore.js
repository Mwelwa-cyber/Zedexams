/**
 * Pure decision logic behind the scheduled agent crons (functions/agents/cron.js):
 * rollup payload shaping, per-agent status/notability decisions and
 * Echo's draft-reply prompt.
 *
 * Constraints: no firebase-admin / firebase-functions / network imports, so it
 * runs under plain `node`. Server timestamps are opaque values injected by the
 * caller (`createdAt`); cron.js owns all Firestore, model, email and
 * scheduler I/O.
 */

/**
 * Canonical error-message truncation for rollup/report fields. `max` is
 * explicit because different fields carry different caps (500 for rollup
 * errors, 300 for notify/suggestion errors).
 */
function truncateErrorMessage(err, max) {
  return String(err && err.message || err).slice(0, max);
}

/**
 * The agentJobs doc a cron writes when its runner threw. `createdAt` is the
 * caller's server-timestamp sentinel; `status` defaults to "failed".
 */
function buildFailureJob({agentId, department, runType, err, createdAt, runMs, status = "failed"}) {
  return {
    agentId,
    department,
    status,
    input: {runType},
    error: truncateErrorMessage(err, 500),
    createdBy: "system",
    createdAt,
    runMs,
  };
}

function buildVigilRollup({report, runMs}) {
  return {
    agentId: "vigil",
    department: "qaEng",
    status: report.ok ? "done" : "awaiting_approval",
    input: {runType: "hourly-monitor"},
    output: {vigil: report},
    createdBy: "system",
    runMs,
  };
}

function buildTillRollup({summary, runMs}) {
  // Surface notable runs (recovered money or errors needing a human) at the
  // top of the dashboard; quiet "nothing to do" runs are just logged.
  const mismatches = summary.amountMismatches || [];
  const notable = summary.recovered.length > 0 || summary.errors.length > 0 ||
    mismatches.length > 0;
  return {
    agentId: "till",
    department: "revenue",
    status: notable ? "awaiting_approval" : "done",
    input: {runType: "hourly-reconcile"},
    output: {till: summary},
    createdBy: "system",
    runMs,
  };
}

/** The ops alert for payments Till found paid but short, or null when there are none. */
function tillMismatchAlert(summary) {
  const mismatches = (summary && summary.amountMismatches) || [];
  if (!mismatches.length) return null;
  return {
    title: "Lenco payment amount mismatch — activation blocked",
    severity: "critical",
    lines: [
      ...mismatches.map((m) => `Payment: ${m.paymentId} · User: ${m.userId || "(unknown)"} · ` +
        `Reason: ${m.reason || "amount mismatch"}` +
        (m.charged != null || m.collected != null
          ? ` · charged ${m.charged ?? "?"}, collected ${m.collected ?? "?"}` : "")),
      "Found by the pending-payment check. The buyer was NOT granted access. Verify the " +
        "collection in Lenco and resolve the payment manually.",
    ],
  };
}

function buildEchoRollup({summary, runMs}) {
  // Anything triaged (or errored) is something a human should glance at and
  // send; a quiet run with no new messages is just logged.
  const notable = summary.processed > 0 || summary.errors.length > 0;
  return {
    agentId: "echo",
    department: "support",
    status: notable ? "awaiting_approval" : "done",
    input: {runType: "support-triage"},
    output: {echo: summary},
    createdBy: "system",
    runMs,
  };
}

function buildMarshalRollup({report, runMs}) {
  return {
    agentId: "marshal",
    department: "qaEng",
    status: report.healthy ? "done" : "awaiting_approval",
    input: {runType: "hourly-supervisor"},
    output: {marshal: report},
    createdBy: "system",
    runMs,
  };
}

const ECHO_DRAFT_SYSTEM_PROMPT =
  "You are a warm, concise support agent for ZedExams, a CBC learning " +
  "platform for Zambian learners, teachers and parents. Draft a reply " +
  "(under 110 words) to the message below. Be specific to what they said, " +
  "acknowledge their point, never promise refunds or timelines you can't " +
  "be sure of, and sign off as 'The ZedExams Team'. Plain text only — no " +
  "subject line, no preamble.";

// The user turn for Echo's drafted reply; the message body is capped so a
// pasted essay can't blow the token budget.
function buildEchoDraftUserContent({kind, item}) {
  const data = item.data || {};
  const who = data.name ? `Name: ${data.name}\n` : "";
  return `${who}Category: ${kind}\nMessage:\n${String(data.message || "").slice(0, 1200)}`;
}

module.exports = {
  truncateErrorMessage,
  buildFailureJob,
  buildVigilRollup,
  buildTillRollup,
  tillMismatchAlert,
  buildEchoRollup,
  buildMarshalRollup,
  ECHO_DRAFT_SYSTEM_PROMPT,
  buildEchoDraftUserContent,
};
