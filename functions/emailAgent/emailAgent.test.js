/**
 * Posta (email agent) — drafting and sending against an in-memory Firestore.
 *
 * What this pins:
 *   • Manual mode drafts and sends NOTHING;
 *   • Auto mode sends only what it may, and only once;
 *   • a second run drafts nothing new (idempotent ids);
 *   • at send time the person is re-checked — someone who unsubscribed after
 *     the draft was written is skipped, not emailed;
 *   • a draft can only be sent once, even if Approve is pressed twice.
 * No real email is sent: the mailer is a fake that records messages.
 *
 *   node functions/emailAgent/emailAgent.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");

/** True when `line` is exactly one of the text's lines. */
const hasLine = (text, line) => text.split("\n").includes(line);

// CI's coverage job runs with ROOT deps only, where firebase-functions is not
// installed. The module needs just HttpsError from it, so stub that shape
// (as aiService.test.js does) instead of requiring the runtime.
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return origLoad.call(this, request, ...rest);
};

const {Timestamp} = require("firebase-admin/firestore");
const {_internal} = require("./index");
const core = require("./emailAgentCore");
const {runEmailDrafter, sendDraft, handleUnsubscribe, notifyAdminsOfWaitingDrafts, lusakaDay,
  composeEmail, sendGroupDraft, approveDraft, searchRecipients} = _internal;

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

const NOW = new Date("2026-12-13T08:00:00Z");
const DAY = 86400000;
const ts = (daysAgo) => Timestamp.fromMillis(NOW.getTime() - daysAgo * DAY);
const ymd = (daysAgo) => new Date(NOW.getTime() - daysAgo * DAY).toISOString().slice(0, 10);

function ms(v) {
  if (v && typeof v.toMillis === "function") return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return v;
}

function isSentinel(v, name) {
  return v && typeof v === "object" && v.constructor && v.constructor.name === name;
}

function applyPatch(root, patch) {
  for (const [rawKey, v] of Object.entries(patch)) {
    // update() takes dotted field paths ("a.b.c"); walk down to the parent.
    const parts = rawKey.split(".");
    const k = parts.pop();
    let target = root;
    for (const p of parts) target = target[p] = (target[p] && typeof target[p] === "object") ? target[p] : {};
    if (isSentinel(v, "DeleteTransform")) delete target[k];
    else if (isSentinel(v, "ServerTimestampTransform")) target[k] = Timestamp.fromMillis(NOW.getTime());
    else target[k] = v;
  }
}

function deepMerge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === "object" && !Array.isArray(v) && !v.constructor?.name?.endsWith("Transform") &&
        !(v instanceof Timestamp)) {
      target[k] = deepMerge(target[k] && typeof target[k] === "object" ? target[k] : {}, v);
    } else {
      applyPatch(target, {[k]: v});
    }
  }
  return target;
}

function fakeDb(seed) {
  const store = {};
  for (const [col, docs] of Object.entries(seed)) store[col] = {...docs};
  const colOf = (name) => (store[name] = store[name] || {});

  function docRef(col, id) {
    return {
      id,
      _col: col,
      async get() {
        const d = colOf(col)[id];
        return {id, exists: !!d, data: () => (d ? JSON.parse(JSON.stringify(d)) && d : undefined)};
      },
      async create(data) {
        if (colOf(col)[id]) {
          const e = new Error("already exists");
          e.code = 6;
          throw e;
        }
        colOf(col)[id] = {};
        applyPatch(colOf(col)[id], data);
      },
      async update(patch) {
        if (!colOf(col)[id]) throw new Error("no doc");
        applyPatch(colOf(col)[id], patch);
      },
      async set(data, opts) {
        if (opts && opts.merge) colOf(col)[id] = deepMerge(colOf(col)[id] || {}, data);
        else {
          colOf(col)[id] = {};
          applyPatch(colOf(col)[id], data);
        }
      },
    };
  }

  function query(col, filters = [], max = Infinity) {
    return {
      where(field, op, value) {
        return query(col, [...filters, {field, op, value}], max);
      },
      orderBy() {
        return query(col, filters, max);
      },
      limit(n) {
        return query(col, filters, n);
      },
      async get() {
        const docs = Object.entries(colOf(col)).filter(([, d]) => filters.every(({field, op, value}) => {
          const a = ms(d[field]);
          const b = ms(value);
          if (a === undefined || a === null) return false;
          if (op === ">=") return a >= b;
          if (op === "<=") return a <= b;
          if (op === ">") return a > b;
          if (op === "==") return a === b;
          throw new Error(`op ${op}`);
        })).slice(0, max).map(([id, d]) => ({id, data: () => d}));
        return {docs, empty: !docs.length, forEach: (fn) => docs.forEach(fn)};
      },
    };
  }

  return {
    store,
    collection(name) {
      return {...query(name), doc: (id) => docRef(name, id)};
    },
    async getAll(...refs) {
      return Promise.all(refs.map((r) => r.get()));
    },
    async runTransaction(fn) {
      return fn({
        get: (ref) => ref.get(),
        update: (ref, patch) => applyPatch(colOf(ref._col)[ref.id], patch),
      });
    },
  };
}

function fakeMailer({failFor = []} = {}) {
  const sent = [];
  return {
    sent,
    from: "\"ZedExams\" <hello@zedexams.com>",
    async send(msg) {
      if (failFor.includes(msg.to)) throw new Error("SMTP said no");
      sent.push(msg);
    },
  };
}

function seed() {
  return {
    users: {
      newLearner: {role: "learner", email: "adult@example.com", isMinor: false, displayName: "Mutale Phiri", createdAt: ts(2)},
      // A child whose parent was reached on WhatsApp and has no linked
      // parent account: no address for a parent, so nothing is drafted.
      newMinor: {role: "learner", email: "kid@example.com", isMinor: true, displayName: "Kid One",
        guardian: {consentStatus: "pending", channel: "whatsapp", contact: "+260971234567"}, createdAt: ts(1)},
      // A child who named a parent's EMAIL for consent: the parent is written to.
      newMinorOk: {role: "learner", email: "kid2@example.com", isMinor: true, displayName: "Natasha Zulu",
        guardian: {consentStatus: "granted", channel: "email", contact: "parent2@example.com"}, createdAt: ts(3)},
      // A child with a linked parent account: that parent's email is used.
      newMinorLinked: {role: "learner", email: "kid3@example.com", isMinor: true, displayName: "Musonda",
        guardian: {consentStatus: "pending", channel: "whatsapp", contact: "+260977000000"}, createdAt: ts(2)},
      // A parent who declined the account: never written to.
      deniedMinor: {role: "learner", email: "kid4@example.com", isMinor: true,
        guardian: {consentStatus: "denied", channel: "email", contact: "denied@example.com"}, createdAt: ts(2)},
      newTeacher: {role: "teacher", email: "teacher@example.com", displayName: "Mrs Banda", createdAt: ts(5)},
      optedOut: {role: "teacher", email: "no@example.com", createdAt: ts(1), notificationPrefs: {channels: {email: false}}},
      oldTeacher: {role: "teacher", email: "old@example.com", createdAt: ts(20)},
      veryOldTeacher: {role: "teacher", email: "veryold@example.com", createdAt: ts(200)},
      lapsedLearner: {role: "learner", email: "lapsed@example.com", isMinor: false, displayName: "Bwalya", createdAt: ts(300)},
      admin: {role: "admin", email: "boss@example.com", createdAt: ts(1)},
    },
    parentLinks: {
      p1_newMinorLinked: {learnerUid: "newMinorLinked", parentUid: "p1", parentEmail: "linked@example.com", status: "active"},
      p9_newMinor: {learnerUid: "newMinor", parentUid: "p9", parentEmail: "unlinked@example.com", status: "revoked"},
    },
    learnerStats: {
      lapsedLearner: {lastActivityDate: ymd(20), examsCompleted: 9, bestPercentage: 74, longestStreak: 5},
    },
  };
}

(async () => {
  console.log("emailAgent (drafting + sending)");

  await test("Manual: drafts the right people and sends nothing", async () => {
    const db = fakeDb(seed());
    const mailer = fakeMailer();
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer});
    const drafts = db.store.emailDrafts;
    assert.deepEqual(Object.keys(drafts).sort(), [
      "reminder_learner_lapsedLearner_" + ymd(20),
      "reminder_teacher_oldTeacher",
      "welcome_newLearner",
      "welcome_newMinorLinked",
      "welcome_newMinorOk",
      "welcome_newTeacher",
    ]);
    // Children's emails go to their parents, worded for parents.
    assert.equal(drafts.welcome_newMinorOk.to, "parent2@example.com");
    assert.equal(drafts.welcome_newMinorOk.sendTo, "parent");
    assert.match(drafts.welcome_newMinorOk.subject, /Natasha has joined ZedExams/);
    assert.equal(drafts.welcome_newMinorLinked.to, "linked@example.com");
    assert.equal(drafts.welcome_newLearner.sendTo, "self");
    for (const d of Object.values(drafts)) {
      assert.equal(d.status, "pending");
      assert.equal(d.mode, "manual");
      assert.match(d.unsubscribeToken, /^[a-f0-9]{48}$/);
    }
    assert.equal(mailer.sent.length, 0);
    assert.equal(s.sent, 0);
    assert.equal(s.skipped["no-parent-email"], 1, "a revoked parent link does not count");
    assert.equal(s.skipped["parent-declined-account"], 1);
    assert.equal(s.skipped["opted-out"], 1);
    assert.equal(s.skipped["not-learner-or-teacher"], 1);
    assert.ok(drafts["reminder_learner_lapsedLearner_" + ymd(20)].text.includes("9 quizzes and exams"));
  });

  await test("a second run drafts nothing new", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    assert.equal(s.drafted, 0);
    assert.equal(s.alreadyDrafted, 6);
  });

  await test("drafts talk about what each person did, and say why on the draft", async () => {
    const base = seed();
    base.noteProgress = {
      newMinorOk_g7sci31: {uid: "newMinorOk", noteId: "g7sci31", status: "in-progress", step: 3, maxStep: 5,
        lastOpenedAt: ts(1), title: "typed by the learner"},
      // Someone else's progress is never read into Natasha's email.
      other_g7sci32: {uid: "someoneElse", noteId: "g7sci32", status: "in-progress", step: 1, maxStep: 5},
    };
    base.lessons = {
      g7sci31: {title: "Separating substances", subject: "Science", isPublished: true},
      g7sci32: {title: "Water supply", subject: "Science", isPublished: true},
    };
    base.learnerTopicStats = {
      lapsedLearner_fr: {learnerId: "lapsedLearner", topic: "Fractions", subject: "Mathematics", seen: 10, wrong: 7},
    };
    base.aiGenerations = {
      g1: {ownerUid: "oldTeacher", tool: "lesson_plan", status: "complete", createdAt: ts(3),
        inputs: {grade: "5", subject: "Science", topic: "Photosynthesis"}},
    };
    const db = fakeDb(base);
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const drafts = db.store.emailDrafts;

    const parent = drafts.welcome_newMinorOk;
    assert.equal(parent.to, "parent2@example.com");
    assert.match(parent.text, /Natasha is 60% of the way through the Science note "Separating substances"/);
    // Exact whole-line match (not a substring check): the note link sits on its own line.
    assert.ok(hasLine(parent.text, "https://zedexams.com/notes/g7sci31"), "links to the note on its own line");
    assert.doesNotMatch(parent.text, /Water supply|typed by the learner/);
    assert.equal(parent.activity.type, "note");

    const lapsed = drafts["reminder_learner_lapsedLearner_" + ymd(20)];
    assert.equal(lapsed.subject, "A quick practice on Fractions");
    assert.match(lapsed.text, /9 quizzes and exams/);
    assert.ok(lapsed.basedOn.some((l) => /Most missed topic: Fractions/.test(l)));

    const teacher = drafts.reminder_teacher_oldTeacher;
    assert.equal(teacher.subject, "A test to go with your lesson plan");
    assert.match(teacher.text, /lesson plan for Grade 5 Science: Photosynthesis/);
    assert.ok(teacher.basedOn.includes("No class register yet"));

    // Nothing on record → the general email, with the reason shown.
    assert.equal(drafts.welcome_newTeacher.subject, "Welcome to ZedExams for teachers");
    assert.match(drafts.welcome_newTeacher.text, /Here is what you can do straight away/);
    assert.equal(drafts.welcome_newTeacher.activity, null);
    assert.ok(s.personalised >= 3);
    for (const d of Object.values(drafts)) assert.equal(d.status, "pending", "still waits for Approve");
  });

  await test("a read that fails after the claim leaves the draft failed, and it can be approved again", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    const realCollection = db.collection.bind(db);
    db.collection = (name) => name === "users" ?
      {doc: () => ({get: async () => Promise.reject(new Error("unavailable"))})} : realCollection(name);
    const first = await sendDraft({db, id: "welcome_newLearner", mailer, approvedBy: "a1", now: () => NOW});
    assert.equal(first.status, "failed");
    assert.equal(db.store.emailDrafts.welcome_newLearner.status, "failed");
    assert.equal(mailer.sent.length, 0);
    db.collection = realCollection;
    const again = await sendDraft({db, id: "welcome_newLearner", mailer, approvedBy: "a1", now: () => NOW});
    assert.equal(again.status, "sent");
    assert.equal(mailer.sent.length, 1);
  });

  await test("an email that went out is never marked failed because recording it failed", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    const realCollection = db.collection.bind(db);
    db.collection = (name) => name !== "emailDrafts" ? realCollection(name) : {
      doc: (id) => ({...realCollection(name).doc(id), update: async () => Promise.reject(new Error("unavailable"))}),
    };
    const r = await sendDraft({db, id: "welcome_newLearner", mailer, approvedBy: "a1", now: () => NOW});
    assert.equal(r.status, "sent");
    assert.equal(mailer.sent.length, 1);
    assert.equal(db.store.emailDrafts.welcome_newLearner.status, "sending");
  });

  await test("a failed activity read still drafts the general email", async () => {
    const db = fakeDb(seed());
    const realCollection = db.collection.bind(db);
    db.collection = (name) => {
      if (["noteProgress", "learnerTopicStats", "aiGenerations", "classRegisters"].includes(name)) {
        return {where() {
          return {limit: () => ({get: async () => Promise.reject(new Error("missing index"))}),
            where() {
              return this;
            }, orderBy() {
              return this;
            }};
        }};
      }
      return realCollection(name);
    };
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    assert.equal(s.drafted, 6);
    assert.match(db.store.emailDrafts.reminder_teacher_oldTeacher.text, /three things teachers find most useful/);
  });

  await test("Approve sends once, with the edits, the footer and the unsubscribe headers", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    const r = await sendDraft({db, id: "welcome_newTeacher", mailer, approvedBy: "admin1",
      edits: {subject: "Hello from ZedExams", text: "Hi Mrs Banda,\n\nWelcome!"}});
    assert.equal(r.status, "sent");
    assert.equal(mailer.sent.length, 1);
    const m = mailer.sent[0];
    assert.equal(m.to, "teacher@example.com");
    assert.equal(m.subject, "Hello from ZedExams");
    assert.ok(m.text.startsWith("Hi Mrs Banda,\n\nWelcome!"));
    assert.ok(m.text.includes("/api/email/unsubscribe?t="));
    assert.ok(m.headers["List-Unsubscribe"]);
    const d = db.store.emailDrafts.welcome_newTeacher;
    assert.equal(d.status, "sent");
    assert.equal(d.edited, true);
    assert.equal(d.approvedBy, "admin1");
    assert.equal(db.store.emailUnsubscribe[d.unsubscribeToken].uid, "newTeacher");

    const again = await sendDraft({db, id: "welcome_newTeacher", mailer, approvedBy: "admin1"});
    assert.equal(again.status, "refused");
    assert.equal(mailer.sent.length, 1, "pressing Approve twice must not send twice");
  });

  await test("someone who unsubscribed after the draft was written is skipped at send time", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    db.store.users.newLearner.notificationPrefs = {channels: {email: false}};
    const mailer = fakeMailer();
    const r = await sendDraft({db, id: "welcome_newLearner", mailer, approvedBy: "admin1"});
    assert.equal(r.status, "skipped");
    assert.equal(mailer.sent.length, 0);
    assert.equal(db.store.emailDrafts.welcome_newLearner.status, "skipped");
  });

  await test("a failed send is marked failed and can be retried", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const bad = fakeMailer({failFor: ["teacher@example.com"]});
    assert.equal((await sendDraft({db, id: "welcome_newTeacher", mailer: bad, approvedBy: "a"})).status, "failed");
    assert.equal(db.store.emailDrafts.welcome_newTeacher.status, "failed");
    const good = fakeMailer();
    assert.equal((await sendDraft({db, id: "welcome_newTeacher", mailer: good, approvedBy: "a"})).status, "sent");
    assert.equal(db.store.emailDrafts.welcome_newTeacher.error, undefined);
  });

  await test("Auto: drafts and sends the allowed ones straight away", async () => {
    const db = fakeDb(seed());
    const mailer = fakeMailer();
    const s = await runEmailDrafter({db, now: NOW, autoSend: true, mailer});
    assert.equal(s.sent, 6);
    assert.equal(mailer.sent.length, 6);
    assert.ok(!mailer.sent.some((m) => /^kid\d?@/.test(m.to)), "no child is ever emailed directly");
    assert.ok(!mailer.sent.some((m) => ["no@example.com", "boss@example.com", "denied@example.com"].includes(m.to)));
    const toParent = mailer.sent.find((m) => m.to === "parent2@example.com");
    assert.match(toParent.text, /your child has a ZedExams account/);
    for (const d of Object.values(db.store.emailDrafts)) {
      assert.equal(d.status, "sent");
      assert.equal(d.approvedBy, "auto");
      assert.equal(d.mode, "auto");
    }
    const s2 = await runEmailDrafter({db, now: NOW, autoSend: true, mailer});
    assert.equal(s2.sent, 0);
    assert.equal(mailer.sent.length, 6, "nobody is emailed twice");
  });

  await test("unsubscribe: opening the link changes nothing; pressing the button turns email off", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const token = db.store.emailDrafts.welcome_newLearner.unsubscribeToken;
    const other = db.store.emailDrafts.welcome_newTeacher.unsubscribeToken;
    // Tokens become live when an email is sent; seed them as if both were sent.
    db.store.emailUnsubscribe = {[token]: {uid: "newLearner"}, [other]: {uid: "newTeacher"}};
    const fakeRes = () => {
      const r = {code: 0, body: "", headers: {}};
      r.set = (k, val) => { r.headers[k] = val; return r; };
      r.status = (c) => { r.code = c; return r; };
      r.send = (b) => { r.body = b; return r; };
      return r;
    };
    const getRes = fakeRes();
    await handleUnsubscribe({method: "GET", query: {t: token}, headers: {}}, getRes, db);
    assert.equal(getRes.code, 200);
    assert.notEqual(db.store.users.newLearner.notificationPrefs?.channels?.email, false, "a GET must not unsubscribe");

    const postRes = fakeRes();
    await handleUnsubscribe({method: "POST", query: {}, body: {t: token}, headers: {}}, postRes, db);
    assert.equal(postRes.code, 200);
    assert.equal(db.store.users.newLearner.notificationPrefs.channels.email, false);

    const badRes = fakeRes();
    await handleUnsubscribe({method: "POST", query: {t: "nope"}, headers: {}}, badRes, db);
    assert.equal(badRes.code, 404);

    // A token whose account was deleted must not recreate a users doc.
    delete db.store.users.newTeacher;
    const goneRes = fakeRes();
    await handleUnsubscribe({method: "POST", query: {t: other}, headers: {}}, goneRes, db);
    assert.equal(goneRes.code, 200);
    assert.equal(db.store.users.newTeacher, undefined);
  });

  await test("admin bell: a Manual run that drafted tells admins how many wait", async () => {
    const sent = [];
    const notify = async (kind, data) => { sent.push({kind, data}); };
    const countDb = (n) => ({collection: () => ({where: () => ({count: () => ({get: async () => ({data: () => ({count: n})})})})})});
    const r = await notifyAdminsOfWaitingDrafts({db: countDb(7), summary: {drafted: 2}, autoSend: false, notify, now: NOW});
    assert.equal(r.notified, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].kind, "email_drafts_waiting");
    assert.equal(sent[0].data.count, 7, "the whole pending queue, not only this run");
    assert.equal(sent[0].data.runKey, "2026-12-13");

    sent.length = 0;
    const failing = {collection: () => ({where: () => ({count: () => ({get: async () => { throw new Error("offline"); }})})})};
    await notifyAdminsOfWaitingDrafts({db: failing, summary: {drafted: 3}, autoSend: false, notify, now: NOW});
    assert.equal(sent[0].data.count, 3, "falls back to this run's count");

    sent.length = 0;
    assert.equal((await notifyAdminsOfWaitingDrafts({db: countDb(4), summary: {drafted: 2}, autoSend: true, notify})).notified, false);
    assert.equal((await notifyAdminsOfWaitingDrafts({db: countDb(4), summary: {drafted: 0}, autoSend: false, notify})).notified, false);
    assert.equal(sent.length, 0, "Auto mode and empty runs stay quiet");

    const throwing = async () => { throw new Error("boom"); };
    const r2 = await notifyAdminsOfWaitingDrafts({db: countDb(1), summary: {drafted: 1}, autoSend: false, notify: throwing});
    assert.equal(r2.notified, false, "a notify failure never throws into the run");

    assert.equal(lusakaDay(new Date("2026-12-13T22:30:00Z")), "2026-12-14", "Lusaka is UTC+2");
  });

  await test("a parent's Stop link stops parent emails, without touching the child's own switch", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    assert.equal((await sendDraft({db, id: "welcome_newMinorOk", mailer, approvedBy: "a"})).status, "sent");
    const token = db.store.emailDrafts.welcome_newMinorOk.unsubscribeToken;
    assert.equal(db.store.emailUnsubscribe[token].sendTo, "parent");
    const res = {set() { return res; }, status(c) { res.code = c; return res; }, send() { return res; }};
    await handleUnsubscribe({method: "POST", query: {t: token}, headers: {}}, res, db);
    assert.equal(res.code, 200);
    assert.equal(db.store.users.newMinorOk.guardian.emailOptOut, true);
    assert.equal(db.store.users.newMinorOk.guardian.consentStatus, "granted", "consent is untouched");
    assert.equal(db.store.users.newMinorOk.notificationPrefs, undefined, "the child's switch is untouched");
    assert.equal(core.checkRecipient(db.store.users.newMinorOk, {kind: "reminder"}).reason, "parent-opted-out");
  });

  await test("a draft is not sent if the parent's address changed after it was written", async () => {
    const db = fakeDb(seed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    db.store.users.newMinorOk.guardian.contact = "someone-else@example.com";
    const mailer = fakeMailer();
    const r = await sendDraft({db, id: "welcome_newMinorOk", mailer, approvedBy: "a"});
    assert.equal(r.status, "skipped");
    assert.equal(r.reason, "recipient-changed");
    assert.equal(mailer.sent.length, 0);
  });

  // ── "Write email": emails an admin writes themselves ──────────────────

  function groupSeed(extraLearners = 0) {
    const s = seed();
    s.users.g7a = {role: "learner", grade: 7, isMinor: false, email: "g7a@example.com", displayName: "Ann"};
    s.users.g7b = {role: "learner", grade: "7", isMinor: false, email: "g7b@example.com", displayName: "Ben"};
    s.users.g7kid = {role: "learner", grade: 7, isMinor: true, guardian: {consentStatus: "pending"}, email: "g7kid@example.com"};
    s.users.g7off = {role: "learner", grade: 7, isMinor: false, email: "g7off@example.com",
      notificationPrefs: {channels: {email: false}}};
    s.users.g6 = {role: "learner", grade: 6, isMinor: false, email: "g6@example.com"};
    for (let i = 0; i < extraLearners; i += 1) {
      s.users[`bulk${i}`] = {role: "learner", grade: 9, isMinor: false, email: `bulk${i}@example.com`};
    }
    return s;
  }
  const ADMIN = {uid: "admin1", email: "boss@example.com"};

  await test("writing to one person saves a pending draft and sends nothing", async () => {
    const db = fakeDb(seed());
    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "user", uid: "newTeacher"}, subject: "Your SBA papers", text: "Hi Mrs Banda,\n\nThey are ready."}});
    assert.equal(r.ok, true);
    assert.match(r.id, /^custom_[a-f0-9]{20}$/);
    const d = db.store.emailDrafts[r.id];
    assert.equal(d.status, "pending");
    assert.equal(d.kind, "custom");
    assert.equal(d.to, "teacher@example.com");
    assert.equal(d.uid, "newTeacher");
    assert.equal(d.createdBy, "admin1");
    assert.match(d.unsubscribeToken, /^[a-f0-9]{48}$/);

    // Approve goes through the same send path: footer, unsubscribe, once only.
    const mailer = fakeMailer();
    assert.equal((await approveDraft({db, id: r.id, mailer, approvedBy: "admin1"})).status, "sent");
    assert.equal(mailer.sent.length, 1);
    assert.ok(mailer.sent[0].text.includes("/api/email/unsubscribe?t="));
    assert.equal((await approveDraft({db, id: r.id, mailer, approvedBy: "admin1"})).status, "refused");
    assert.equal(mailer.sent.length, 1);
  });

  await test("writing to someone who turned off email, or a minor without consent, is refused", async () => {
    const db = fakeDb(seed());
    const off = await composeEmail({db, actor: ADMIN, data: {audience: {type: "user", uid: "optedOut"}, subject: "a", text: "b"}});
    assert.deepEqual(off, {ok: false, reason: "opted-out"});
    const kid = await composeEmail({db, actor: ADMIN, data: {audience: {type: "user", uid: "newMinor"}, subject: "a", text: "b"}});
    assert.equal(kid.reason, "minor-without-guardian-consent");
    const admin = await composeEmail({db, actor: ADMIN, data: {audience: {type: "user", uid: "admin"}, subject: "a", text: "b"}});
    assert.equal(admin.reason, "not-learner-or-teacher");
    const empty = await composeEmail({db, actor: ADMIN, data: {audience: {type: "user", uid: "newTeacher"}, subject: "", text: "b"}});
    assert.equal(empty.reason, "empty-subject");
    assert.equal(db.store.emailDrafts, undefined, "nothing saved");
  });

  await test("a group email counts who can get it, then sends each one their own copy", async () => {
    const db = fakeDb(groupSeed());
    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "learners", grade: "7"}, subject: "Exams next week", text: "Good luck!"}});
    assert.equal(r.ok, true);
    assert.equal(r.recipients, 2, "grade 7 as a number and as a string; not the minor, not the opted-out");
    const d = db.store.emailDrafts[r.id];
    assert.equal(d.to, "All Grade 7 learners");
    assert.equal(d.leftOutCount, 2);
    assert.equal(d.uid, undefined, "a group draft names no single account");

    const mailer = fakeMailer();
    const res = await approveDraft({db, id: r.id, mailer, approvedBy: "admin1"});
    assert.equal(res.status, "sent");
    assert.deepEqual(mailer.sent.map((m) => m.to).sort(), ["g7a@example.com", "g7b@example.com"]);
    const links = mailer.sent.map((m) => m.headers["List-Unsubscribe"]);
    assert.notEqual(links[0], links[1], "everyone gets their own unsubscribe link");
    const tokens = Object.values(db.store.emailUnsubscribe).map((t) => t.uid).sort();
    assert.deepEqual(tokens, ["g7a", "g7b"]);
    assert.equal(db.store.emailDrafts[r.id].status, "sent");
    assert.equal(db.store.emailDrafts[r.id].sentCount, 2);
  });

  await test("a large group goes out in batches, and nobody gets it twice", async () => {
    const db = fakeDb(groupSeed(150));
    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "learners", grade: "9"}, subject: "Hello", text: "Body"}});
    assert.equal(r.recipients, 150);
    const mailer = fakeMailer();
    const first = await sendGroupDraft({db, id: r.id, mailer, approvedBy: "admin1",
      edits: {subject: "Hello Grade 9", text: "Body"}});
    assert.equal(first.status, "partial");
    assert.equal(first.sentNow, 100);
    assert.equal(first.remaining, 50);
    assert.equal(db.store.emailDrafts[r.id].status, "partial");

    // The rest get exactly the email the first batch got, even if edits come in.
    const second = await sendGroupDraft({db, id: r.id, mailer, approvedBy: "admin1",
      edits: {subject: "Changed", text: "Changed"}});
    assert.equal(second.status, "sent");
    assert.equal(second.sentNow, 50);
    assert.equal(mailer.sent.length, 150);
    assert.equal(new Set(mailer.sent.map((m) => m.to)).size, 150, "nobody twice");
    assert.ok(mailer.sent.every((m) => m.subject === "Hello Grade 9"));

    const third = await sendGroupDraft({db, id: r.id, mailer, approvedBy: "admin1"});
    assert.equal(third.status, "refused");
    assert.equal(mailer.sent.length, 150);
  });

  await test("a failed address in a group is retried by the next press, and only it", async () => {
    const db = fakeDb(groupSeed());
    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "learners", grade: 7}, subject: "Hi", text: "Body"}});
    const bad = fakeMailer({failFor: ["g7b@example.com"]});
    const first = await approveDraft({db, id: r.id, mailer: bad, approvedBy: "a"});
    assert.equal(first.status, "partial");
    assert.equal(first.failed, 1);
    const good = fakeMailer();
    const second = await approveDraft({db, id: r.id, mailer: good, approvedBy: "a"});
    assert.equal(second.status, "sent");
    assert.deepEqual(good.sent.map((m) => m.to), ["g7b@example.com"]);
  });

  await test("someone who unsubscribes between batches is not emailed", async () => {
    const db = fakeDb(groupSeed(105));
    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "learners", grade: 9}, subject: "Hi", text: "Body"}});
    const mailer = fakeMailer();
    await sendGroupDraft({db, id: r.id, mailer, approvedBy: "a"});
    const unsent = Object.keys(db.store.users).filter((u) => u.startsWith("bulk") &&
      !mailer.sent.some((m) => m.to === `${u}@example.com`));
    assert.equal(unsent.length, 5);
    db.store.users[unsent[0]].notificationPrefs = {channels: {email: false}};
    const second = await sendGroupDraft({db, id: r.id, mailer, approvedBy: "a"});
    assert.equal(second.sentNow, 4);
    assert.ok(!mailer.sent.some((m) => m.to === `${unsent[0]}@example.com`));
  });

  await test("a group nobody can be emailed in is refused; teachers is a group too", async () => {
    const db = fakeDb(groupSeed());
    const none = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "learners", grade: 12}, subject: "a", text: "b"}});
    assert.equal(none.reason, "nobody-to-email");
    const t = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "teachers"}, subject: "a", text: "b"}});
    assert.equal(t.recipients, 3, "newTeacher, oldTeacher, veryOldTeacher; not the opted-out one");
  });

  await test("finding one person by email or by the start of their name", async () => {
    const db = fakeDb(seed());
    const byEmail = await searchRecipients(db, "Teacher@example.com");
    assert.equal(byEmail.length, 1);
    assert.equal(byEmail[0].uid, "newTeacher");
    assert.equal(byEmail[0].canEmail, true);
    const byName = await searchRecipients(db, "mutale");
    assert.equal(byName[0].uid, "newLearner");
    const off = await searchRecipients(db, "no@example.com");
    assert.equal(off[0].canEmail, false);
    assert.equal(off[0].reason, "opted-out");
    assert.deepEqual(await searchRecipients(db, "a"), []);
  });

  // ── Teacher feedback + "we miss you" ──────────────────────────────────

  function teacherSeed() {
    return {
      users: {
        // 9 days in: due a feedback email.
        fbTeacher: {role: "teacher", email: "fb@example.com", displayName: "Mr. Phiri", createdAt: ts(9)},
        // 9 days in, but a learner (and a child): never a feedback email.
        fbLearner: {role: "learner", email: "kid9@example.com", isMinor: true, createdAt: ts(9),
          guardian: {consentStatus: "granted", channel: "email", contact: "p9@example.com"}},
        fbAdult: {role: "learner", email: "adult9@example.com", isMinor: false, createdAt: ts(9)},
        // 10 days in, but emailed 2 days ago: feedback waits.
        fbRecent: {role: "teacher", email: "fbr@example.com", createdAt: ts(10)},
        // Quiet teachers.
        quiet: {role: "teacher", email: "quiet@example.com", displayName: "Mrs Banda", createdAt: ts(120)},
        active: {role: "teacher", email: "active@example.com", createdAt: ts(120)},
        gone: {role: "teacher", email: "gone@example.com", createdAt: ts(400)},
        missedRecently: {role: "teacher", email: "mr@example.com", createdAt: ts(200)},
        noRecord: {role: "teacher", email: "nr@example.com", createdAt: ts(200)},
        quietOptedOut: {role: "teacher", email: "qo@example.com", createdAt: ts(200),
          notificationPrefs: {channels: {email: false}}},
        // A quiet adult learner: we-miss-you is for teachers only.
        quietLearner: {role: "learner", email: "ql@example.com", isMinor: false, createdAt: ts(200)},
      },
      emailDrafts: {
        welcome_fbRecent: {uid: "fbRecent", kind: "welcome", role: "teacher", status: "sent",
          createdAt: ts(2), sentAt: ts(2)},
        missyou_teacher_missedRecently_old: {uid: "missedRecently", kind: "missyou", role: "teacher",
          status: "sent", createdAt: ts(30), sentAt: ts(30)},
      },
    };
  }

  const lastActiveDays = {quiet: 20, active: 2, gone: 300, missedRecently: 40, quietOptedOut: 30, quietLearner: 40};
  function fakeActivity(days = lastActiveDays) {
    const calls = [];
    const fn = async (uids) => {
      calls.push(uids);
      const m = new Map();
      for (const uid of uids) if (days[uid] !== undefined) m.set(uid, NOW.getTime() - days[uid] * DAY);
      return m;
    };
    fn.calls = calls;
    return fn;
  }

  await test("feedback: one email to a teacher 7–13 days in, never to a learner or a parent", async () => {
    const db = fakeDb(teacherSeed());
    const mailer = fakeMailer();
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer});
    const ids = Object.keys(db.store.emailDrafts).filter((id) => id.startsWith("feedback_"));
    assert.deepEqual(ids, ["feedback_teacher_fbTeacher"]);
    const d = db.store.emailDrafts.feedback_teacher_fbTeacher;
    assert.equal(d.to, "fb@example.com");
    assert.equal(d.sendTo, "self");
    assert.equal(d.status, "pending");
    assert.equal(d.subject, "How is ZedExams going for you?");
    assert.ok(d.text.startsWith("Hi Mr. Phiri,"));
    assert.equal(s.skipped["emailed-recently"], 1, "the teacher emailed 2 days ago waits");
    assert.equal(mailer.sent.length, 0, "Manual sends nothing");
    // No activity reader: the we-miss-you stage does not run at all.
    assert.ok(!Object.keys(db.store.emailDrafts).some((id) => id.startsWith("missyou_teacher_quiet")));
    // A second run, even after it was sent, never drafts a second feedback email.
    db.store.emailDrafts.feedback_teacher_fbTeacher.status = "sent";
    const s2 = await runEmailDrafter({db, now: new Date(NOW.getTime() + DAY), autoSend: false, mailer});
    assert.equal(Object.keys(db.store.emailDrafts).filter((id) => id.startsWith("feedback_")).length, 1);
    assert.ok(s2.alreadyDrafted >= 1);
  });

  await test("we miss you: only quiet teachers, once in 60 days, nothing sent in Manual", async () => {
    const db = fakeDb(teacherSeed());
    const mailer = fakeMailer();
    const activity = fakeActivity();
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer, lastActive: activity});
    const ids = Object.keys(db.store.emailDrafts).filter((id) => id.startsWith("missyou_teacher_") && !id.endsWith("_old"));
    assert.deepEqual(ids, ["missyou_teacher_quiet_" + ymd(20)]);
    const d = db.store.emailDrafts[ids[0]];
    assert.equal(d.kind, "missyou");
    assert.equal(d.to, "quiet@example.com");
    assert.equal(d.subject, "We miss you on ZedExams");
    assert.ok(d.text.startsWith("Hi Mrs Banda,"));
    assert.equal(d.details.idleDays, 20);
    assert.equal(mailer.sent.length, 0);
    assert.equal(s.skipped["missyou:inactive-too-long"], 1);
    assert.equal(s.skipped["missyou:missyou-sent-recently"], 1);
    assert.equal(s.skipped["missyou:no-activity-record"], 1);
    assert.equal(s.skipped["opted-out"] >= 1, true, "a teacher who switched email off is not drafted");
    // Learners were never asked about: only teacher accounts are scanned.
    assert.ok(activity.calls.flat().every((uid) => db.store.users[uid].role === "teacher"));
    // The next day: the same lapse is not drafted again.
    const s2 = await runEmailDrafter({db, now: new Date(NOW.getTime() + DAY), autoSend: false, mailer, lastActive: activity});
    assert.equal(Object.keys(db.store.emailDrafts).filter((id) => id.startsWith("missyou_teacher_quiet")).length, 1);
    assert.equal(s2.skipped["missyou:missyou-sent-recently"], 2, "quiet (pending one) and missedRecently");
  });

  await test("we miss you: at most 25 a run", async () => {
    const seedData = {users: {}};
    const days = {};
    for (let i = 0; i < 40; i += 1) {
      seedData.users[`q${i}`] = {role: "teacher", email: `q${i}@example.com`, createdAt: ts(100)};
      days[`q${i}`] = 30;
    }
    const db = fakeDb(seedData);
    const s = await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null, lastActive: fakeActivity(days)});
    assert.equal(s.drafted, core.MISSYOU_MAX_PER_RUN);
    assert.equal(s.skipped["missyou-run-cap"], 40 - core.MISSYOU_MAX_PER_RUN);
  });

  await test("we miss you is not sent to a teacher who came back after it was written", async () => {
    const db = fakeDb(teacherSeed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null, lastActive: fakeActivity()});
    const id = "missyou_teacher_quiet_" + ymd(20);
    const mailer = fakeMailer();
    const back = await sendDraft({db, id, mailer, approvedBy: "a", now: () => NOW,
      lastActive: fakeActivity({quiet: 1})});
    assert.equal(back.status, "skipped");
    assert.equal(back.reason, "came-back");
    assert.equal(mailer.sent.length, 0);

    const db2 = fakeDb(teacherSeed());
    await runEmailDrafter({db: db2, now: NOW, autoSend: false, mailer: null, lastActive: fakeActivity()});
    const broken = async () => {
      throw new Error("auth down");
    };
    const f = await sendDraft({db: db2, id, mailer, approvedBy: "a", now: () => NOW, lastActive: broken});
    assert.equal(f.status, "failed", "an activity check that cannot run sends nothing, and can be retried");
    assert.equal(mailer.sent.length, 0);
    const ok = await sendDraft({db: db2, id, mailer, approvedBy: "a", now: () => NOW, lastActive: fakeActivity()});
    assert.equal(ok.status, "sent");
    assert.equal(mailer.sent.length, 1);
    assert.equal(mailer.sent[0].to, "quiet@example.com");
    assert.ok(mailer.sent[0].text.includes("/api/email/unsubscribe?t="), "carries the Stop these emails link");
    assert.ok(mailer.sent[0].headers["List-Unsubscribe"]);
  });

  await test("Auto: feedback and we-miss-you reach only teachers", async () => {
    const db = fakeDb(teacherSeed());
    const mailer = fakeMailer();
    await runEmailDrafter({db, now: NOW, autoSend: true, mailer, lastActive: fakeActivity()});
    const to = mailer.sent.map((m) => m.to).sort();
    assert.deepEqual(to, ["fb@example.com", "quiet@example.com"]);
    for (const m of mailer.sent) assert.ok(!["kid9@example.com", "p9@example.com", "adult9@example.com", "ql@example.com"].includes(m.to));
  });

  await test("incident: one sorry email per person per problem, to a parent for a child, never sent by Auto", async () => {
    const db = fakeDb(seed());
    const {draftIncidentEmails} = require("./index");
    const people = [
      {uid: "newLearner", failedOn: "14 December 2026", planName: "Pro Monthly", reason: "Lenco 500", cause: "system"},
      {uid: "newMinorOk", failedOn: "14 December 2026", planName: "Pro Monthly", reason: "", cause: "unclear"},
      {uid: "optedOut", failedOn: "14 December 2026"},
      {uid: "admin", failedOn: "14 December 2026"},
      {uid: "gone", failedOn: "14 December 2026"},
    ];
    const r = await draftIncidentEmails({db, incidentId: "payments_20261214-0800", people, createdBy: "admin1"});
    assert.equal(r.newLearner.status, "drafted");
    assert.equal(r.newMinorOk.status, "drafted");
    assert.deepEqual([r.optedOut.reason, r.admin.reason, r.gone.reason],
        ["opted-out", "not-learner-or-teacher", "no-profile"]);

    const adult = db.store.emailDrafts["incident_payments_20261214-0800_newLearner"];
    assert.equal(adult.kind, "incident");
    assert.equal(adult.status, "pending");
    assert.equal(adult.mode, "manual");
    assert.equal(adult.to, "adult@example.com");
    assert.ok(hasLine(adult.text, "Hi Mutale,"));
    assert.ok(adult.text.includes("for the Pro Monthly plan"));
    assert.ok(hasLine(adult.text, "https://zedexams.com/pricing"), "the pricing link is a line of its own");
    assert.deepEqual(adult.basedOn, ["Payment failed on 14 December 2026: Lenco 500"]);

    const child = db.store.emailDrafts["incident_payments_20261214-0800_newMinorOk"];
    assert.equal(child.to, "parent2@example.com", "a child's email goes to the parent");
    assert.equal(child.sendTo, "parent");
    assert.ok(hasLine(child.text, "Hello,"));
    assert.ok(child.text.includes("Natasha's ZedExams account"));
    assert.equal(child.basedOn.length, 2, "an unclear reason is pointed out to the admin");

    // Again: nobody gets a second draft for the same problem.
    const again = await draftIncidentEmails({db, incidentId: "payments_20261214-0800", people, createdBy: "admin1"});
    assert.equal(again.newLearner.status, "already-drafted");
    assert.equal(Object.keys(db.store.emailDrafts).length, 2);

    // Auto never sends it; an admin's Approve does.
    const mailer = fakeMailer();
    const id = "incident_payments_20261214-0800_newLearner";
    const auto = await sendDraft({db, id, mailer, approvedBy: "auto", now: () => NOW});
    assert.equal(auto.status, "refused");
    assert.equal(auto.reason, "needs-approve");
    assert.equal(mailer.sent.length, 0);
    assert.equal(db.store.emailDrafts[id].status, "pending");
    const manual = await sendDraft({db, id, mailer, approvedBy: "admin1", now: () => NOW});
    assert.equal(manual.status, "sent");
    assert.equal(mailer.sent[0].to, "adult@example.com");
  });

  await test("Payments work again: drafts the people whose payment failed in the outage, Manual only", async () => {
    const at = (iso) => Timestamp.fromMillis(Date.parse(iso));
    const db = fakeDb({
      users: {
        adultFail: {role: "learner", email: "adultfail@example.com", isMinor: false, displayName: "Chanda Mwale", createdAt: ts(300)},
        kidFail: {role: "learner", email: "kidfail@example.com", isMinor: true, displayName: "Taonga",
          guardian: {consentStatus: "granted", channel: "email", contact: "taongaparent@example.com"}, createdAt: ts(300)},
        paidLater: {role: "learner", email: "paidlater@example.com", isMinor: false, createdAt: ts(300)},
        granted: {role: "teacher", email: "granted@example.com", createdAt: ts(300),
          subscriptionExpiry: Timestamp.fromMillis(NOW.getTime() + 20 * DAY)},
        beforeOutage: {role: "learner", email: "before@example.com", isMinor: false, createdAt: ts(300)},
        afterFix: {role: "learner", email: "after@example.com", isMinor: false, createdAt: ts(300)},
      },
      payments: {
        p1: {userId: "adultFail", status: "failed", provider: "lenco", planName: "Monthly", createdAt: at("2026-12-12T09:00:00Z")},
        p1b: {userId: "adultFail", status: "failed", provider: "lenco", createdAt: at("2026-12-13T09:00:00Z")},
        p2: {userId: "kidFail", status: "failed", provider: "lenco", createdAt: at("2026-12-11T10:00:00Z")},
        p3: {userId: "paidLater", status: "failed", provider: "lenco", createdAt: at("2026-12-12T10:00:00Z")},
        p3b: {userId: "paidLater", status: "successful", provider: "lenco", createdAt: at("2026-12-14T15:00:00Z")},
        p4: {userId: "granted", status: "failed", provider: "lenco", createdAt: at("2026-12-12T11:00:00Z")},
        p5: {userId: "beforeOutage", status: "failed", provider: "lenco", createdAt: at("2026-12-09T11:00:00Z")},
        p6: {userId: "afterFix", status: "failed", provider: "lenco", createdAt: at("2026-12-14T18:00:00Z")},
      },
    });
    const mailer = fakeMailer();
    const now = new Date("2026-12-15T08:00:00Z");
    await runEmailDrafter({db, now, autoSend: true, mailer});
    const drafts = db.store.emailDrafts || {};
    const pf = Object.keys(drafts).filter((k) => k.startsWith("paymentfixed_")).sort();
    assert.deepEqual(pf, ["paymentfixed_adultFail", "paymentfixed_kidFail"]);
    assert.equal(mailer.sent.filter((m) => /payment/i.test(m.subject)).length, 0, "Auto never sends these");
    assert.equal(drafts.paymentfixed_adultFail.mode, "manual");
    assert.equal(drafts.paymentfixed_adultFail.to, "adultfail@example.com");
    assert.equal(drafts.paymentfixed_adultFail.subject, "Your ZedExams payment works now");
    assert.ok(hasLine(drafts.paymentfixed_adultFail.text, "Hi Chanda,"));
    assert.ok(hasLine(drafts.paymentfixed_adultFail.text, "https://zedexams.com/pricing"));
    assert.equal(drafts.paymentfixed_kidFail.sendTo, "parent");
    assert.equal(drafts.paymentfixed_kidFail.to, "taongaparent@example.com");
    assert.ok(drafts.paymentfixed_kidFail.text.includes("Taonga tried to pay for ZedExams"));

    // A second run drafts nothing new.
    await runEmailDrafter({db, now, autoSend: false, mailer: null});
    assert.equal(Object.keys(db.store.emailDrafts).filter((k) => k.startsWith("paymentfixed_")).length, 2);

    // Someone who has a plan by the time Approve is pressed is not emailed.
    db.store.users.adultFail.subscriptionExpiry = Timestamp.fromMillis(now.getTime() + 30 * DAY);
    const r = await sendDraft({db, id: "paymentfixed_adultFail", mailer, approvedBy: "a", now: () => now});
    assert.equal(r.status, "skipped");
    assert.equal(r.reason, "has-plan");
    const ok = await sendDraft({db, id: "paymentfixed_kidFail", mailer, approvedBy: "a", now: () => now});
    assert.equal(ok.status, "sent");
    assert.equal(mailer.sent.at(-1).to, "taongaparent@example.com");

    // After December nothing more is drafted.
    const late = fakeDb({users: {adultFail: {role: "learner", email: "x@example.com", isMinor: false, createdAt: ts(300)}},
      payments: {p1: {userId: "adultFail", status: "failed", provider: "lenco", createdAt: at("2026-12-12T09:00:00Z")}}});
    await runEmailDrafter({db: late, now: new Date("2027-01-02T08:00:00Z"), autoSend: false, mailer: null});
    assert.ok(!Object.keys(late.store.emailDrafts || {}).some((k) => k.startsWith("paymentfixed_")));
  });

  // ── Newsletter subscribers (landing page box → newsletterSubscribers) ──

  const subSeed = () => ({
    newsletterSubscribers: {
      "fresh@example.com": {email: "fresh@example.com", source: "marketing-footer", createdAt: ts(1), unsubscribedAt: null},
      "old@sub.example.com": {email: "old@sub.example.com", source: "marketing-footer", createdAt: ts(40), unsubscribedAt: null},
      "gone@example.com": {email: "gone@example.com", source: "marketing-footer", createdAt: ts(2), unsubscribedAt: ts(1)},
    },
  });
  const nlFakeRes = () => {
    const r = {code: 0, body: "", headers: {}};
    r.set = (k, val) => { r.headers[k] = val; return r; };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    return r;
  };

  await test("newsletter: a new subscriber gets one welcome draft that waits for Approve, even in Auto", async () => {
    const db = fakeDb(subSeed());
    const mailer = fakeMailer();
    const s = await runEmailDrafter({db, now: NOW, autoSend: true, mailer});
    const id = core.newsletterWelcomeDraftId("fresh@example.com");
    const nl = Object.entries(db.store.emailDrafts).filter(([, d]) => d.kind === "newsletterwelcome");
    assert.deepEqual(nl.map(([k]) => k), [id], "only the new one; not an old or an unsubscribed one");
    const d = db.store.emailDrafts[id];
    assert.equal(d.status, "pending");
    assert.equal(d.mode, "manual");
    assert.equal(d.to, "fresh@example.com");
    assert.equal(d.sendTo, "subscriber");
    assert.equal(d.uid, undefined, "a subscriber may have no account");
    assert.equal(mailer.sent.length, 0, "Auto never sends a newsletter welcome");
    assert.equal(s.sent, 0);
    const s2 = await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    assert.equal(s2.drafted, 0);
    assert.equal(s2.alreadyDrafted, 1);
    // Auto refuses it at send time too.
    const auto = await sendDraft({db, id, mailer, approvedBy: "auto"});
    assert.equal(auto.status, "refused");
    assert.equal(auto.reason, "needs-approve");
  });

  await test("newsletter: Approve sends the welcome with a subscriber footer, and its link takes them off the list", async () => {
    const db = fakeDb(subSeed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const id = core.newsletterWelcomeDraftId("fresh@example.com");
    const mailer = fakeMailer();
    const r = await sendDraft({db, id, mailer, approvedBy: "admin1"});
    assert.equal(r.status, "sent");
    assert.equal(mailer.sent.length, 1);
    const msg = mailer.sent[0];
    assert.equal(msg.to, "fresh@example.com");
    assert.match(msg.text, /signed up for ZedExams news/);
    assert.ok(msg.headers["List-Unsubscribe"]);
    const token = db.store.emailDrafts[id].unsubscribeToken;
    assert.equal(db.store.emailUnsubscribe[token].subscriberEmail, "fresh@example.com");
    assert.equal(db.store.emailUnsubscribe[token].uid, undefined);

    const getRes = nlFakeRes();
    await handleUnsubscribe({method: "GET", query: {t: token}, headers: {}}, getRes, db);
    assert.equal(getRes.code, 200);
    assert.ok(!db.store.newsletterSubscribers["fresh@example.com"].unsubscribedAt, "a GET must not unsubscribe");
    const postRes = nlFakeRes();
    await handleUnsubscribe({method: "POST", query: {}, body: {t: token}, headers: {}}, postRes, db);
    assert.equal(postRes.code, 200);
    assert.ok(db.store.newsletterSubscribers["fresh@example.com"].unsubscribedAt);
    assert.deepEqual(db.store.users || {}, {}, "no account is created or touched");

    // A list entry deleted since is not brought back.
    delete db.store.newsletterSubscribers["fresh@example.com"];
    const again = nlFakeRes();
    await handleUnsubscribe({method: "POST", query: {}, body: {t: token}, headers: {}}, again, db);
    assert.equal(again.code, 200);
    assert.equal(db.store.newsletterSubscribers["fresh@example.com"], undefined);
  });

  await test("newsletter: someone who unsubscribed before Approve is skipped, not emailed", async () => {
    const db = fakeDb(subSeed());
    await runEmailDrafter({db, now: NOW, autoSend: false, mailer: null});
    const id = core.newsletterWelcomeDraftId("fresh@example.com");
    db.store.newsletterSubscribers["fresh@example.com"].unsubscribedAt = ts(0);
    const mailer = fakeMailer();
    const r = await sendDraft({db, id, mailer, approvedBy: "admin1"});
    assert.equal(r.status, "skipped");
    assert.equal(r.reason, "unsubscribed");
    assert.equal(mailer.sent.length, 0);
  });

  await test("newsletter: an email to all subscribers waits for Approve, then reaches only those still subscribed", async () => {
    const db = fakeDb(subSeed());
    const counted = _internal.countGroup(await _internal.loadGroup(db,
        core.normalizeAudience({type: "group", group: "newsletter"}).audience));
    assert.deepEqual(counted, {inGroup: 3, canEmail: 2, leftOut: {unsubscribed: 1}});

    const r = await composeEmail({db, actor: ADMIN, data: {
      audience: {type: "group", group: "newsletter"}, subject: "New Grade 7 past papers", text: "Hello,\n\nNew papers are up."}});
    assert.equal(r.ok, true);
    assert.equal(r.recipients, 2);
    const d = db.store.emailDrafts[r.id];
    assert.equal(d.status, "pending");
    assert.equal(d.to, "Newsletter subscribers");
    assert.equal(d.sendTo, "subscriber");

    // Someone unsubscribes after it was written, before it is sent.
    db.store.newsletterSubscribers["old@sub.example.com"].unsubscribedAt = ts(0);
    const mailer = fakeMailer();
    const res = await approveDraft({db, id: r.id, mailer, approvedBy: "admin1"});
    assert.equal(res.status, "sent");
    assert.deepEqual(mailer.sent.map((m) => m.to), ["fresh@example.com"]);
    assert.match(mailer.sent[0].text, /signed up for ZedExams news/);
    const tok = Object.values(db.store.emailUnsubscribe);
    assert.deepEqual(tok.map((t) => t.subscriberEmail), ["fresh@example.com"]);
    // A second press emails nobody twice.
    const again = await approveDraft({db, id: r.id, mailer, approvedBy: "admin1"});
    assert.equal(again.status, "refused");
    assert.equal(mailer.sent.length, 1);
  });

  await test("pausing Posta from its agent page stops it, like a pause on its own control doc", async () => {
    const read = (agentControl) => _internal.readControl(fakeDb({agentControl}));
    assert.notEqual((await read({})).paused, true);
    assert.equal((await read({emailAgent: {autoSend: true}, posta: {paused: true}})).paused, true);
    assert.equal((await read({emailAgent: {paused: true}, posta: {paused: false}})).paused, true);
    const running = await read({emailAgent: {autoSend: true}, posta: {paused: false}});
    assert.deepEqual(running, {autoSend: true});
  });

  // ── Holiday greetings ─────────────────────────────────────────────────

  const OCT21 = new Date("2027-10-21T06:00:00Z"); // 08:00 in Lusaka, three days before
  const TEACHERS_ID = "holiday_independence_2027_teachers";
  const LEARNERS_ID = "holiday_independence_2027_learners";
  const holidaySeed = () => ({
    users: {
      t1: {role: "teacher", email: "t1@example.com", displayName: "Mrs Banda"},
      tOff: {role: "teacher", email: "toff@example.com", notificationPrefs: {channels: {email: false}}},
      tSuspended: {role: "teacher", email: "tsus@example.com", suspended: true},
      adult: {role: "learner", isMinor: false, email: "adult@example.com"},
      kidYes: {role: "learner", isMinor: true, email: "kidyes@example.com",
        guardian: {consentStatus: "granted", channel: "email", contact: "mum@example.com"}},
      kidWaiting: {role: "learner", isMinor: true, email: "kidwait@example.com",
        guardian: {consentStatus: "pending", channel: "email", contact: "dad@example.com"}},
      kidNoFlag: {role: "learner", email: "noflag@example.com"},
      boss: {role: "admin", email: "boss@example.com"},
    },
  });

  await test("three days before a holiday: one greeting for teachers, one for learners, and never again", async () => {
    const db = fakeDb(holidaySeed());
    await runEmailDrafter({db, now: new Date("2027-10-20T06:00:00Z"), autoSend: false, mailer: null});
    assert.equal(Object.keys(db.store.emailDrafts || {}).length, 0, "nothing four days before");

    const s = await runEmailDrafter({db, now: OCT21, autoSend: false, mailer: null});
    assert.deepEqual(s.errors, []);
    assert.equal(s.holidayDrafted, 2);
    assert.deepEqual(Object.keys(db.store.emailDrafts).sort(), [LEARNERS_ID, TEACHERS_ID]);
    const t = db.store.emailDrafts[TEACHERS_ID];
    assert.equal(t.status, "pending");
    assert.equal(t.kind, "holiday");
    assert.equal(t.mode, "manual");
    assert.equal(t.to, "All teachers");
    assert.equal(t.recipientCount, 1);
    assert.equal(t.leftOutCount, 2);
    assert.deepEqual(t.holiday, {key: "independence", name: "Independence Day", from: "2027-10-24", to: "2027-10-24"});
    assert.match(t.text, /Independence Day is on Sunday 24 October/);
    assert.equal(db.store.emailDrafts[LEARNERS_ID].recipientCount, 2);

    // Rejected or not, the next mornings write nothing more.
    t.status = "rejected";
    for (const day of ["22", "23", "24"]) {
      const again = await runEmailDrafter({db, now: new Date(`2027-10-${day}T06:00:00Z`), autoSend: false, mailer: null});
      assert.equal(again.drafted, 0);
    }
    assert.equal(db.store.emailDrafts[TEACHERS_ID].status, "rejected");
    assert.equal(Object.keys(db.store.emailDrafts).length, 2);
  });

  await test("Auto never sends a holiday greeting, and the admins are told it is waiting", async () => {
    const db = fakeDb(holidaySeed());
    const mailer = fakeMailer();
    const s = await runEmailDrafter({db, now: OCT21, autoSend: true, mailer});
    assert.equal(mailer.sent.length, 0);
    assert.equal(s.sent, 0);
    assert.equal(db.store.emailDrafts[TEACHERS_ID].status, "pending");
    const told = [];
    const notify = async (type, params) => told.push([type, params.count]);
    const n = await notifyAdminsOfWaitingDrafts({db, summary: s, autoSend: true, notify});
    assert.equal(n.notified, true);
    assert.deepEqual(told, [["email_drafts_waiting", 2]]);
  });

  await test("an approved greeting keeps the opt-out, suspension, parent consent and unsubscribe rules", async () => {
    const db = fakeDb(holidaySeed());
    await runEmailDrafter({db, now: OCT21, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    const nowMs = () => OCT21.getTime();
    assert.equal((await sendGroupDraft({db, id: TEACHERS_ID, mailer, approvedBy: "a", nowMs})).status, "sent");
    assert.deepEqual(mailer.sent.map((m) => m.to), ["t1@example.com"]);
    // Someone turns email off between the draft and the approval.
    db.store.users.adult.notificationPrefs = {channels: {email: false}};
    assert.equal((await sendGroupDraft({db, id: LEARNERS_ID, mailer, approvedBy: "a", nowMs})).status, "sent");
    assert.deepEqual(mailer.sent.slice(1).map((m) => m.to), ["kidyes@example.com"]);
    for (const m of mailer.sent) {
      assert.ok(m.text.includes("/api/email/unsubscribe?t="));
      assert.ok(m.headers["List-Unsubscribe"]);
    }
    assert.equal((await sendGroupDraft({db, id: TEACHERS_ID, mailer, approvedBy: "a", nowMs})).status, "refused");
    assert.equal(mailer.sent.length, 2, "nobody gets it twice");
  });

  await test("once the day has passed a greeting cannot be sent, and the next run closes it", async () => {
    const db = fakeDb(holidaySeed());
    await runEmailDrafter({db, now: OCT21, autoSend: false, mailer: null});
    const mailer = fakeMailer();
    const late = new Date("2027-10-25T06:00:00Z");
    const r = await sendGroupDraft({db, id: TEACHERS_ID, mailer, approvedBy: "a", nowMs: () => late.getTime()});
    assert.deepEqual(r, {status: "refused", reason: "holiday-over"});
    assert.equal(mailer.sent.length, 0);
    Object.assign(db.store.emailDrafts[LEARNERS_ID], {status: "partial", sentCount: 1, remainingCount: 1, decidedAt: OCT21});
    const s = await runEmailDrafter({db, now: late, autoSend: false, mailer: null});
    assert.deepEqual(s.errors, []);
    assert.equal(s.drafted, 0);
    assert.equal(db.store.emailDrafts[TEACHERS_ID].status, "skipped");
    assert.equal(db.store.emailDrafts[TEACHERS_ID].skipReason, "holiday-over");
    const cut = db.store.emailDrafts[LEARNERS_ID];
    assert.equal(cut.status, "sent");
    assert.equal(cut.endedEarly, true);
    assert.equal(cut.sentAt, OCT21);
  });

  await test("the holiday dates agree with the site's school calendar", async () => {
    const {MOE_CALENDAR} = await import("../../src/utils/moeCalendar.js");
    const {holidaysIn} = require("./holidays");
    const NAMES = {newyear: ["New Year's Day"], womensday: ["Women's Day"], youthday: ["Youth Day"],
      easter: ["Good Friday", "Easter Monday"], kaundaday: ["Kenneth Kaunda Day"], labourday: ["Labour Day"],
      africaday: ["Africa Freedom Day"], heroesunity: ["Heroes Day", "Unity Day"], farmersday: ["Farmers' Day"],
      independence: ["Independence Day"], christmas: ["Christmas Day"]};
    for (const [year, {terms}] of Object.entries(MOE_CALENDAR)) {
      const dates = Object.fromEntries(terms.flatMap((t) => t.holidays).map((h) => [h.name, h.date]));
      for (const h of holidaysIn(Number(year))) {
        if (!NAMES[h.key]) continue; // the calendar does not list 29 December yet
        assert.deepEqual([...new Set([h.from, h.to])], NAMES[h.key].map((n) => dates[n]), `${h.key} ${year}`);
      }
    }
  });

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
