"use strict";

/**
 * The lock on ZedExams' own books, tried from every side.
 *
 * The real handler, the real sign-in guard (authGuard.js) and the real plan
 * reader (usageMeter.js) run here; only the database, the token check and the
 * bucket are stand-ins. The book is made up: this repository is public, so no
 * page, heading or sentence of a real one may be written here.
 *
 * Run: node functions/teacherBooks/teacherBooks.test.js  (test:teacher-books)
 */

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

let store = {};
const snapOf = (path) => ({exists: store[path] !== undefined, data: () => store[path]});
const refOf = (path) => ({path, get: async () => snapOf(path)});
const db = {doc: refOf, getAll: async (...refs) => refs.map((r) => snapOf(r.path))};
const firestore = () => db;
firestore.FieldValue = {serverTimestamp: () => null, increment: (n) => n};
firestore.Timestamp = {fromDate: (d) => ({toDate: () => d})};
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message); this.code = code; this.details = details;
  }
}
const adminStub = {firestore};
const realLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-admin") return adminStub;
  if (request.startsWith("firebase-admin/")) return modularAdminModules(adminStub)[request];
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return realLoad.call(this, request, ...rest);
};
const {assertDecodedVerified} = require("../authGuard");
const {getUserPlanContext} = require("../teacherTools/usageMeter");
const {applyCors} = require("../cors");
const core = require("./teacherBooksCore");
const {createTeacherBooksHandler, STANDING_TTL_MS} = require("./teacherBooksHandler");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

// ── A made-up book of three units, ten pages each ───────────────────────
const [ENTRY] = core.BOOKS;
const ID = ENTRY.id;
const unit = (n, title) => {
  const from = 5 + (n - 1) * 10;
  return {n, title, covers: `about ${title}`, topic: 1, from, to: from + 9, test: from + 7, answers: from + 8, notes: from + 9,
    headings: [[from + 1, "Example words"], [from + 3, `More ${title}`]]};
};
const BOOK = {title: "A made-up book", pages: 35, topics: [{n: 1, title: "Topic", colour: "#123456"}],
  units: [unit(1, "Kites"), unit(2, "Drums"), unit(3, "Boats")]};
const FREE_TO = 24;
const FIRST_LOCKED = 25;
const TEXT = Array.from({length: 35}, (_, i) => `page ${i + 1} common word ${i + 1 >= FIRST_LOCKED ? "harbour secretword" : "string openword"} ≡`);
const files = new Map([
  [core.contentsPath(ENTRY.folder), JSON.stringify(BOOK)],
  [core.textPath(ENTRY.folder), JSON.stringify(TEXT)],
  [`teacher-books/${ENTRY.folder}/cover.webp`, Buffer.from("cover")],
]);
for (let p = 1; p <= 35; p++) files.set(core.pagePath(ENTRY.folder, p), Buffer.from(`picture of page ${p}`));
for (let n = 1; n <= 3; n++) files.set(`teacher-books/${ENTRY.folder}/units/0${n}.webp`, Buffer.from(`unit ${n}`));

// ── Who comes to the door ───────────────────────────────────────────────
const stamp = (ms) => ({toDate: () => new Date(ms), toMillis: () => ms});
const DAY = 24 * 60 * 60 * 1000;
const soon = stamp(Date.now() + 5 * DAY);
const past = stamp(Date.now() - DAY);
const PEOPLE = {
  "learner": {role: "learner"},
  "learner with a paid plan": {role: "learner", subscriptionTier: "premium", teacherPlan: "pro", teacherPlanExpiresAt: soon},
  "parent": {role: "parent"},
  "account with no role": {},
  "unpaid teacher": {role: "teacher"},
  "teacher on Free": {role: "teacher", teacherPlan: "free"},
  "Free starter teacher": {role: "teacher", teacherPlan: "trial", teacherTrialKind: "papers"},
  "old 3-day trial teacher": {role: "teacher", teacherPlan: "trial", teacherTrialEndsAt: soon},
  "teacher whose trial ended": {role: "teacher", teacherPlan: "trial", teacherTrialEndsAt: past},
  "teacher whose Pro ended": {role: "teacher", teacherPlan: "pro", teacherPlanExpiresAt: past},
  "teacher whose Max ended": {role: "teacher", teacherPlan: "max", teacherPlanExpiresAt: past},
  "teacher with top-up credits only": {role: "teacher", teacherPlan: "free", generationCredits: 9},
  "teacher with an unknown plan": {role: "teacher", teacherPlan: "gold"},
  "Pro teacher": {role: "teacher", teacherPlan: "pro", teacherPlanExpiresAt: soon},
  "Max teacher": {role: "teacher", teacherPlan: "max", teacherPlanExpiresAt: soon},
  "teacher on the old name of Pro": {role: "teacher", teacherPlan: "individual", teacherPlanExpiresAt: soon},
  "admin": {role: "admin"},
  "super admin": {role: "superAdmin"},
};
const WHOLE = ["Pro teacher", "Max teacher", "teacher on the old name of Pro", "admin", "super admin"];
const PART = ["unpaid teacher", "teacher on Free", "Free starter teacher", "old 3-day trial teacher", "teacher whose trial ended",
  "teacher whose Pro ended", "teacher whose Max ended", "teacher with top-up credits only", "teacher with an unknown plan"];
const NOBODY = ["learner", "learner with a paid plan", "parent", "account with no role"];
assert.deepEqual([...WHOLE, ...PART, ...NOBODY].sort(), Object.keys(PEOPLE).sort(), "everybody is in one of the three lists");
const userPath = (who) => `users/${who}`;

function door({open = true, clock = {ms: 0}, bucket = files, limited = false} = {}) {
  const reads = [];
  const handler = createTeacherBooksHandler({
    applyCors, assertDecodedVerified,
    verifyIdToken: async (req) => req.token || null,
    softVerifyAppCheckHttp: async () => null,
    guardHttpRateLimit: async (req, res) => {
      if (limited) res.status(429).json({error: "slow down"});
      return limited;
    },
    readRole: async (uid) => store[userPath(uid)]?.role,
    readPlan: async (uid) => (await getUserPlanContext(uid)).plan,
    readSwitch: async () => open,
    readFile: async (path) => {
      reads.push(path);
      if (!bucket.has(path)) throw Object.assign(new Error("No such object"), {code: 404});
      return bucket.get(path);
    },
    now: () => clock.ms,
  });
  return {
    reads,
    ask: async (who, query = {}, extra = {}) => {
      const res = {headers: {}, code: 200, body: undefined,
        set(k, v) { this.headers[k] = v; return this; }, status(c) { this.code = c; return this; },
        json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }};
      const token = who === null ? null : {uid: who, email: "someone@example.com", email_verified: true, ...extra.token};
      await handler({method: "GET", query, token, get: () => undefined, ...extra.req}, res);
      return res;
    },
  };
}
const reset = () => {
  store = {};
  for (const [who, data] of Object.entries(PEOPLE)) store[userPath(who)] = data;
};

(async () => {
  console.error = () => {};
  reset();

  await test("signed out: nothing at all, whatever is asked for", async () => {
    const d = door();
    for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "30"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
      assert.equal((await d.ask(null, q)).code, 401);
    }
    assert.deepEqual(d.reads, [], "no file is even looked at");
  });

  for (const who of NOBODY) {
    await test(`${who}: nothing, not even the free units`, async () => {
      const d = door();
      for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "5"}, {book: ID, page: "30"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
        const res = await d.ask(who, q);
        assert.equal(res.code, 403);
        assert.equal(res.body.reason, "not-a-teacher");
      }
      assert.deepEqual(d.reads, []);
    });
  }

  for (const who of PART) {
    await test(`${who}: every page up to the end of Unit 2, and none after it`, async () => {
      const d = door();
      for (let p = 1; p <= 35; p++) {
        const res = await d.ask(who, {book: ID, page: String(p)});
        if (p <= FREE_TO) {
          assert.equal(res.code, 200, `page ${p}`);
          assert.equal(String(res.body), `picture of page ${p}`);
        } else {
          assert.equal(res.code, 403, `page ${p}`);
          assert.equal(res.body.reason, "locked");
        }
      }
      assert.ok(!d.reads.some((f) => /pages\/00(2[5-9]|3\d)/.test(f)), "a locked page is never read from the bucket");
    });
    await test(`${who}: the contents and the search give away nothing of a locked unit`, async () => {
      const d = door();
      const {body} = await d.ask(who, {book: ID});
      assert.equal(body.whole, false);
      assert.equal(body.freeTo, FREE_TO);
      assert.deepEqual(body.units[2], {n: 3, title: "Boats", topic: 1, from: 25, to: 34});
      assert.equal(body.units[1].headings.length, 2);
      assert.ok(!JSON.stringify(body).includes("More Boats"));
      const hidden = (await d.ask(who, {book: ID, find: "secretword"})).body;
      assert.deepEqual(hidden, {total: 0, split: false, units: [], hits: []}, "a word only in locked pages is not found, and not counted");
      const both = (await d.ask(who, {book: ID, find: "common word"})).body;
      assert.equal(both.total, 20);
      assert.ok(both.hits.every((h) => h.page <= FREE_TO));
      const named = (await d.ask(who, {book: ID, find: "boats"})).body;
      assert.deepEqual(named.units.map((u) => u.n), [3], "a locked unit is still found by its public title");
      assert.equal(named.total, 0);
    });
  }

  for (const who of WHOLE) {
    await test(`${who}: every page, every heading, every word`, async () => {
      const d = door();
      for (let p = 1; p <= 35; p++) assert.equal(String((await d.ask(who, {book: ID, page: String(p)})).body), `picture of page ${p}`);
      const {body} = await d.ask(who, {book: ID});
      assert.equal(body.whole, true);
      assert.equal(body.units[2].headings.length, 2);
      assert.equal((await d.ask(who, {book: ID, find: "secretword"})).body.total, 11);
    });
  }

  await test("a page number written in a clever way opens nothing", async () => {
    const d = door();
    for (const page of ["0", "-1", "36", "9999", "25.0", "2 5", " 25", "+25", "0x19", "1e1", "٢٥", "25,1", "1/../0025", "../pages/0025", "%32%35", "", "NaN",
      ["1", "25"], {gt: "1"}, true]) {
      const res = await d.ask("unpaid teacher", {book: ID, page});
      assert.equal(res.code, 404, JSON.stringify(page));
    }
    // Leading zeros are the same number, so the same lock.
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "0025"})).code, 403);
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "0024"})).code, 200);
  });

  await test("a picture name cannot reach another file", async () => {
    const d = door();
    for (const picture of ["../pages/0025", "unit-3/../../pages/0025", "unit-99", "unit-0", "pages/0025", "book", "text.json", "", ["cover"], "COVER"]) {
      assert.equal((await d.ask("unpaid teacher", {book: ID, picture})).code, 404, JSON.stringify(picture));
    }
    assert.equal(String((await d.ask("unpaid teacher", {book: ID, picture: "unit-3"})).body), "unit 3", "the card's small picture is for every teacher");
    assert.equal(String((await d.ask("unpaid teacher", {book: ID, picture: "cover"})).body), "cover");
  });

  await test("only a book on the list opens", async () => {
    const d = door();
    for (const book of ["other", "", "../secret", "constructor", "__proto__", [ID], `${ID}/`]) {
      assert.equal((await d.ask("admin", {book, page: "1"})).code, 404, JSON.stringify(book));
    }
  });

  await test("the switch is off: teachers see an empty shelf and no page, paid or not; an admin sees all", async () => {
    const d = door({open: false});
    for (const who of ["unpaid teacher", "Pro teacher", "Max teacher"]) {
      assert.deepEqual((await d.ask(who)).body, {books: [], forAdminsOnly: false});
      for (const q of [{book: ID}, {book: ID, page: "1"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
        assert.equal((await d.ask(who, q)).code, 404);
      }
    }
    assert.deepEqual(d.reads, [], "nothing was read for them");
    const shelf = (await d.ask("admin")).body;
    assert.equal(shelf.books.length, 1);
    assert.equal(shelf.forAdminsOnly, true);
    assert.equal((await d.ask("admin", {book: ID, page: "30"})).code, 200);
  });

  await test("the files are not in the bucket yet: an empty shelf, for everybody", async () => {
    const d = door({bucket: new Map()});
    assert.deepEqual((await d.ask("Pro teacher")).body, {books: [], forAdminsOnly: false});
    assert.deepEqual((await d.ask("admin")).body.books, []);
    assert.equal((await d.ask("admin", {book: ID, page: "1"})).code, 404);
  });

  await test("the shelf says what this teacher may read", async () => {
    const d = door();
    assert.deepEqual((await d.ask("unpaid teacher")).body.books,
        [{id: ID, title: "A made-up book", pages: 35, units: 3, freeUnits: 2, whole: false}]);
    assert.equal((await d.ask("Pro teacher")).body.books[0].whole, true);
  });

  await test("an email not verified, a suspended account and a deleted one are refused", async () => {
    const d = door();
    const res = await d.ask("Pro teacher", {book: ID, page: "1"}, {token: {email_verified: false}});
    assert.equal(res.code, 403);
    assert.equal(res.body.reason, "email-unverified");
    store[userPath("Max teacher")] = {...PEOPLE["Max teacher"], status: "suspended"};
    assert.equal((await d.ask("Max teacher", {book: ID, page: "1"})).body.reason, "account-suspended");
    store["accountPurgeJobs/unpaid teacher"] = {status: "running"};
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "1"})).code, 403);
    reset();
  });

  await test("paying opens the book at once; a plan that ends closes it within a minute", async () => {
    const clock = {ms: 1000};
    const d = door({clock});
    const locked = {book: ID, page: "30"};
    assert.equal((await d.ask("unpaid teacher", locked)).code, 403);
    store[userPath("unpaid teacher")] = PEOPLE["Pro teacher"];
    assert.equal((await d.ask("unpaid teacher", locked)).code, 200, "asked again straight after paying");
    store[userPath("unpaid teacher")] = PEOPLE["teacher whose Pro ended"];
    clock.ms += STANDING_TTL_MS;
    assert.equal((await d.ask("unpaid teacher", locked)).code, 403);
    reset();
  });

  await test("one person's standing is never another's", async () => {
    const d = door();
    assert.equal((await d.ask("Pro teacher", {book: ID, page: "30"})).code, 200);
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "30"})).code, 403);
    assert.equal((await d.ask("learner", {book: ID, page: "30"})).code, 403);
  });

  await test("when the database cannot be read, nothing opens", async () => {
    const d = door();
    const {doc} = db;
    db.doc = () => ({get: async () => { throw new Error("offline"); }});
    const res = await d.ask("Pro teacher", {book: ID, page: "30"});
    db.doc = doc;
    assert.equal(res.code, 500);
    assert.ok(!JSON.stringify(res.body).includes("offline"), "and the reason stays on the server");
  });

  await test("no answer may be kept by the browser, Hosting or the next person", async () => {
    const d = door();
    for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "30"}, {book: ID, find: "openword"}]) {
      assert.equal((await d.ask("unpaid teacher", q)).headers["Cache-Control"], "private, no-store");
    }
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "1"})).headers["Content-Type"], "image/webp");
  });

  await test("only GET, and the phone app's question before it", async () => {
    const d = door();
    for (const method of ["POST", "PUT", "DELETE", "HEAD"]) assert.equal((await d.ask("admin", {}, {req: {method}})).code, 405);
    const res = await d.ask(null, {}, {req: {method: "OPTIONS", get: (h) => (h === "origin" ? "https://localhost" : undefined)}});
    assert.equal(res.code, 204);
    assert.equal(res.headers["Access-Control-Allow-Origin"], "https://localhost");
  });

  await test("too many searches are slowed down", async () => {
    assert.equal((await door({limited: true}).ask("Pro teacher", {book: ID, find: "openword"})).code, 429);
  });

  await test("search: plurals, phrases, signs, and words that would break a pattern", async () => {
    const find = (query) => core.searchBook({entry: ENTRY, book: BOOK, text: TEXT, query, whole: true});
    assert.equal(find("openwords").total, 20, "a plural finds the word");
    assert.equal(find("≡").total, 31, "one maths sign is enough");
    assert.equal(find("w").total, 0, "one letter is not");
    assert.equal(find("page 7").hits[0].page, 7);
    assert.equal(find("word common").split, true, "all the words, though not side by side");
    for (const q of ["(", "[a-", "\\", "a|b", "(a+)+$", "?".repeat(500), "x ".repeat(500)]) assert.equal(typeof find(q).total, "number", q.slice(0, 9));
    const [hit] = find("string").hits;
    assert.equal(hit.words.map(([t]) => t).join("").includes("string"), true);
    assert.deepEqual(hit.words.filter(([, on]) => on), [["string", true]]);
    assert.equal(find("kites").hits.length, 0);
    assert.deepEqual(find("kites").units, [{n: 1, title: [["Kites", true]]}]);
  });

  console.log(`\n${passed} checks passed.`);
})().catch((err) => {
  process.stderr.write(`${err.stack}\n`);
  process.exit(1);
});
