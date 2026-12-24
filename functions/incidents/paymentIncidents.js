"use strict";

/**
 * Payment problem spotting — the Firestore + alert I/O around
 * ./paymentIncidentCore.js.
 *
 * Two entry points (their builders + options live in functions/index.js):
 *   • paymentIncidentWatch  onSchedule, every 15 minutes. Reads the payments
 *                           started in the last two hours. When failures that
 *                           look like OUR problem (not the payer's) add up —
 *                           see paymentIncidentCore.decideOpening — it opens
 *                           ONE problem in `opsIncidents`, records who it hit
 *                           (`opsIncidents/{id}/affected/{uid}`) and alerts
 *                           the ops address once (sendOpsAlert: email, the
 *                           optional webhook, and the admins' bell). While
 *                           that problem is open, later failures join it, and
 *                           no second alert or second problem is raised.
 *   • manageOpsIncidents    onCall, admin + MFA. "markFixed" closes the
 *                           problem and has Posta draft one "sorry, it is fixed
 *                           now" email per person into /admin/email-drafts,
 *                           where each waits for Approve (Auto never sends
 *                           them: emailAgentCore.NEVER_AUTO_KINDS). Someone who
 *                           has paid successfully since is left out.
 *                           "dismiss" closes it as not a real problem, with no
 *                           emails. "redraft" re-runs the drafting for a fixed
 *                           problem (after a crash part-way); draft ids are
 *                           incident_{incidentId}_{uid}, so nobody gets two.
 *
 * Between runs: opsMonitorState/paymentIncidents holds the open problem's id
 * and `ignoreBeforeMs`, the moment the last problem was closed — failures from
 * before it are never counted again, so closing a problem cannot reopen it
 * from the same failures.
 *
 * Kill switch: agentControl/paymentIncidentWatch.paused === true stops the
 * watch (the same admin-writable control doc every agent uses).
 */

const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");

const core = require("./paymentIncidentCore");

const INCIDENTS = "opsIncidents";
const AFFECTED = "affected";
const STATE_DOC = ["opsMonitorState", "paymentIncidents"];
const CONTROL_DOC = ["agentControl", "paymentIncidentWatch"];
const PAGE_LINK = "https://zedexams.com/admin/payment-problems";

function clamp(err) {
  return String((err && err.message) || err || "").slice(0, 300);
}

async function readDoc(db, [col, id]) {
  const snap = await db.collection(col).doc(id).get();
  return snap.exists ? (snap.data() || {}) : {};
}

async function readRecentPayments(db, nowMs) {
  const snap = await db.collection("payments")
      .where("createdAt", ">=", Timestamp.fromMillis(nowMs - core.LOOKBACK_MS))
      .limit(core.SCAN_LIMIT)
      .get();
  return snap.docs.map((d) => ({id: d.id, data: d.data() || {}}));
}

/**
 * Record failures on a problem: one row per person, merged with what is
 * already there, then the problem's counters. Returns how many failures
 * and people were new.
 */
async function attachFailures(db, incidentId, failures) {
  if (!failures.length) return {newFailures: 0, newPeople: 0};
  const incRef = db.collection(INCIDENTS).doc(incidentId);
  const grouped = core.groupByPerson(failures);
  const refs = [...grouped.keys()].map((uid) => incRef.collection(AFFECTED).doc(uid));
  const existing = new Map();
  for (const s of await db.getAll(...refs)) if (s.exists) existing.set(s.id, s.data() || {});

  let newFailures = 0;
  let newPeople = 0;
  const batch = db.batch();
  for (const [uid, g] of grouped) {
    const prev = existing.get(uid);
    if (!prev && existing.size + newPeople >= core.MAX_AFFECTED) continue;
    const prevIds = Array.isArray(prev && prev.paymentIds) ? prev.paymentIds : [];
    const added = g.paymentIds.filter((id) => !prevIds.includes(id));
    if (!added.length) continue;
    newFailures += added.length;
    if (!prev) newPeople += 1;
    const prevFirst = core.toMillis(prev && prev.firstFailedAt);
    const prevLast = core.toMillis(prev && prev.lastFailedAt);
    const lastIsNew = prevLast === null || g.lastFailedAtMs >= prevLast;
    batch.set(incRef.collection(AFFECTED).doc(uid), {
      uid,
      paymentIds: [...prevIds, ...added].slice(-50),
      firstFailedAt: Timestamp.fromMillis(prevFirst === null ? g.firstFailedAtMs : Math.min(prevFirst, g.firstFailedAtMs)),
      lastFailedAt: Timestamp.fromMillis(lastIsNew ? g.lastFailedAtMs : prevLast),
      reason: lastIsNew ? g.reason : (prev.reason || g.reason),
      planName: lastIsNew ? (g.planName || (prev && prev.planName) || "") : (prev.planName || g.planName || ""),
      // "system" once any of their failures looked like ours.
      cause: (prev && prev.cause === "system") || g.cause === "system" ? "system" : "unclear",
      updatedAt: FieldValue.serverTimestamp(),
    }, {merge: true});
  }
  if (newFailures) {
    batch.set(incRef, {
      failureCount: FieldValue.increment(newFailures),
      affectedCount: FieldValue.increment(newPeople),
      lastSeenAt: FieldValue.serverTimestamp(),
    }, {merge: true});
    await batch.commit();
  }
  return {newFailures, newPeople};
}

function alertLines({decision, incidentId, nowMs}) {
  const reasons = core.topReasons(decision.failures);
  return [
    decision.rule === "nothing-went-through" ?
      `In the last two hours, ${decision.failures.length} payments from ${decision.people} people failed, and none went through.` :
      `In the last two hours, ${decision.failures.length} payments from ${decision.people} people failed for reasons that look like a problem on our side or the payment company's, not the payers'.`,
    "",
    "Most common reasons:",
    ...reasons.map((r) => `  - ${r.reason} (${r.count})`),
    "",
    `Problem: ${incidentId}, opened ${new Date(nowMs).toISOString()}.`,
    "Later failures join this problem; you will not get another alert for it.",
    "",
    "Once payments work again, open the page below and press \"It's fixed\".",
    "ZedExams will then draft a \"sorry, it is fixed now\" email for each person,",
    "and each one waits in Email drafts for your Approve.",
    PAGE_LINK,
  ];
}

/**
 * One run of the watch.
 *
 * @param {object} [deps]
 * @param {FirebaseFirestore.Firestore} [deps.db]
 * @param {number} [deps.nowMs]
 * @param {Function} [deps.alert] ({title, lines, severity}) => Promise
 * @return {Promise<object>} what the run did
 */
async function runPaymentIncidentWatch(deps = {}) {
  const db = deps.db || getFirestore();
  const nowMs = deps.nowMs ?? Date.now();
  const alert = deps.alert || defaultAlert;

  const control = await readDoc(db, CONTROL_DOC);
  if (control.paused === true) return {ran: false, reason: "paused"};

  const stateRef = db.collection(STATE_DOC[0]).doc(STATE_DOC[1]);
  const state = await readDoc(db, STATE_DOC);
  const sorted = core.sortPayments(await readRecentPayments(db, nowMs), {
    nowMs, ignoreBeforeMs: Number(state.ignoreBeforeMs) || 0,
  });
  const summary = {
    ran: true,
    systemFailures: sorted.systemFailures.length,
    unclearFailures: sorted.userFailures.length,
    paid: sorted.paid,
    opened: null,
    attachedTo: null,
    newFailures: 0,
  };

  // A problem is open: new failures join it. No new alert.
  let openId = typeof state.openIncidentId === "string" ? state.openIncidentId : "";
  if (openId) {
    const inc = await db.collection(INCIDENTS).doc(openId).get();
    if (!inc.exists || (inc.data() || {}).status !== "open") openId = "";
  }
  if (openId) {
    const r = await attachFailures(db, openId, core.failuresToAttach(sorted));
    summary.attachedTo = openId;
    summary.newFailures = r.newFailures;
  } else {
    const decision = core.decideOpening(sorted);
    if (decision.open) {
      const id = core.incidentIdFor(nowMs);
      const reasons = core.topReasons(decision.failures);
      await db.collection(INCIDENTS).doc(id).set({
        kind: "payments",
        status: "open",
        rule: decision.rule,
        openedAt: Timestamp.fromMillis(nowMs),
        lastSeenAt: Timestamp.fromMillis(nowMs),
        failureCount: 0,
        affectedCount: 0,
        topReasons: reasons,
        createdBy: "paymentIncidentWatch",
      }, {merge: true});
      const r = await attachFailures(db, id, decision.failures);
      await stateRef.set({openIncidentId: id, openedAt: Timestamp.fromMillis(nowMs)}, {merge: true});
      summary.opened = id;
      summary.newFailures = r.newFailures;
      try {
        await alert({
          title: "Payments are failing for several people",
          severity: "critical",
          lines: alertLines({decision, incidentId: id, nowMs}),
        });
      } catch (err) {
        console.error("[paymentIncidentWatch] alert failed", clamp(err));
      }
    }
  }

  await stateRef.set({
    lastRunAt: FieldValue.serverTimestamp(),
    lastRunSummary: JSON.parse(JSON.stringify(summary)),
  }, {merge: true});
  return summary;
}

async function defaultAlert({title, lines, severity}) {
  const {sendOpsAlert} = require("../opsAlert");
  return sendOpsAlert({
    title,
    lines,
    severity,
    smtpUser: process.env.EMAIL_SMTP_USER,
    smtpPassword: process.env.EMAIL_SMTP_PASSWORD,
    opsAlertEmails: process.env.OPS_ALERT_EMAILS,
    adminEmails: process.env.ADMIN_EMAILS,
    webhookUrl: process.env.OPS_ALERT_WEBHOOK_URL,
  });
}

// ── Closing a problem ──────────────────────────────────────────────────────

/** uid -> createdAt ms of their newest successful payment (only for these uids). */
async function lastPaidAt(db, uids) {
  const out = new Map();
  for (const uid of uids) {
    try {
      const snap = await db.collection("payments")
          .where("userId", "==", uid)
          .orderBy("createdAt", "desc")
          .limit(10)
          .get();
      for (const d of snap.docs) {
        const p = d.data() || {};
        // Free access an admin gave (a record of K0) is not a payment.
        const gift = p.provider === "manual_grant" && !Number(p.amountZMW);
        if (!gift && (p.status === "successful" || p.status === "confirmed")) {
          const ms = core.toMillis(p.createdAt);
          if (ms !== null) out.set(uid, Math.max(out.get(uid) || 0, ms));
        }
      }
    } catch (err) {
      // Unknown means "has not paid since": they get a draft, which waits for Approve.
      console.warn("[paymentIncidents] paid-since read failed", uid, clamp(err));
    }
  }
  return out;
}

async function readAffected(db, incidentId) {
  const snap = await db.collection(INCIDENTS).doc(incidentId).collection(AFFECTED)
      .limit(core.MAX_AFFECTED).get();
  return snap.docs.map((d) => ({uid: d.id, ...(d.data() || {})}));
}

/**
 * Have Posta draft the "sorry, it is fixed now" emails for a fixed problem.
 * Safe to run again: each person's draft id is fixed, and their row records
 * what happened.
 */
async function draftForIncident({db, incidentId, actorUid, draftEmails}) {
  const affected = await readAffected(db, incidentId);
  const paid = await lastPaidAt(db, affected.map((a) => a.uid));
  const {toEmail, paidSince} = core.whoToEmail(affected, paid);
  const byUid = new Map(affected.map((a) => [a.uid, a]));
  const people = toEmail.map((p) => ({
    ...p,
    reason: (byUid.get(p.uid) || {}).reason || "",
    cause: (byUid.get(p.uid) || {}).cause || "system",
  }));
  const draft = draftEmails || require("../emailAgent").draftIncidentEmails;
  const results = await draft({db, incidentId, people, createdBy: actorUid});

  const counts = {drafted: 0, alreadyDrafted: 0, skipped: 0, failed: 0, paidSince: paidSince.length};
  const incRef = db.collection(INCIDENTS).doc(incidentId);
  const batch = db.batch();
  for (const uid of paidSince) {
    batch.set(incRef.collection(AFFECTED).doc(uid), {email: {status: "paid-since"}}, {merge: true});
  }
  for (const [uid, r] of Object.entries(results)) {
    if (r.status === "drafted") counts.drafted += 1;
    else if (r.status === "already-drafted") counts.alreadyDrafted += 1;
    else if (r.status === "skipped") counts.skipped += 1;
    else counts.failed += 1;
    batch.set(incRef.collection(AFFECTED).doc(uid), {
      email: {status: r.status, ...(r.reason ? {reason: String(r.reason).slice(0, 120)} : {}),
        ...(r.id ? {draftId: r.id} : {})},
    }, {merge: true});
  }
  batch.set(incRef, {emailSummary: counts, draftedAt: FieldValue.serverTimestamp()}, {merge: true});
  await batch.commit();
  return counts;
}

/**
 * Close a problem as fixed or not-a-real-problem. Only an open one, and only
 * once: the status move happens in a transaction before any drafting.
 */
async function closeIncident({db, id, action, actorUid, nowMs = Date.now(), draftEmails}) {
  const ref = db.collection(INCIDENTS).doc(id);
  const stateRef = db.collection(STATE_DOC[0]).doc(STATE_DOC[1]);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = await tx.get(stateRef);
    const decision = core.canClose(snap.exists ? snap.data() : null, action);
    if (!decision.ok) {
      const e = new Error(decision.reason);
      e.reason = decision.reason;
      throw e;
    }
    tx.update(ref, {
      status: action,
      closedAt: Timestamp.fromMillis(nowMs),
      closedBy: actorUid,
    });
    const s = state.exists ? (state.data() || {}) : {};
    tx.set(stateRef, {
      ...(s.openIncidentId === id ? {openIncidentId: null} : {}),
      ignoreBeforeMs: Math.max(Number(s.ignoreBeforeMs) || 0, nowMs),
    }, {merge: true});
  });
  if (action !== "fixed") return {status: action};
  const emails = await draftForIncident({db, incidentId: id, actorUid, draftEmails});
  return {status: action, emails};
}

// ── manageOpsIncidents (handler; the onCall builder is in index.js) ────────

const REASON_MESSAGES = {
  "not-found": "That problem no longer exists.",
  "bad-action": "Unknown action.",
  "not-fixed": "Only a problem marked fixed can have its emails drafted again.",
};

function reasonMessage(reason) {
  if (REASON_MESSAGES[reason]) return REASON_MESSAGES[reason];
  if (String(reason).startsWith("already-")) return `This problem is already ${String(reason).slice(8)}.`;
  return String(reason || "Could not do that.");
}

function cleanId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id || id.length > 100 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new HttpsError("invalid-argument", "A problem id is required.");
  }
  return id;
}

async function manageOpsIncidents(request, deps = {}) {
  const requireAdmin = deps.requireAdminMfa || require("../security/requireAdminMfa").requireAdminMfa;
  const actor = await requireAdmin(request);
  const db = deps.db || getFirestore();
  const data = request.data || {};
  const id = cleanId(data.id);

  if (data.op === "markFixed" || data.op === "dismiss") {
    try {
      return await closeIncident({db, id, action: data.op === "markFixed" ? "fixed" : "dismissed",
        actorUid: actor.uid, draftEmails: deps.draftEmails});
    } catch (err) {
      if (err && err.reason) throw new HttpsError("failed-precondition", reasonMessage(err.reason));
      throw err;
    }
  }

  if (data.op === "redraft") {
    const snap = await db.collection(INCIDENTS).doc(id).get();
    if (!snap.exists) throw new HttpsError("not-found", reasonMessage("not-found"));
    if ((snap.data() || {}).status !== "fixed") throw new HttpsError("failed-precondition", reasonMessage("not-fixed"));
    const emails = await draftForIncident({db, incidentId: id, actorUid: actor.uid, draftEmails: deps.draftEmails});
    return {status: "fixed", emails};
  }

  throw new HttpsError("invalid-argument", "Unknown operation.");
}

module.exports = {
  runPaymentIncidentWatch,
  manageOpsIncidents,
  // Exposed for tests.
  _internal: {attachFailures, closeIncident, draftForIncident, lastPaidAt, alertLines},
};
