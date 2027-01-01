"use strict";

/**
 * Posta — the email agent (welcome, reminder, teacher feedback and teacher
 * "we miss you" emails, admin-approved).
 *
 * Three functions, all us-central1 (their builders + options live in
 * functions/index.js; the bodies live here):
 *   • emailAgentDailyDraft   onSchedule, daily 08:00 Africa/Lusaka. Drafts
 *                            welcome / reminder emails into `emailDrafts`.
 *   • manageEmailDrafts      onCall, admin + MFA only. Approve (optionally
 *                            edited), reject, approve several, send a test
 *                            copy to the admin's own address, draft now —
 *                            and "Write email": an admin writes their own
 *                            email to one person or a group, which is saved
 *                            as a pending draft in the same queue and sent
 *                            by the same Approve, with the same re-checks.
 *                            Also "replyToReport": the Send reply button on a
 *                            report in /admin/reports (./reportReply.js).
 *   • apiEmailUnsubscribe    onRequest behind /api/email/unsubscribe. The
 *                            link in every email's footer; turns the user's
 *                            email channel off (notificationPrefs.channels.email).
 *
 * A few days before each Zambian public holiday it also writes two group
 * drafts, a greeting for all teachers and one for all learners (kind
 * "holiday", ./holidays.js). They are sent by the same batched Approve as
 * "Write email" to a group, with the same checks, and never by Auto.
 *
 * Before drafting, it reads the person's own recent ZedExams activity
 * (loadActivity: learnerStats, noteProgress, learnerTopicStats, aiGenerations,
 * classRegisters — only that person's own documents) so the email can talk
 * about what they did. A failed read just means the general email.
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
const activityCore = require("./activityCore");
const holidays = require("./holidays");
const {unsubscribePage} = require("./unsubscribePage");
const {sendReportReply} = require("./reportReply");
const {MAX_UIDS: AUTH_BATCH, signInFromRecord} = require("../adminUserSignInsCore");
const {supportMailHeaders} = require("../mailIdentity");

const DRAFTS = "emailDrafts";
const TOKENS = "emailUnsubscribe";
// The landing page's newsletter list (functions/newsletter.js writes it; doc
// id = the lowercase address). Posta drafts each new subscriber a welcome and
// an admin can write to the whole list from "Write email".
const SUBSCRIBERS = "newsletterSubscribers";
// One row per person an admin-written GROUP email went to
// ({draftId}_{uid}), so "Send to the rest" never emails anyone twice.
const DELIVERIES = "emailDeliveries";
const CONTROL_DOC = ["agentControl", "emailAgent"];
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_BULK = 25;
const USERS_SCAN_LIMIT = 1000;
const LEARNER_SAMPLE = 500;
// "We miss you" looks at up to this many teacher accounts a run.
const TEACHER_SCAN_LIMIT = 3000;
// Payments read for the one-off "payments work again" emails (all payments
// made since the Lenco outage began, so later successful ones are seen too).
const PAYMENTS_SCAN_LIMIT = 3000;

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
  // People see these from "ZedExams Support" <support@zedexams.com>, and a
  // reply goes there; the SMTP login stays the hidden envelope sender. See
  // ../mailIdentity.js.
  return {
    from: supportMailHeaders(user).from,
    send: (msg) => cachedTransporter.sendMail({...supportMailHeaders(user, msg), ...msg}),
  };
}

// ── Teacher activity ───────────────────────────────────────────────────────

/**
 * When each account last used the app, from Firebase Auth: the last token
 * refresh (about hourly while the app is open), else the last sign-in.
 * Nothing new is stored anywhere. Map uid -> ms, or null when unknown.
 *
 * @param {string[]} uids
 * @return {Promise<Map<string, number|null>>}
 */
async function authLastActive(uids) {
  const {getAuth} = require("firebase-admin/auth");
  const out = new Map();
  for (let i = 0; i < uids.length; i += AUTH_BATCH) {
    const batch = uids.slice(i, i + AUTH_BATCH);
    if (!batch.length) continue;
    const result = await getAuth().getUsers(batch.map((uid) => ({uid})));
    for (const record of result.users || []) {
      const {lastActiveAt, lastSignInAt} = signInFromRecord(record);
      out.set(record.uid, lastActiveAt ?? lastSignInAt ?? null);
    }
  }
  return out;
}

/** This person's own Posta drafts (not group emails), newest kept. */
async function draftsForUid(db, uid) {
  const snap = await db.collection(DRAFTS).where("uid", "==", uid).limit(100).get();
  const out = [];
  snap.forEach((d) => out.push(d.data() || {}));
  return out;
}

// ── Control (Manual / Auto) ────────────────────────────────────────────────

// The Pause button on Posta's page (/admin/agents/posta) writes to the doc named
// after its roster id, so a pause on EITHER doc stops the drafter.
const ROSTER_CONTROL_ID = "posta";

async function readControl(db) {
  const col = db.collection(CONTROL_DOC[0]);
  const [snap, roster] = await Promise.all([
    col.doc(CONTROL_DOC[1]).get(), col.doc(ROSTER_CONTROL_ID).get(),
  ]);
  const control = snap.exists ? (snap.data() || {}) : {};
  const rosterPaused = roster.exists && (roster.data() || {}).paused === true;
  return rosterPaused ? {...control, paused: true} : control;
}

// ── Sending one draft ──────────────────────────────────────────────────────

/**
 * Record that a draft was sent. The email HAS gone, so a failed write here
 * must not turn into "failed" (which offers to send it again): try once more,
 * then leave the draft on "sending" and say so in the log.
 */
async function markSent(ref, id, sentTo) {
  const patch = {
    status: "sent",
    sentTo,
    sentAt: FieldValue.serverTimestamp(),
    decidedAt: FieldValue.serverTimestamp(),
    error: FieldValue.delete(),
  };
  try {
    await ref.update(patch);
  } catch {
    try {
      await ref.update(patch);
    } catch (err) {
      console.error("[emailAgent] sent, but could not record it", id, clamp(err));
    }
  }
}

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
async function sendDraft({db, id, mailer, approvedBy, edits = {}, lastActive = authLastActive, now = () => new Date()}) {
  const ref = db.collection(DRAFTS).doc(id);

  // Claim it: only one caller can move a draft to "sending".
  let draft;
  try {
    draft = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? snap.data() : null;
      const decision = core.validateDecision(current, {action: "approve", ...edits}, now().getTime());
      if (!decision.ok) {
        const e = new Error(decision.reason);
        e.reason = decision.reason;
        throw e;
      }
      // Some kinds wait for a person's Approve even when Auto is on.
      if (approvedBy === "auto" && !core.autoSendAllowed(current.kind)) {
        const e = new Error("needs-approve");
        e.reason = "needs-approve";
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

  try {
    // A newsletter subscriber's welcome: re-check the list entry NOW (still
    // there, not unsubscribed). There may be no ZedExams account at all.
    if (draft.kind === "newsletterwelcome") {
      return await sendSubscriberDraft({db, id, ref, draft, mailer});
    }
    return await sendClaimedDraft({db, id, ref, draft, mailer, lastActive, now});
  } catch (err) {
    // Only a step BEFORE the email went out can land here (see markSent), so
    // the draft goes back to "failed", where it can be approved again.
    console.warn("[emailAgent] send stopped", id, clamp(err));
    await ref.update({status: "failed", error: clamp(err), decidedAt: FieldValue.serverTimestamp()})
        .catch((e) => console.error("[emailAgent] could not mark failed", id, clamp(e)));
    return {status: "failed", reason: clamp(err)};
  }
}

/** Re-check the person and send one draft sendDraft has claimed. */
async function sendClaimedDraft({db, id, ref, draft, mailer, lastActive, now}) {
  // Re-check the person NOW, not as they were when the draft was written.
  const userSnap = await db.collection("users").doc(draft.uid).get();
  const freshUser = userSnap.exists ? userSnap.data() : null;
  let check = core.checkRecipient(freshUser, {
    kind: draft.kind,
    parentEmails: freshUser && draft.kind !== "custom" ? await linkedParentEmails(db, freshUser, draft.uid) : [],
  });
  // The admin approved an email to the address shown on the draft. If the
  // address has changed since (a parent's contact updated, a learner turned
  // 18), do not send to an address nobody looked at.
  if (check.ok && draft.to && check.email !== draft.to) {
    check = {ok: false, reason: "recipient-changed"};
  }
  // "We miss you" to a teacher who has since come back would be wrong:
  // look at their activity again, now.
  if (check.ok && draft.kind === "missyou") {
    let lastMs;
    try {
      lastMs = (await lastActive([draft.uid])).get(draft.uid);
    } catch (err) {
      console.warn("[emailAgent] activity check failed", id, clamp(err));
      await ref.update({status: "failed", error: `activity check failed: ${clamp(err)}`, decidedAt: FieldValue.serverTimestamp()});
      return {status: "failed", reason: "activity-check-failed"};
    }
    const idleDays = typeof lastMs === "number" ? (now().getTime() - lastMs) / MS_PER_DAY : null;
    if (idleDays !== null && idleDays < core.MISSYOU_MIN_IDLE_DAYS) check = {ok: false, reason: "came-back"};
  }
  // A "payments work again" email to someone who has a plan by now (paid
  // later, or was given access) would be wrong.
  if (check.ok && draft.kind === "paymentfixed" && core.hasActivePlan(freshUser, now())) {
    check = {ok: false, reason: "has-plan"};
  }
  if (!check.ok) {
    await ref.update({status: "skipped", skipReason: check.reason, decidedAt: FieldValue.serverTimestamp()});
    return {status: "skipped", reason: check.reason};
  }
  const sendTo = check.sendTo || "self";

  const token = draft.unsubscribeToken;
  try {
    await db.collection(TOKENS).doc(token).set({
      uid: draft.uid,
      draftId: id,
      sendTo,
      createdAt: FieldValue.serverTimestamp(),
    }, {merge: true});
    await mailer.send({
      to: check.email,
      subject: draft.subject,
      text: core.renderText(draft.text, token, sendTo),
      html: core.renderHtml(draft.text, token, sendTo),
      headers: core.unsubscribeHeaders(token),
    });
  } catch (err) {
    console.warn("[emailAgent] send failed", id, clamp(err));
    await ref.update({status: "failed", error: clamp(err), decidedAt: FieldValue.serverTimestamp()});
    return {status: "failed", reason: clamp(err)};
  }

  await markSent(ref, id, check.email);
  return {status: "sent"};
}

/**
 * Send a claimed single draft to a newsletter subscriber (sendDraft's second
 * half for kind "newsletterwelcome"). The subscriber is re-checked against
 * the list as it is now; someone who unsubscribed is skipped, not emailed.
 */
async function sendSubscriberDraft({db, id, ref, draft, mailer}) {
  const to = core.cleanEmail(draft.to).toLowerCase();
  const subSnap = to ? await db.collection(SUBSCRIBERS).doc(to).get() : null;
  let check = core.checkSubscriber(subSnap && subSnap.exists ? subSnap.data() : null);
  if (check.ok && check.email !== to) check = {ok: false, reason: "recipient-changed"};
  if (!check.ok) {
    await ref.update({status: "skipped", skipReason: check.reason, decidedAt: FieldValue.serverTimestamp()});
    return {status: "skipped", reason: check.reason};
  }

  const token = draft.unsubscribeToken;
  try {
    await db.collection(TOKENS).doc(token).set({
      subscriberEmail: check.email,
      draftId: id,
      sendTo: "subscriber",
      createdAt: FieldValue.serverTimestamp(),
    }, {merge: true});
    await mailer.send({
      to: check.email,
      subject: draft.subject,
      text: core.renderText(draft.text, token, "subscriber"),
      html: core.renderHtml(draft.text, token, "subscriber"),
      headers: core.unsubscribeHeaders(token),
    });
  } catch (err) {
    console.warn("[emailAgent] send failed", id, clamp(err));
    await ref.update({status: "failed", error: clamp(err), decidedAt: FieldValue.serverTimestamp()});
    return {status: "failed", reason: clamp(err)};
  }

  await markSent(ref, id, check.email);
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

// ── Admin-written emails ("Write email") ───────────────────────────────────

function newToken() {
  return crypto.randomBytes(24).toString("hex");
}

/**
 * Everyone in a group, as {uid, user}, queried by role (and grade).
 * Throws {reason: "too-many-recipients"} past GROUP_MAX.
 */
async function loadGroup(db, audience) {
  if (audience.role === core.SUBSCRIBER_ROLE) return loadSubscribers(db);
  const base = db.collection("users").where("role", "==", audience.role);
  // A grade is stored as a number on some accounts and a string on others.
  const queries = audience.grade ?
    [base.where("grade", "==", Number(audience.grade)), base.where("grade", "==", audience.grade)] :
    [base];
  const byUid = new Map();
  for (const q of queries) {
    const snap = await q.limit(core.GROUP_MAX + 1).get();
    snap.forEach((d) => {
      const user = d.data() || {};
      if (core.inGroup(user, audience)) byUid.set(d.id, user);
    });
  }
  if (byUid.size > core.GROUP_MAX) {
    const e = new Error("too-many-recipients");
    e.reason = "too-many-recipients";
    throw e;
  }
  return [...byUid.entries()].map(([uid, user]) => ({uid, user}));
}

/**
 * Everyone on the newsletter list, unsubscribed ones included (they are
 * counted as left out), as {uid, user, subscriber: true}. `uid` is a key made
 * from the address, so emailDeliveries rows work as they do for accounts.
 * Throws {reason: "too-many-recipients"} past GROUP_MAX.
 */
async function loadSubscribers(db) {
  const snap = await db.collection(SUBSCRIBERS).limit(core.GROUP_MAX + 1).get();
  const out = [];
  snap.forEach((d) => {
    const sub = d.data() || {};
    out.push({uid: `nl_${core.subscriberKey(sub.email || d.id)}`, user: sub, subscriber: true});
  });
  if (out.length > core.GROUP_MAX) {
    const e = new Error("too-many-recipients");
    e.reason = "too-many-recipients";
    throw e;
  }
  return out;
}

/**
 * May this group member get this group email now? A holiday greeting goes out
 * under the same rules as an email an admin wrote to the group: to the
 * person's own address, and to an under-18 learner only once a parent has
 * said yes to the account.
 */
function checkMember(m) {
  return m.subscriber ? core.checkSubscriber(m.user) : core.checkRecipient(m.user, {kind: "custom"});
}

/** How many people in a group can get an email now, and why the rest cannot. */
function countGroup(members) {
  const leftOut = {};
  let canEmail = 0;
  for (const m of members) {
    const check = checkMember(m);
    if (check.ok) canEmail += 1;
    else leftOut[check.reason] = (leftOut[check.reason] || 0) + 1;
  }
  return {inGroup: members.length, canEmail, leftOut};
}

/** Find one person to write to: by exact email, or by the start of their name. */
async function searchRecipients(db, rawQuery) {
  const q = String(rawQuery || "").trim().slice(0, 100);
  if (q.length < 2) return [];
  const found = new Map();
  const add = (snap) => snap.forEach((d) => {
    if (!found.has(d.id)) found.set(d.id, d.data() || {});
  });
  if (q.includes("@")) {
    add(await db.collection("users").where("email", "==", q.toLowerCase()).limit(5).get());
    if (q !== q.toLowerCase()) add(await db.collection("users").where("email", "==", q).limit(5).get());
  } else {
    const variants = [...new Set([q, q.charAt(0).toUpperCase() + q.slice(1)])];
    for (const v of variants) {
      add(await db.collection("users")
          .where("displayName", ">=", v)
          .where("displayName", "<=", `${v}`)
          .limit(10)
          .get());
    }
  }
  return [...found.entries()].slice(0, 10).map(([uid, u]) => {
    const check = core.checkRecipient(u, {kind: "custom"});
    return {
      uid,
      name: typeof u.displayName === "string" ? u.displayName.slice(0, 80) : "",
      email: core.cleanEmail(u.email) || "",
      role: typeof u.role === "string" ? u.role : "",
      grade: u.grade ?? null,
      canEmail: check.ok,
      reason: check.ok ? null : check.reason,
    };
  });
}

/**
 * Save an admin-written email as a pending draft. Nothing is sent here, in
 * Manual or in Auto: it waits for Approve like every other draft.
 */
async function composeEmail({db, actor, data}) {
  const st = core.checkSubjectText(data.subject, data.text);
  if (!st.ok) return {ok: false, reason: st.reason};
  const a = core.normalizeAudience(data.audience);
  if (!a.ok) return {ok: false, reason: a.reason};
  const audience = a.audience;
  const id = `custom_${crypto.randomBytes(10).toString("hex")}`;
  const base = {
    kind: "custom",
    subject: st.subject,
    text: st.text,
    status: "pending",
    mode: "manual",
    createdBy: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  };

  if (audience.type === "user") {
    const snap = await db.collection("users").doc(audience.uid).get();
    const user = snap.exists ? snap.data() : null;
    const check = core.checkRecipient(user, {kind: "custom"});
    if (!check.ok) return {ok: false, reason: check.reason};
    await db.collection(DRAFTS).doc(id).create({
      ...base,
      uid: audience.uid,
      role: check.role,
      audience,
      to: check.email,
      name: core.firstName(user.displayName) || null,
      unsubscribeToken: newToken(),
    });
    return {ok: true, id, recipients: 1};
  }

  const counts = countGroup(await loadGroup(db, audience));
  if (!counts.canEmail) return {ok: false, reason: "nobody-to-email"};
  await db.collection(DRAFTS).doc(id).create({
    ...base,
    role: audience.role,
    // Only for the footer of a test copy; each person's own copy gets the
    // footer that fits them at send time.
    ...(audience.role === core.SUBSCRIBER_ROLE ? {sendTo: "subscriber"} : {}),
    audience,
    to: core.audienceLabel(audience),
    name: core.audienceLabel(audience),
    recipientCount: counts.canEmail,
    leftOutCount: counts.inGroup - counts.canEmail,
    sentCount: 0,
  });
  return {ok: true, id, recipients: counts.canEmail};
}

/**
 * Send an admin-written GROUP email: at most GROUP_BATCH people per call.
 * Each person is re-checked now (opt-out, parent consent, suspended) and gets
 * their own unsubscribe link. A row in emailDeliveries per person means a
 * second press only reaches the people still to go. Leaves the draft
 * "partial" while anyone is still to go (or a send failed), "sent" when done.
 */
async function sendGroupDraft({db, id, mailer, approvedBy, edits = {}, nowMs = Date.now, deadlineMs = 240000}) {
  const started = nowMs();
  const ref = db.collection(DRAFTS).doc(id);
  let draft;
  try {
    draft = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? snap.data() : null;
      if (!current || !current.audience || current.audience.type !== "group") {
        const e = new Error("not-a-group-email");
        e.reason = current ? "not-a-group-email" : "not-found";
        throw e;
      }
      if (current.kind === "holiday" && holidays.isHolidayOver(current.holiday && current.holiday.to, new Date(nowMs()))) {
        const e = new Error("holiday-over");
        e.reason = "holiday-over";
        throw e;
      }
      // Edits only before anybody has it.
      const canEdit = !(Number(current.sentCount) > 0);
      const decision = core.validateDecision(current, {action: "approve", ...(canEdit ? edits : {})}, nowMs());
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

  try {
    return await sendGroupBatch({db, id, ref, draft, mailer, started, nowMs, deadlineMs});
  } catch (err) {
    // Never leave a group email stuck on "sending": the deliveries already
    // written keep a second press from emailing anyone twice.
    console.warn("[emailAgent] group send stopped", id, clamp(err));
    await ref.update({status: "partial", error: err.reason || clamp(err), decidedAt: FieldValue.serverTimestamp()});
    return {status: "failed", reason: err.reason || clamp(err)};
  }
}

async function sendGroupBatch({db, id, ref, draft, mailer, started, nowMs, deadlineMs}) {
  const members = await loadGroup(db, draft.audience);

  const done = new Set();
  const delivered = await db.collection(DELIVERIES).where("draftId", "==", id).get();
  delivered.forEach((d) => {
    const row = d.data() || {};
    if (row.status === "sent") done.add(row.uid);
  });

  let sentNow = 0;
  let failedNow = 0;
  let remaining = 0;
  const leftOut = {};
  for (const m of members) {
    if (done.has(m.uid)) continue;
    const check = checkMember(m);
    if (!check.ok) {
      leftOut[check.reason] = (leftOut[check.reason] || 0) + 1;
      continue;
    }
    if (sentNow + failedNow >= core.GROUP_BATCH || nowMs() - started > deadlineMs) {
      remaining += 1;
      continue;
    }
    const token = newToken();
    const rowRef = db.collection(DELIVERIES).doc(`${id}_${m.uid}`);
    try {
      const sendTo = check.sendTo === "subscriber" ? "subscriber" : "self";
      await db.collection(TOKENS).doc(token).set(m.subscriber ?
        {subscriberEmail: check.email, draftId: id, sendTo, createdAt: FieldValue.serverTimestamp()} :
        {uid: m.uid, draftId: id, createdAt: FieldValue.serverTimestamp()});
      await mailer.send({
        to: check.email,
        subject: draft.subject,
        text: core.renderText(draft.text, token, sendTo),
        html: core.renderHtml(draft.text, token, sendTo),
        headers: core.unsubscribeHeaders(token),
      });
    } catch (err) {
      console.warn("[emailAgent] group send failed", id, clamp(err));
      await rowRef.set({draftId: id, uid: m.uid, status: "failed", error: clamp(err),
        failedAt: FieldValue.serverTimestamp()}).catch(() => {});
      failedNow += 1;
      continue;
    }
    sentNow += 1;
    // Sent: record it. If this write fails the person is still counted as
    // sent now, and the throw stops the batch so nobody is sent to twice.
    await rowRef.set({draftId: id, uid: m.uid, status: "sent", to: check.email, sentAt: FieldValue.serverTimestamp()});
  }

  const sentCount = done.size + sentNow;
  const finished = remaining === 0 && failedNow === 0;
  const leftOutCount = Object.values(leftOut).reduce((a, b) => a + b, 0);
  await ref.update({
    status: finished ? "sent" : "partial",
    sentCount,
    remainingCount: remaining + failedNow,
    failedCount: failedNow,
    leftOutCount,
    ...(finished ? {sentAt: FieldValue.serverTimestamp()} : {}),
    decidedAt: FieldValue.serverTimestamp(),
    error: FieldValue.delete(),
  });
  return {status: finished ? "sent" : "partial", sentNow, sentCount, failed: failedNow,
    remaining: remaining + failedNow, leftOut: leftOutCount};
}

/** Approve one draft: a group email goes through the batch path. */
async function approveDraft({db, id, mailer, approvedBy, edits}) {
  const snap = await db.collection(DRAFTS).doc(id).get();
  const draft = snap.exists ? snap.data() : null;
  if (draft && draft.audience && draft.audience.type === "group") {
    return sendGroupDraft({db, id, mailer, approvedBy, edits});
  }
  return sendDraft({db, id, mailer, approvedBy, edits});
}

// ── "Sorry, it is fixed now" drafts (functions/incidents/) ─────────────────

/**
 * Write one pending "sorry, it is fixed now" draft for each person a problem
 * hit. Called only when an admin marks the problem fixed. Never sends: these
 * drafts wait for Approve in /admin/email-drafts even when Auto is on (see
 * core.autoSendAllowed). The draft id is incident_{incidentId}_{uid}, so a
 * person gets at most one draft per problem, however often this runs.
 *
 * @param {object} args
 * @param {FirebaseFirestore.Firestore} args.db
 * @param {string} args.incidentId
 * @param {{uid: string, failedOn?: string, planName?: string, reason?: string, cause?: string}[]} args.people
 * @param {string} args.createdBy admin uid
 * @return {Promise<Object<string, {status: string, reason?: string, id?: string}>>} by uid
 */
async function draftIncidentEmails({db, incidentId, people, createdBy}) {
  const out = {};
  const uids = [...new Set((people || []).map((p) => p && p.uid).filter(Boolean))];
  const users = await loadUsersByIds(db, uids);
  for (const p of people || []) {
    if (!p || !p.uid || out[p.uid]) continue;
    const user = users.get(p.uid) || null;
    const check = core.checkRecipient(user, {
      kind: "incident",
      parentEmails: user ? await linkedParentEmails(db, user, p.uid) : [],
    });
    if (!check.ok) {
      out[p.uid] = {status: "skipped", reason: check.reason};
      continue;
    }
    const id = core.incidentDraftId({incidentId, uid: p.uid});
    const details = {failedOn: p.failedOn || null, planName: p.planName || null, incidentId};
    // For the admin page ("Why this email"): the failure the email is about.
    const reason = String(p.reason || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const basedOn = [
      `Payment failed${p.failedOn ? ` on ${p.failedOn}` : ""}${reason ? `: ${reason}` : ""}`,
      ...(p.cause === "unclear" ?
        ["The reason looks like the payer's own; it was counted because no payments were going through"] : []),
    ];
    const {subject, text} = core.buildIncidentDraft({role: check.role, displayName: user.displayName,
      sendTo: check.sendTo, details});
    try {
      await db.collection(DRAFTS).doc(id).create({
        uid: p.uid,
        role: check.role,
        kind: "incident",
        incidentId,
        sendTo: check.sendTo || "self",
        to: check.email,
        name: core.firstName(user.displayName) || null,
        subject,
        text,
        details,
        activity: null,
        basedOn,
        status: "pending",
        mode: "manual",
        createdBy,
        createdAt: FieldValue.serverTimestamp(),
        unsubscribeToken: newToken(),
      });
      out[p.uid] = {status: "drafted", id};
    } catch (err) {
      if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) {
        out[p.uid] = {status: "already-drafted", id};
      } else {
        out[p.uid] = {status: "failed", reason: clamp(err)};
      }
    }
  }
  return out;
}

// ── What each person did (read only, own activity only) ────────────────────

/** A read that fails gives [] / null, so one missing index never blocks a draft. */
async function settle(promise, fallback, label, uid) {
  try {
    return await promise;
  } catch (err) {
    console.warn(`[emailAgent] activity ${label} read failed`, uid, clamp(err));
    return fallback;
  }
}

async function rows(query) {
  const snap = await query.get();
  return snap.docs.map((d) => ({id: d.id, ...(d.data() || {})}));
}

/**
 * A learner's own activity: their stats, the notes they opened (each with the
 * published note it belongs to, for the real title), and their past-paper
 * topic results. Every query is on the learner's own uid.
 */
async function loadLearnerActivity(db, uid, now) {
  const [stats, notes, topics] = await Promise.all([
    settle(db.collection("learnerStats").doc(uid).get().then((s) => (s.exists ? s.data() : null)), null, "stats", uid),
    settle(rows(db.collection("noteProgress").where("uid", "==", uid).limit(activityCore.NOTE_LIMIT)), [], "notes", uid),
    settle(rows(db.collection("learnerTopicStats").where("learnerId", "==", uid).limit(activityCore.TOPIC_LIMIT)),
        [], "topics", uid),
  ]);
  // Look up the published note only for the notes still in progress (the
  // ones an email could mention), newest first, a few at most.
  const open = notes
      .filter((n) => n.status === "in-progress" && activityCore.cleanId(n.noteId) &&
        (!n.resourceType || n.resourceType === "note"))
      .sort((a, b) => (core.toMillis(b.lastOpenedAt ?? b.updatedAt) ?? 0) - (core.toMillis(a.lastOpenedAt ?? a.updatedAt) ?? 0))
      .slice(0, 5);
  if (open.length) {
    const snaps = await settle(db.getAll(...open.map((n) => db.collection("lessons").doc(n.noteId))), [], "lessons", uid);
    const byId = new Map(snaps.filter((s) => s.exists).map((s) => [s.id, s.data() || {}]));
    for (const n of open) n.lesson = byId.get(n.noteId) || null;
  }
  const summary = activityCore.summarizeLearner({stats, notes, topics, now});
  return {hook: activityCore.pickLearnerHook(summary), basedOn: activityCore.learnerBasedOn(summary)};
}

/** A teacher's own activity: what they made in the studios, and their registers. */
async function loadTeacherActivity(db, uid) {
  const [generations, registers] = await Promise.all([
    settle(rows(db.collection("aiGenerations").where("ownerUid", "==", uid)
        .orderBy("createdAt", "desc").limit(activityCore.GENERATION_LIMIT)), [], "generations", uid),
    settle(rows(db.collection("classRegisters").where("teacherUid", "==", uid).where("status", "==", "active")
        .orderBy("updatedAt", "desc").limit(activityCore.REGISTER_LIMIT)), [], "registers", uid),
  ]);
  const summary = activityCore.summarizeTeacher({generations, registers});
  return {hook: activityCore.pickTeacherHook(summary), basedOn: activityCore.teacherBasedOn(summary)};
}

async function loadActivity(db, {uid, role, now}) {
  try {
    if (role === "learner") return await loadLearnerActivity(db, uid, now);
    if (role === "teacher") return await loadTeacherActivity(db, uid);
  } catch (err) {
    console.warn("[emailAgent] activity failed", uid, clamp(err));
  }
  return {hook: null, basedOn: []};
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
 * Holiday greetings: close the ones whose day has passed, then write the ones
 * that are due. Counts go into `summary`; nothing is ever sent from here.
 */
async function draftHolidayGreetings({db, now, createdBy, summary}) {
  // A greeting nobody approved in time must not sit there inviting a late
  // send. (Approve refuses it as well, see sendGroupDraft.)
  try {
    const snap = await db.collection(DRAFTS).where("kind", "==", "holiday").get();
    for (const d of snap.docs) {
      const draft = d.data() || {};
      if (!holidays.isHolidayOver(draft.holiday && draft.holiday.to, now)) continue;
      const ref = db.collection(DRAFTS).doc(d.id);
      const stuck = core.isStuckSending(draft, now.getTime());
      if (draft.status === "pending" || (draft.status === "partial" && !(draft.sentCount > 0))) {
        await ref.update({status: "skipped", skipReason: "holiday-over", decidedAt: FieldValue.serverTimestamp()});
      } else if (draft.status === "partial" || stuck) {
        // Some people have it, so it goes under Sent, marked as cut short.
        await ref.update({status: "sent", endedEarly: true, sentAt: draft.decidedAt || draft.approvedAt || null});
      }
    }
  } catch (err) {
    summary.errors.push({stage: "holiday-close", message: clamp(err)});
  }

  for (const holiday of holidays.holidaysDue(now)) {
    for (const group of holidays.GROUPS) {
      try {
        const ref = db.collection(DRAFTS).doc(holidays.holidayDraftId(holiday, group));
        // Looked up first, so the group is only counted once per greeting.
        if ((await ref.get()).exists) {
          summary.alreadyDrafted += 1;
          continue;
        }
        const {audience} = core.normalizeAudience({type: "group", group});
        const counts = countGroup(await loadGroup(db, audience));
        if (!counts.canEmail) {
          summary.skipped["holiday:nobody-to-email"] = (summary.skipped["holiday:nobody-to-email"] || 0) + 1;
          continue;
        }
        await ref.create({
          kind: "holiday",
          holiday: {key: holiday.key, name: holiday.name, from: holiday.from, to: holiday.to},
          role: audience.role,
          audience,
          to: core.audienceLabel(audience),
          name: core.audienceLabel(audience),
          ...holidays.buildHolidayDraft(holiday, group),
          recipientCount: counts.canEmail,
          leftOutCount: counts.inGroup - counts.canEmail,
          sentCount: 0,
          status: "pending",
          mode: "manual",
          createdBy,
          createdAt: FieldValue.serverTimestamp(),
        });
        summary.drafted += 1;
        summary.holidayDrafted = (summary.holidayDrafted || 0) + 1;
      } catch (err) {
        if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) summary.alreadyDrafted += 1;
        else summary.errors.push({stage: `holiday-${group}`, message: clamp(err)});
      }
    }
  }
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
 * @param {Function|null} [args.lastActive] (uids) => Map uid -> last-used ms.
 *   Needed for "we miss you"; without it that stage is not run.
 */
async function runEmailDrafter({db, now = new Date(), autoSend, mailer, createdBy = "posta", lastActive = null}) {
  const summary = {considered: 0, drafted: 0, alreadyDrafted: 0, skipped: {}, sent: 0, failed: 0,
    autoSend: !!autoSend, errors: []};
  const skip = (reason) => {
    summary.skipped[reason] = (summary.skipped[reason] || 0) + 1;
  };
  const nowMs = now.getTime();
  const candidates = [];

  // Holiday greetings first, so the run cap never pushes them out: they are
  // no use a day late.
  await draftHolidayGreetings({db, now, createdBy, summary});

  // 0. One-off, until the end of December 2026: people whose payment failed
  //    while Lenco blocked us (11–14 Dec) and who have not paid since. First,
  //    so the run cap never pushes them out. Always Manual (see below).
  if (core.isPaymentFixedOpen(now)) {
    try {
      const snap = await db.collection("payments")
          .where("createdAt", ">=", Timestamp.fromMillis(core.PAYMENT_OUTAGE.startMs))
          .limit(PAYMENTS_SCAN_LIMIT)
          .get();
      const rows = [];
      snap.forEach((d) => rows.push(d.data() || {}));
      const people = core.paymentFixedPeople(rows, now);
      const users = await loadUsersByIds(db, people.map((p) => p.uid));
      for (const p of people) {
        const u = users.get(p.uid);
        if (!u) {
          skip("no-profile");
          continue;
        }
        if (core.hasActivePlan(u, now)) {
          skip("paymentfixed:has-plan");
          continue;
        }
        candidates.push({uid: p.uid, user: u, kind: "paymentfixed",
          details: {failedOn: p.failedOn, planName: p.planName}});
      }
    } catch (err) {
      summary.errors.push({stage: "paymentfixed-query", message: clamp(err)});
    }
  }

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

  // 3. Teacher feedback — once, 7–13 days after sign-up, and not within a
  //    few days of another Posta email (it is tried again the next day).
  try {
    const snap = await db.collection("users")
        .where("createdAt", ">=", Timestamp.fromMillis(nowMs - core.FEEDBACK_MAX_DAYS * MS_PER_DAY))
        .where("createdAt", "<=", Timestamp.fromMillis(nowMs - core.FEEDBACK_MIN_DAYS * MS_PER_DAY))
        .limit(USERS_SCAN_LIMIT)
        .get();
    const due = [];
    snap.forEach((d) => {
      const u = d.data() || {};
      if (core.isFeedbackDue(u, now)) due.push({uid: d.id, user: u});
    });
    for (const t of due) {
      const drafts = await draftsForUid(db, t.uid);
      if (drafts.some((d) => d.kind === "feedback")) {
        summary.alreadyDrafted += 1;
        continue;
      }
      if (core.hasRecentDraft(drafts, now, core.FEEDBACK_QUIET_DAYS)) {
        skip("emailed-recently");
        continue;
      }
      candidates.push({uid: t.uid, user: t.user, kind: "feedback"});
    }
  } catch (err) {
    summary.errors.push({stage: "feedback-query", message: clamp(err)});
  }

  // 4. Teacher "we miss you" — the app not used for a while. Needs the
  //    activity reader; at most MISSYOU_MAX_PER_RUN a run.
  if (typeof lastActive === "function") {
    try {
      const snap = await db.collection("users")
          .where("role", "==", "teacher")
          .limit(TEACHER_SCAN_LIMIT)
          .get();
      const oldEnough = [];
      snap.forEach((d) => {
        const u = d.data() || {};
        const created = core.toMillis(u.createdAt);
        if (u.role === "teacher" && created !== null &&
            nowMs - created >= core.MISSYOU_MIN_ACCOUNT_DAYS * MS_PER_DAY) {
          oldEnough.push({uid: d.id, user: u});
        }
      });
      const activity = await lastActive(oldEnough.map((t) => t.uid));
      let picked = 0;
      for (const t of oldEnough) {
        if (picked >= core.MISSYOU_MAX_PER_RUN) {
          skip("missyou-run-cap");
          continue;
        }
        const lastMs = activity.get(t.uid);
        // The cheap checks first, so only real candidates cost a read.
        const pre = core.checkMissYou(t.user, {lastActiveMs: lastMs ?? null, drafts: [], now});
        if (!pre.ok) {
          if (pre.reason !== "still-active") skip(`missyou:${pre.reason}`);
          continue;
        }
        const drafts = await draftsForUid(db, t.uid);
        const m = core.checkMissYou(t.user, {lastActiveMs: lastMs, drafts, now});
        if (!m.ok) {
          skip(`missyou:${m.reason}`);
          continue;
        }
        picked += 1;
        candidates.push({uid: t.uid, user: t.user, kind: "missyou",
          details: {lastActivityDate: core.ymd(lastMs), idleDays: m.idleDays}});
      }
    } catch (err) {
      summary.errors.push({stage: "missyou-query", message: clamp(err)});
    }
  }

  // 5. Learner reminder — Anchor's lapsed-but-engaged cohort.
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

    const details = c.details ? c.details : c.lapse ? {
      daysInactive: c.lapse.daysInactive,
      examsCompleted: c.lapse.examsCompleted,
      bestPercentage: c.lapse.bestPercentage,
      lastActivityDate: c.lapse.lastActivityDate || null,
    } : {};
    const id = core.draftIdFor({kind: c.kind, role: check.role, uid: c.uid,
      lastActivityDate: details.lastActivityDate});

    // Already drafted (an earlier run): skip before reading any activity.
    try {
      const existing = await db.collection(DRAFTS).doc(id).get();
      if (existing.exists) {
        summary.alreadyDrafted += 1;
        continue;
      }
    } catch {
      // Fall through: create() below refuses a duplicate anyway.
    }

    // What this person actually did, so the email can talk about it. No
    // useful activity → no hook → the general email, as before. Only the
    // welcome and reminder emails use it; feedback and "we miss you" keep
    // their own text, so they skip the reads.
    const personal = c.kind === "welcome" || c.kind === "reminder";
    const activity = personal ? await loadActivity(db, {uid: c.uid, role: check.role, now}) :
      {hook: null, basedOn: []};
    const {subject, text} = core.buildDraft({kind: c.kind, role: check.role,
      displayName: c.user.displayName, details, sendTo: check.sendTo, activity: activity.hook});
    if (activity.hook) summary.personalised = (summary.personalised || 0) + 1;

    try {
      await db.collection(DRAFTS).doc(id).create({
        uid: c.uid,
        role: check.role,
        kind: c.kind,
        sendTo: check.sendTo || "self",
        to: check.email,
        name: core.firstName(c.user.displayName) || null,
        subject,
        text,
        details,
        // For the admin page only ("Why this email"): the activity the email
        // was written from, and the one thing it talks about.
        activity: activity.hook || null,
        basedOn: activity.basedOn.slice(0, 6),
        status: "pending",
        // The one-off payment emails always wait for an admin's Approve.
        mode: autoSend && c.kind !== "paymentfixed" ? "auto" : "manual",
        createdBy,
        createdAt: FieldValue.serverTimestamp(),
        unsubscribeToken: crypto.randomBytes(24).toString("hex"),
      });
      summary.drafted += 1;
      if (c.kind !== "paymentfixed") created.push(id);
    } catch (err) {
      // 6 = ALREADY_EXISTS: this person already has this email drafted.
      if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) {
        summary.alreadyDrafted += 1;
      } else {
        summary.errors.push({stage: "create", message: clamp(err)});
      }
    }
  }

  // 6. Newsletter welcome — people who signed up in the landing page's
  //    newsletter box in the last WELCOME_WINDOW_DAYS. Always Manual: anyone
  //    can type any address into a public form, so an admin approves each
  //    one (core.autoSendAllowed). One welcome per address, ever.
  try {
    const snap = await db.collection(SUBSCRIBERS)
        .where("createdAt", ">=", Timestamp.fromMillis(nowMs - core.WELCOME_WINDOW_DAYS * MS_PER_DAY))
        .limit(USERS_SCAN_LIMIT)
        .get();
    const due = [];
    snap.forEach((d) => {
      const sub = d.data() || {};
      if (core.isNewsletterWelcomeDue(sub, now)) due.push(sub);
    });
    for (const sub of due) {
      if (summary.drafted >= core.MAX_DRAFTS_PER_RUN) {
        skip("run-cap-reached");
        continue;
      }
      summary.considered += 1;
      const check = core.checkSubscriber(sub);
      const id = core.newsletterWelcomeDraftId(check.email);
      const {subject, text} = core.buildNewsletterWelcome();
      try {
        await db.collection(DRAFTS).doc(id).create({
          role: core.SUBSCRIBER_ROLE,
          kind: "newsletterwelcome",
          sendTo: "subscriber",
          to: check.email,
          name: null,
          subject,
          text,
          details: {},
          activity: null,
          basedOn: [],
          status: "pending",
          mode: "manual",
          createdBy,
          createdAt: FieldValue.serverTimestamp(),
          unsubscribeToken: crypto.randomBytes(24).toString("hex"),
        });
        summary.drafted += 1;
      } catch (err) {
        if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) {
          summary.alreadyDrafted += 1;
        } else {
          summary.errors.push({stage: "newsletter-create", message: clamp(err)});
        }
      }
    }
  } catch (err) {
    summary.errors.push({stage: "newsletter-query", message: clamp(err)});
  }

  if (autoSend && created.length) {
    if (!mailer) {
      summary.errors.push({stage: "auto-send", message: "Email is not set up on the server, so nothing was sent. This needs a technical fix."});
    } else {
      for (const id of created) {
        const r = await sendDraft({db, id, mailer, approvedBy: "auto",
          lastActive: lastActive || authLastActive, now: () => now});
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
 * Auto mode sends the drafts itself, so there is nothing to wait on, except a
 * holiday greeting: that always waits for Approve, and only until its day.
 * Best-effort: never throws back into the run.
 */
async function notifyAdminsOfWaitingDrafts({db, summary, autoSend, notify, now = new Date()}) {
  const waiting = autoSend ? summary && summary.holidayDrafted : summary && summary.drafted;
  if (!(waiting > 0)) return {notified: false};
  let count = waiting;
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
    // opsHeartbeat reads this one: a run an admin starts by hand must not hide
    // a timetable that has stopped.
    ...(by === "schedule" ? {lastScheduledRunAt: FieldValue.serverTimestamp()} : {}),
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
      db, autoSend, mailer: autoSend ? createMailer(secrets) : null, createdBy: "posta", lastActive: authLastActive,
    });
    await recordRun(db, summary, "schedule");
    await notifyAdminsOfWaitingDrafts({db, summary, autoSend});
    console.log("[emailAgent] done", summary);
  };
}

// ── manageEmailDrafts ──────────────────────────────────────────────────────

const REASON_MESSAGES = {
  "not-found": "That email draft no longer exists.",
  "bad-action": "That did not work. Refresh the page and try again.",
  "empty-subject": "The subject is empty.",
  "empty-text": "The email text is empty.",
  "subject-too-long": `The subject is longer than ${core.SUBJECT_MAX} characters.`,
  "text-too-long": `The email is longer than ${core.BODY_MAX} characters.`,
  "subject-has-newline": "The subject must be one line.",
  "bad-audience": "Choose who the email is for.",
  "nobody-to-email": "Nobody in that group can get email right now (turned off email, under 18 without a parent's consent, or no address).",
  "too-many-recipients": `That group has more than ${core.GROUP_MAX} people. Choose a smaller group.`,
  "not-a-group-email": "That is not a group email.",
  "group-one-at-a-time": "A group email is sent on its own. Open it and press Approve & send.",
  "opted-out": "They turned off email.",
  "minor-without-guardian-consent": "They are under 18 and a parent has not given consent.",
  "no-email": "That account has no email address.",
  "no-profile": "That account no longer exists.",
  "suspended": "That account is suspended.",
  "teachers-only": "Feedback and \"we miss you\" emails go to teachers only.",
  "came-back": "They have used ZedExams again since this was written, so it was not sent.",
  "activity-check-failed": "Could not check when they last used ZedExams. Try again.",
  "not-learner-or-teacher": "You can only write to learners and teachers here.",
  "report-not-found": "That message no longer exists.",
  "child-safety-no-email": "Child safety reports are not answered by email from here.",
  "report-has-no-email": "That message has no email address to reply to.",
  "recipient-changed": "The email address changed. Reload the page and check it.",
  "not-account-email": "That is not the email of the account that wrote this, so no reply was sent.",
  "reply-already-sending": "A reply to this message is already being sent.",
  "holiday-over": "That holiday has passed, so this greeting can no longer be sent.",
  "needs-approve": "This email waits for an admin to approve it.",
  "unsubscribed": "They unsubscribed from the newsletter.",
  "not-subscribed": "That address is no longer on the newsletter list.",
};

/** The sign-in email of an account, or null when the account is gone. */
async function accountEmail(uid) {
  if (!uid) return null;
  const {getAuth} = require("firebase-admin/auth");
  try {
    return (await getAuth().getUser(uid)).email || null;
  } catch (err) {
    if (err && err.code === "auth/user-not-found") return null;
    throw err;
  }
}

function reasonMessage(reason) {
  if (REASON_MESSAGES[reason]) return REASON_MESSAGES[reason];
  if (String(reason).startsWith("already-")) return `This email was already ${String(reason).slice(8)}.`;
  console.warn("[emailAgent] refused", reason);
  return "That could not be done. Refresh the page and try again.";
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
  if (!mailer) throw new HttpsError("failed-precondition", "Email is not set up on the server, so nothing was sent. This needs a technical fix.");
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
    const r = await approveDraft({db, id, mailer: requireMailer(secrets), approvedBy: actor.uid, edits});
    if (r.status === "refused") throw new HttpsError("failed-precondition", reasonMessage(r.reason));
    return r;
  }

  if (op === "approveMany") {
    const ids = Array.isArray(data.ids) ? data.ids.slice(0, MAX_BULK).map(cleanId) : [];
    if (!ids.length) throw new HttpsError("invalid-argument", "Pick at least one draft.");
    const mailer = requireMailer(secrets);
    const results = {};
    for (const id of ids) {
      const snap = await db.collection(DRAFTS).doc(id).get();
      const draft = snap.exists ? snap.data() : null;
      if (draft && draft.audience && draft.audience.type === "group") {
        results[id] = {status: "refused", reason: "group-one-at-a-time"};
        continue;
      }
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
      text: core.renderText(text, testToken, draft.sendTo),
      html: core.renderHtml(text, testToken, draft.sendTo),
    });
    return {status: "sent-to-you", to};
  }

  if (op === "replyToReport") {
    // A reply typed in /admin/reports, sent to the person who wrote the
    // report, or in /admin/feedback (kind "feedback") to the person who made
    // the suggestion. See ./reportReply.js for the checks.
    const id = cleanId(data.id);
    const kind = data.kind === "feedback" ? "feedback" : "report";
    const r = await sendReportReply({
      db, id, text: data.text, to: data.to, mailer: requireMailer(secrets), sentBy: actor.uid,
      kind, accountEmail,
    });
    if (r.status === "refused") throw new HttpsError("failed-precondition", reasonMessage(r.reason));
    if (r.status === "failed") throw new HttpsError("unavailable", "The email could not be sent. Try again in a moment.");
    return r;
  }

  if (op === "findRecipients") {
    return {results: await searchRecipients(db, data.query)};
  }

  if (op === "previewAudience") {
    const a = core.normalizeAudience(data.audience);
    if (!a.ok || a.audience.type !== "group") throw new HttpsError("invalid-argument", reasonMessage("bad-audience"));
    let members;
    try {
      members = await loadGroup(db, a.audience);
    } catch (err) {
      throw new HttpsError("failed-precondition", reasonMessage(err.reason || clamp(err)));
    }
    return {label: core.audienceLabel(a.audience), ...countGroup(members)};
  }

  if (op === "compose") {
    let r;
    try {
      r = await composeEmail({db, actor, data});
    } catch (err) {
      if (err && err.reason) throw new HttpsError("failed-precondition", reasonMessage(err.reason));
      throw err;
    }
    if (!r.ok) throw new HttpsError("failed-precondition", reasonMessage(r.reason));
    return {id: r.id, recipients: r.recipients};
  }

  if (op === "draftNow") {
    const control = await readControl(db);
    if (control.paused === true) throw new HttpsError("failed-precondition", "The email writer is paused, so no new emails were written.");
    const autoSend = core.isAutoSendOn(control);
    const summary = await runEmailDrafter({
      db, autoSend, mailer: autoSend ? requireMailer(secrets) : null, createdBy: actor.uid, lastActive: authLastActive,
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
  if (!record || (!record.uid && !record.subscriberEmail)) {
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
  if (!record.uid && record.subscriberEmail) {
    // A newsletter subscriber: take them off the list. update(), not set(),
    // so a list entry deleted since is not brought back.
    const subRef = db.collection(SUBSCRIBERS).doc(String(record.subscriberEmail));
    const sub = await subRef.get();
    if (sub.exists) {
      await subRef.update({unsubscribedAt: FieldValue.serverTimestamp(), unsubscribedVia: "email-link"});
    }
    await ref.set({usedAt: FieldValue.serverTimestamp()}, {merge: true});
    res.status(200).send(unsubscribePage("done"));
    return;
  }
  // update(), not set(merge): a token whose account has since been deleted
  // must not bring back a stub users/{uid} doc. Nothing to switch off then.
  const userRef = db.collection("users").doc(record.uid);
  const user = await userRef.get();
  if (user.exists) {
    if (record.sendTo === "parent") {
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
  draftIncidentEmails,
  // Exposed for tests.
  _internal: {runEmailDrafter, loadActivity, sendDraft, handleUnsubscribe, notifyAdminsOfWaitingDrafts, lusakaDay,
    composeEmail, sendGroupDraft, approveDraft, searchRecipients, loadGroup, countGroup, authLastActive,
    loadSubscribers, readControl},
};
