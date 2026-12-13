"use strict";

/**
 * Posta — the email agent (welcome + reminder emails, admin-approved).
 *
 * Three functions, all us-central1 (their builders + options live in
 * functions/index.js; the bodies live here):
 *   • emailAgentDailyDraft   onSchedule, daily 08:00 Africa/Lusaka. Drafts
 *                            welcome / reminder emails into `emailDrafts`.
 *   • manageEmailDrafts      onCall, admin + MFA only. Approve (optionally
 *                            edited), reject, approve several, send a test
 *                            copy to the admin's own address, draft now.
 *   • apiEmailUnsubscribe    onRequest behind /api/email/unsubscribe. The
 *                            link in every email's footer; turns the user's
 *                            email channel off (notificationPrefs.channels.email).
 *
 * Manual is the default and the only mode until an admin switches the agent
 * to Auto in /admin/email-drafts (agentControl/emailAgent.autoSend === true).
 * In Manual nothing is ever sent without an admin pressing Approve. Every
 * send — manual or auto — re-checks the recipient against the FRESH user
 * document (unsubscribed? suspended? a minor whose guardian has not
 * granted consent?) and skips rather than sends when the answer changed.
 *
 * The decisions are in ./emailAgentCore.js (pure, node-tested); this file is
 * the Firestore + SMTP I/O.
 */

const crypto = require("crypto");
const {HttpsError} = require("firebase-functions/v2/https");
const {FieldValue, Timestamp, getFirestore} = require("firebase-admin/firestore");

const {requireAdminMfa} = require("../security/requireAdminMfa");
const {enforceRateLimit, standardBuckets, resolveClientIp} = require("../rateLimit");
const {runAnchor} = require("../agents/runners/anchor");
const core = require("./emailAgentCore");
const {unsubscribePage} = require("./unsubscribePage");

const DRAFTS = "emailDrafts";
const TOKENS = "emailUnsubscribe";
const CONTROL_DOC = ["agentControl", "emailAgent"];
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_BULK = 25;
const USERS_SCAN_LIMIT = 1000;
const LEARNER_SAMPLE = 500;

function clamp(err) {
  return String((err && err.message) || err || "").slice(0, 300);
}

// ── Mail transport ─────────────────────────────────────────────────────────

let cachedTransporter = null;

/**
 * The SMTP credentials come from the SAME secret param instances index.js
 * binds on each trigger (`.value()` only resolves for the instance the
 * trigger was bound with), so they are passed in rather than declared here.
 */
function smtpCredentials(secrets) {
  return {
    user: (secrets && secrets.emailSmtpUser && secrets.emailSmtpUser.value()) || process.env.EMAIL_SMTP_USER || "",
    pass: (secrets && secrets.emailSmtpPassword && secrets.emailSmtpPassword.value()) || process.env.EMAIL_SMTP_PASSWORD || "",
  };
}

/** {from, send(msg)} or null when SMTP is not configured. */
function createMailer(secrets) {
  const {user, pass} = smtpCredentials(secrets);
  if (!user || !pass) return null;
  if (!cachedTransporter) {
    const nodemailer = require("nodemailer");
    cachedTransporter = nodemailer.createTransport({
      host: "mail.privateemail.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: {user, pass},
      tls: {minVersion: "TLSv1.2", servername: "mail.privateemail.com"},
    });
  }
  const from = `"ZedExams" <${user}>`;
  return {
    from,
    send: (msg) => cachedTransporter.sendMail({from, replyTo: user, ...msg}),
  };
}

// ── Control (Manual / Auto) ────────────────────────────────────────────────

async function readControl(db) {
  const snap = await db.collection(CONTROL_DOC[0]).doc(CONTROL_DOC[1]).get();
  return snap.exists ? (snap.data() || {}) : {};
}

// ── Sending one draft ──────────────────────────────────────────────────────

/**
 * Claim, re-check and send one draft. Never throws for a per-draft problem;
 * returns {status, reason?}.
 *
 * @param {object} args
 * @param {FirebaseFirestore.Firestore} args.db
 * @param {string} args.id draft id
 * @param {{from: string, send: Function}} args.mailer
 * @param {string} args.approvedBy admin uid, or "auto"
 * @param {{subject?: string, text?: string}} [args.edits]
 */
async function sendDraft({db, id, mailer, approvedBy, edits = {}}) {
  const ref = db.collection(DRAFTS).doc(id);

  // Claim it: only one caller can move a draft to "sending".
  let draft;
  try {
    draft = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? snap.data() : null;
      const decision = core.validateDecision(current, {action: "approve", ...edits});
      if (!decision.ok) {
        const e = new Error(decision.reason);
        e.reason = decision.reason;
        throw e;
      }
      tx.update(ref, {
        status: "sending",
        subject: decision.subject,
        text: decision.text,
        edited: current.edited === true || decision.subject !== current.subject || decision.text !== current.text,
        approvedBy,
        approvedAt: FieldValue.serverTimestamp(),
      });
      return {...current, subject: decision.subject, text: decision.text};
    });
  } catch (err) {
    return {status: "refused", reason: err.reason || clamp(err)};
  }

  // Re-check the person NOW, not as they were when the draft was written.
  const userSnap = await db.collection("users").doc(draft.uid).get();
  const freshUser = userSnap.exists ? userSnap.data() : null;
  let check = core.checkRecipient(freshUser, {
    kind: draft.kind,
    parentEmails: freshUser ? await linkedParentEmails(db, freshUser, draft.uid) : [],
  });
  // The admin approved an email to the address shown on the draft. If the
  // address has changed since (a parent's contact updated, a learner turned
  // 18), do not send to an address nobody looked at.
  if (check.ok && draft.to && check.email !== draft.to) {
    check = {ok: false, reason: "recipient-changed"};
  }
  if (!check.ok) {
    await ref.update({status: "skipped", skipReason: check.reason, decidedAt: FieldValue.serverTimestamp()});
    return {status: "skipped", reason: check.reason};
  }
  const audience = check.audience || "self";

  const token = draft.unsubscribeToken;
  try {
    await db.collection(TOKENS).doc(token).set({
      uid: draft.uid,
      draftId: id,
      audience,
      createdAt: FieldValue.serverTimestamp(),
    }, {merge: true});
    await mailer.send({
      to: check.email,
      subject: draft.subject,
      text: core.renderText(draft.text, token, audience),
      html: core.renderHtml(draft.text, token, audience),
      headers: core.unsubscribeHeaders(token),
    });
  } catch (err) {
    console.warn("[emailAgent] send failed", id, clamp(err));
    await ref.update({status: "failed", error: clamp(err), decidedAt: FieldValue.serverTimestamp()});
    return {status: "failed", reason: clamp(err)};
  }

  await ref.update({
    status: "sent",
    sentTo: check.email,
    sentAt: FieldValue.serverTimestamp(),
    decidedAt: FieldValue.serverTimestamp(),
    error: FieldValue.delete(),
  });
  return {status: "sent"};
}

/**
 * Emails of the parent accounts actively linked to a learner. Read only for
 * a minor whose consent contact was not an email (WhatsApp, same device or
 * none), so most learners cost no extra read.
 */
async function linkedParentEmails(db, user, uid) {
  if (!core.isParentAudience(user)) return [];
  if (core.parentEmailFor(user, [])) return [];
  try {
    const snap = await db.collection("parentLinks").where("learnerUid", "==", uid).get();
    return snap.docs
        .map((d) => d.data() || {})
        .filter((l) => l.status === "active")
        .map((l) => l.parentEmail)
        .filter(Boolean);
  } catch (err) {
    console.warn("[emailAgent] parentLinks read failed", uid, clamp(err));
    return [];
  }
}

// ── Drafting ───────────────────────────────────────────────────────────────

async function loadUsersByIds(db, uids) {
  const out = new Map();
  for (let i = 0; i < uids.length; i += 100) {
    const refs = uids.slice(i, i + 100).map((uid) => db.collection("users").doc(uid));
    if (!refs.length) continue;
    const snaps = await db.getAll(...refs);
    for (const s of snaps) if (s.exists) out.set(s.id, s.data() || {});
  }
  return out;
}

/**
 * Find who is due an email and write the drafts. In Auto, send them too.
 *
 * @param {object} args
 * @param {FirebaseFirestore.Firestore} args.db
 * @param {Date} [args.now]
 * @param {boolean} args.autoSend
 * @param {{from: string, send: Function}|null} args.mailer needed only when autoSend
 * @param {string} [args.createdBy]
 */
async function runEmailDrafter({db, now = new Date(), autoSend, mailer, createdBy = "posta"}) {
  const summary = {considered: 0, drafted: 0, alreadyDrafted: 0, skipped: {}, sent: 0, failed: 0,
    autoSend: !!autoSend, errors: []};
  const skip = (reason) => {
    summary.skipped[reason] = (summary.skipped[reason] || 0) + 1;
  };
  const nowMs = now.getTime();
  const candidates = [];

  // 1. Welcome — accounts created in the last WELCOME_WINDOW_DAYS.
  try {
    const snap = await db.collection("users")
        .where("createdAt", ">=", Timestamp.fromMillis(nowMs - core.WELCOME_WINDOW_DAYS * MS_PER_DAY))
        .limit(USERS_SCAN_LIMIT)
        .get();
    snap.forEach((d) => {
      const u = d.data() || {};
      if (core.isWelcomeDue(u, now)) candidates.push({uid: d.id, user: u, kind: "welcome"});
    });
  } catch (err) {
    summary.errors.push({stage: "welcome-query", message: clamp(err)});
  }

  // 2. Teacher reminder — one, 14–45 days after sign-up.
  try {
    const snap = await db.collection("users")
        .where("createdAt", ">=", Timestamp.fromMillis(nowMs - core.TEACHER_REMINDER_MAX_DAYS * MS_PER_DAY))
        .where("createdAt", "<=", Timestamp.fromMillis(nowMs - core.TEACHER_REMINDER_MIN_DAYS * MS_PER_DAY))
        .limit(USERS_SCAN_LIMIT)
        .get();
    snap.forEach((d) => {
      const u = d.data() || {};
      if (core.isTeacherReminderDue(u, now)) candidates.push({uid: d.id, user: u, kind: "reminder"});
    });
  } catch (err) {
    summary.errors.push({stage: "teacher-query", message: clamp(err)});
  }

  // 3. Learner reminder — Anchor's lapsed-but-engaged cohort.
  try {
    const anchor = await runAnchor({db, nowMs, opts: {sampleSize: LEARNER_SAMPLE}});
    if (anchor.errors && anchor.errors.length) summary.errors.push(...anchor.errors);
    const lapsed = (anchor.sample || []).filter((l) => l.uid);
    const users = await loadUsersByIds(db, lapsed.map((l) => l.uid));
    for (const l of lapsed) {
      const u = users.get(l.uid);
      if (!u) {
        skip("no-profile");
        continue;
      }
      candidates.push({uid: l.uid, user: u, kind: "reminder", lapse: l});
    }
  } catch (err) {
    summary.errors.push({stage: "learner-query", message: clamp(err)});
  }

  const created = [];
  for (const c of candidates) {
    if (summary.drafted >= core.MAX_DRAFTS_PER_RUN) {
      skip("run-cap-reached");
      continue;
    }
    summary.considered += 1;
    const check = core.checkRecipient(c.user, {
      kind: c.kind,
      parentEmails: await linkedParentEmails(db, c.user, c.uid),
    });
    if (!check.ok) {
      skip(check.reason);
      continue;
    }
    // A learner reminder only comes from the lapse list; a teacher one only
    // from the sign-up window.
    if (c.kind === "reminder" && (check.role === "learner") !== !!c.lapse) {
      skip("wrong-reminder-source");
      continue;
    }

    const details = c.lapse ? {
      daysInactive: c.lapse.daysInactive,
      examsCompleted: c.lapse.examsCompleted,
      bestPercentage: c.lapse.bestPercentage,
      lastActivityDate: c.lapse.lastActivityDate || null,
    } : {};
    const id = core.draftIdFor({kind: c.kind, role: check.role, uid: c.uid,
      lastActivityDate: details.lastActivityDate});
    const {subject, text} = core.buildDraft({kind: c.kind, role: check.role,
      displayName: c.user.displayName, details, audience: check.audience});

    try {
      await db.collection(DRAFTS).doc(id).create({
        uid: c.uid,
        role: check.role,
        kind: c.kind,
        audience: check.audience || "self",
        to: check.email,
        name: core.firstName(c.user.displayName) || null,
        subject,
        text,
        details,
        status: "pending",
        mode: autoSend ? "auto" : "manual",
        createdBy,
        createdAt: FieldValue.serverTimestamp(),
        unsubscribeToken: crypto.randomBytes(24).toString("hex"),
      });
      summary.drafted += 1;
      created.push(id);
    } catch (err) {
      // 6 = ALREADY_EXISTS: this person already has this email drafted.
      if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) {
        summary.alreadyDrafted += 1;
      } else {
        summary.errors.push({stage: "create", message: clamp(err)});
      }
    }
  }

  if (autoSend && created.length) {
    if (!mailer) {
      summary.errors.push({stage: "auto-send", message: "Email is not configured (SMTP secrets missing)."});
    } else {
      for (const id of created) {
        const r = await sendDraft({db, id, mailer, approvedBy: "auto"});
        if (r.status === "sent") summary.sent += 1;
        else if (r.status === "failed") summary.failed += 1;
        else skip(`at-send:${r.reason || r.status}`);
      }
    }
  }

  return summary;
}

/**
 * Lusaka calendar day (UTC+2, no DST) — one bell notification per day's run.
 */
function lusakaDay(now = new Date()) {
  return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * After a Manual-mode run that drafted something, drop one item into every
 * admin's notification bell: "N email drafts waiting for you". N is the whole
 * pending queue (older undecided drafts included), not only this run's.
 * Auto mode sends the drafts itself, so there is nothing to wait on.
 * Best-effort: never throws back into the run.
 */
async function notifyAdminsOfWaitingDrafts({db, summary, autoSend, notify, now = new Date()}) {
  if (autoSend || !summary || !(summary.drafted > 0)) return {notified: false};
  let count = summary.drafted;
  try {
    const agg = await db.collection(DRAFTS).where("status", "==", "pending").count().get();
    const pending = agg && agg.data ? Number(agg.data().count) : NaN;
    if (Number.isFinite(pending) && pending > 0) count = pending;
  } catch {
    // Fall back to this run's own number.
  }
  try {
    const send = notify || require("../notifications/notifyAudience").notifyAdmins;
    await send("email_drafts_waiting", {count, runKey: lusakaDay(now)});
    return {notified: true, count};
  } catch (err) {
    console.warn("[emailAgent] admin notify failed", clamp(err));
    return {notified: false};
  }
}

async function recordRun(db, summary, by) {
  await db.collection(CONTROL_DOC[0]).doc(CONTROL_DOC[1]).set({
    lastRunAt: FieldValue.serverTimestamp(),
    lastRunBy: by,
    lastRunSummary: JSON.parse(JSON.stringify(summary)),
  }, {merge: true});
}

// ── emailAgentDailyDraft (handler; the onSchedule builder is in index.js) ──

function buildEmailAgentDailyDraftHandler(secrets) {
  return async () => {
    const db = getFirestore();
    const control = await readControl(db);
    if (control.paused === true) {
      console.log("[emailAgent] paused — no drafts this run");
      return;
    }
    const autoSend = core.isAutoSendOn(control);
    const summary = await runEmailDrafter({
      db, autoSend, mailer: autoSend ? createMailer(secrets) : null, createdBy: "posta",
    });
    await recordRun(db, summary, "schedule");
    await notifyAdminsOfWaitingDrafts({db, summary, autoSend});
    console.log("[emailAgent] done", summary);
  };
}

// ── manageEmailDrafts ──────────────────────────────────────────────────────

const REASON_MESSAGES = {
  "not-found": "That email draft no longer exists.",
  "bad-action": "Unknown action.",
  "empty-subject": "The subject is empty.",
  "empty-text": "The email text is empty.",
  "subject-too-long": `The subject is longer than ${core.SUBJECT_MAX} characters.`,
  "text-too-long": `The email is longer than ${core.BODY_MAX} characters.`,
  "subject-has-newline": "The subject must be one line.",
};

function reasonMessage(reason) {
  if (REASON_MESSAGES[reason]) return REASON_MESSAGES[reason];
  if (String(reason).startsWith("already-")) return `This email was already ${String(reason).slice(8)}.`;
  return String(reason || "Could not do that.");
}

function cleanId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id || id.length > 200 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new HttpsError("invalid-argument", "A draft id is required.");
  }
  return id;
}

function requireMailer(secrets) {
  const mailer = createMailer(secrets);
  if (!mailer) throw new HttpsError("failed-precondition", "Email is not configured (SMTP secrets missing).");
  return mailer;
}

function buildManageEmailDraftsHandler(secrets) {
  return (request) => manageEmailDrafts(request, secrets);
}

async function manageEmailDrafts(request, secrets) {
  const actor = await requireAdminMfa(request);
  const db = getFirestore();
  const data = request.data || {};
  const op = data.op;

  if (op === "approve") {
    const id = cleanId(data.id);
    const edits = {};
    if (typeof data.subject === "string") edits.subject = data.subject;
    if (typeof data.text === "string") edits.text = data.text;
    const r = await sendDraft({db, id, mailer: requireMailer(secrets), approvedBy: actor.uid, edits});
    if (r.status === "refused") throw new HttpsError("failed-precondition", reasonMessage(r.reason));
    return r;
  }

  if (op === "approveMany") {
    const ids = Array.isArray(data.ids) ? data.ids.slice(0, MAX_BULK).map(cleanId) : [];
    if (!ids.length) throw new HttpsError("invalid-argument", "Pick at least one draft.");
    const mailer = requireMailer(secrets);
    const results = {};
    for (const id of ids) {
      results[id] = await sendDraft({db, id, mailer, approvedBy: actor.uid});
    }
    return {results};
  }

  if (op === "reject") {
    const id = cleanId(data.id);
    const ref = db.collection(DRAFTS).doc(id);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const decision = core.validateDecision(snap.exists ? snap.data() : null, {action: "reject"});
      if (!decision.ok) throw new HttpsError("failed-precondition", reasonMessage(decision.reason));
      tx.update(ref, {status: "rejected", rejectedBy: actor.uid, decidedAt: FieldValue.serverTimestamp()});
    });
    return {status: "rejected"};
  }

  if (op === "sendTest") {
    // A copy to the signed-in admin's OWN address, so the email can be seen
    // exactly as it will look without writing to the learner or teacher.
    const id = cleanId(data.id);
    const to = core.cleanEmail(actor.email);
    if (!to) throw new HttpsError("failed-precondition", "Your admin account has no email address.");
    const snap = await db.collection(DRAFTS).doc(id).get();
    if (!snap.exists) throw new HttpsError("not-found", reasonMessage("not-found"));
    const draft = snap.data();
    const subject = typeof data.subject === "string" && data.subject.trim() ? data.subject.trim() : draft.subject;
    const text = typeof data.text === "string" && data.text.trim() ? data.text.trim() : draft.text;
    // A throwaway token: the footer link in a test copy must not be able to
    // unsubscribe the real recipient.
    const testToken = "test-copy";
    await requireMailer(secrets).send({
      to,
      subject: `[Test] ${subject}`.slice(0, core.SUBJECT_MAX + 7),
      text: core.renderText(text, testToken, draft.audience),
      html: core.renderHtml(text, testToken, draft.audience),
    });
    return {status: "sent-to-you", to};
  }

  if (op === "draftNow") {
    const control = await readControl(db);
    if (control.paused === true) throw new HttpsError("failed-precondition", "The email agent is paused.");
    const autoSend = core.isAutoSendOn(control);
    const summary = await runEmailDrafter({
      db, autoSend, mailer: autoSend ? requireMailer(secrets) : null, createdBy: actor.uid,
    });
    await recordRun(db, summary, actor.uid);
    return {summary};
  }

  throw new HttpsError("invalid-argument", "Unknown operation.");
}

// ── apiEmailUnsubscribe ────────────────────────────────────────────────────

async function handleUnsubscribe(req, res, db = getFirestore()) {
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex");

  const ip = resolveClientIp(req);
  const rl = await enforceRateLimit(db, standardBuckets({action: "email-unsubscribe", ip, ipPerMin: 30}))
      .catch(() => ({allowed: true}));
  if (!rl.allowed) {
    res.status(429).send(unsubscribePage("tooMany"));
    return;
  }

  const raw = String((req.query && req.query.t) || (req.body && req.body.t) || "").trim();
  const token = /^[a-f0-9]{48}$/.test(raw) ? raw : "";
  const ref = token ? db.collection(TOKENS).doc(token) : null;
  const snap = ref ? await ref.get() : null;
  const record = snap && snap.exists ? snap.data() : null;
  if (!record || !record.uid) {
    res.status(404).send(unsubscribePage("invalid"));
    return;
  }

  if (req.method === "GET") {
    // Showing the page changes nothing: mail scanners open links on their own.
    res.status(200).send(unsubscribePage("confirm", {token}));
    return;
  }
  if (req.method !== "POST") {
    res.status(405).send(unsubscribePage("invalid"));
    return;
  }

  // A POST is a real choice: the page's button, or a mail app's one-click
  // Unsubscribe (RFC 8058 "List-Unsubscribe=One-Click").
  // update(), not set(merge): a token whose account has since been deleted
  // must not bring back a stub users/{uid} doc. Nothing to switch off then.
  const userRef = db.collection("users").doc(record.uid);
  const user = await userRef.get();
  if (user.exists) {
    if (record.audience === "parent") {
      // A parent stopping emails about their child. Stored on the child's
      // `guardian` map, which only the server can write, so the child cannot
      // switch the parent's emails back on; and the child's own email
      // switch is left alone, because it is not the parent's to change.
      await userRef.update({"guardian.emailOptOut": true});
    } else {
      await userRef.update({"notificationPrefs.channels.email": false});
    }
  }
  await ref.set({usedAt: FieldValue.serverTimestamp()}, {merge: true});
  res.status(200).send(unsubscribePage("done"));
}

function emailUnsubscribeHandler(req, res) {
  return handleUnsubscribe(req, res).catch((err) => {
    console.error("[emailAgent] unsubscribe failed", clamp(err));
    res.status(500).send(unsubscribePage("error"));
  });
}

module.exports = {
  buildEmailAgentDailyDraftHandler,
  buildManageEmailDraftsHandler,
  emailUnsubscribeHandler,
  // Exposed for tests.
  _internal: {runEmailDrafter, sendDraft, handleUnsubscribe, notifyAdminsOfWaitingDrafts, lusakaDay},
};
